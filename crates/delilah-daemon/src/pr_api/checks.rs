//! `POST /tasks/{key}/prs/{id}/checks/rerun`: re-runs one failed GitHub Actions job
//! (spec 025, US2).
//!
//! Before anything runs: the named check must be a failure of an Actions job (the same
//! rule as the view's `rerunnable`), and the `gh` account on the PR's host must be the
//! one the PR tab showed, as for merge.

use axum::Json;
use axum::extract::{Path, State};
use serde::Deserialize;

use super::dto::{PrView, TaskContext, job_of};
use super::known_task;
use crate::api::ApiError;
use crate::events::Topic;
use crate::gh::classify;
use crate::pr_loop;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct RerunRequest {
    /// The check's name, as the stored snapshot lists it.
    pub name: String,
}

/// A 409 the client tells apart by `reason`.
fn refuse(message: impl Into<String>, reason: &str) -> ApiError {
    ApiError::conflict_reason(message, reason)
}

pub async fn rerun(
    State(app): State<AppState>,
    Path((key, id)): Path<(String, i64)>,
    Json(request): Json<RerunRequest>,
) -> Result<Json<PrView>, ApiError> {
    let key = known_task(&app, &key).await?;
    let row = app
        .store
        .pr(id)
        .await?
        .filter(|r| r.task_key == key.as_str())
        .ok_or_else(|| ApiError::not_found(format!("{key} has no PR {id}")))?;
    let job = row
        .snapshot
        .as_ref()
        .and_then(|s| s.checks.iter().find(|c| c.name == request.name))
        .and_then(job_of)
        .ok_or_else(|| {
            refuse(
                format!("the check {} cannot be re-run", request.name),
                "not-rerunnable",
            )
        })?;

    // The account first, as merge does: nothing runs with the wrong credentials.
    super::merge::guard_account(&app, &row).await?;

    if let Err(e) = app.gh.job_rerun(&row.host, &row.owner_name, job).await {
        return Err(ApiError {
            status: axum::http::StatusCode::BAD_GATEWAY,
            message: e.to_string(),
            unpushed: false,
            fields: Vec::new(),
            resume_at: None,
            reason: Some(classify(&e).kind().to_string()),
            refusal: None,
        });
    }

    // Read the PR again so the tab shows the check running.
    pr_loop::check_task(&app, &key, true).await;
    app.emit(Topic::Prs);
    let row = app.store.pr(id).await?.unwrap_or(row);
    let ctx = TaskContext::of(&app, &key).await?;
    Ok(Json(PrView::of(&app, &row, &ctx).await?))
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::http::StatusCode;
    use delilah_core::TaskKey;
    use serde_json::{Value, json};

    use crate::events::Topic;
    use crate::gh::GhError;
    use crate::gh::fake::{FakeGh, PR_LIST, REPO_VIEW, check_node, custom_snapshot};
    use crate::pr_api::support::{call, setup};
    use crate::pr_loop;
    use crate::state::AppState;

    const KEY: &str = "PROJ-1";
    const JOB: &str = "https://github.com/o/r/actions/runs/55/job/77";

    fn snapshot() -> String {
        let checks = [
            check_node("unit", "COMPLETED", Some("FAILURE"), JOB),
            check_node("lint", "COMPLETED", Some("FAILURE"), "https://ci/1"),
            check_node("e2e", "COMPLETED", Some("SUCCESS"), JOB),
            check_node(
                "bad",
                "COMPLETED",
                Some("FAILURE"),
                "https://github.com/o/r/actions/runs/x/job/77",
            ),
        ];
        custom_snapshot("abc", "t", &checks, &[])
    }

    fn gh(user_after: Option<&str>) -> FakeGh {
        let snap = snapshot();
        let mut gh = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&snap))
            .on(&["api", "graphql"], Ok(&snap))
            .with_user("me")
            .on(&["run", "rerun"], Ok(""));
        if let Some(u) = user_after {
            gh = gh.on(&["api", "user"], Ok(u));
        }
        gh
    }

    async fn ready(gh: FakeGh) -> (axum::Router, AppState, Arc<FakeGh>, i64, impl Sized) {
        let gh = Arc::new(gh);
        let (router, app, dir) = setup(gh.clone()).await;
        pr_loop::check_task(&app, &TaskKey::new(KEY), true).await;
        let id = app.store.prs_of(&TaskKey::new(KEY)).await.unwrap()[0].id;
        (router, app, gh, id, dir)
    }

    fn uri(id: i64) -> String {
        format!("/api/v1/tasks/{KEY}/prs/{id}/checks/rerun")
    }

    fn reruns(gh: &FakeGh) -> Vec<Vec<String>> {
        gh.calls()
            .into_iter()
            .filter(|c| c.starts_with(&["run".to_string(), "rerun".to_string()]))
            .collect()
    }

    #[tokio::test]
    async fn only_a_failed_check_with_a_job_url_is_rerunnable_and_has_a_detail() {
        let (router, _app, _gh, id, _dir) = ready(gh(None)).await;
        let (s, v) = call(&router, "GET", &format!("/api/v1/tasks/{KEY}/prs"), None).await;
        assert_eq!(s, StatusCode::OK);
        let checks = &v["prs"][0]["snapshot"]["checks"];
        let by = |n: &str| {
            checks
                .as_array()
                .unwrap()
                .iter()
                .find(|c| c["name"] == n)
                .unwrap()
                .clone()
        };
        assert_eq!(by("unit")["rerunnable"], true);
        assert_eq!(by("lint")["rerunnable"], false, "not an Actions URL");
        assert_eq!(by("e2e")["rerunnable"], false, "success");
        assert_eq!(by("bad")["rerunnable"], false, "non numeric run");
        assert_eq!(v["prs"][0]["snapshot"]["checks_shown"], 4);
        assert_eq!(v["prs"][0]["id"], id);
    }

    #[tokio::test]
    async fn rerun_calls_gh_once_then_refreshes_and_emits() {
        let (router, app, gh, id, _dir) = ready(gh(None)).await;
        let mut events = app.events.subscribe();
        let (s, v) = call(&router, "POST", &uri(id), Some(json!({"name": "unit"}))).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(
            reruns(&gh),
            [["run", "rerun", "--job", "77", "-R", "github.com/o/r"]]
        );
        assert_eq!(v["id"], id);
        let graphql = gh
            .calls()
            .iter()
            .filter(|c| c.starts_with(&["api".to_string(), "graphql".to_string()]))
            .count();
        assert_eq!(graphql, 2, "a forced refresh followed");
        let mut topics = vec![];
        while let Ok(t) = events.try_recv() {
            topics.push(t);
        }
        assert!(topics.contains(&Topic::Prs));
    }

    #[tokio::test]
    async fn a_failing_rerun_is_502_with_its_reason_and_does_not_refresh() {
        let snap = snapshot();
        let err = GhError::Failed {
            code: Some(1),
            stderr: "HTTP 500: boom".into(),
        };
        let kind = crate::gh::classify(&err).kind().to_string();
        let fake = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&snap))
            .on(&["api", "graphql"], Ok(&snap))
            .with_user("me")
            .on(&["run", "rerun"], Err(err));
        let (router, _app, gh, id, _dir) = ready(fake).await;
        let before = graphql_calls(&gh);
        let (s, v) = call(&router, "POST", &uri(id), Some(json!({"name": "unit"}))).await;
        assert_eq!(s, StatusCode::BAD_GATEWAY, "{v}");
        assert_eq!(v["reason"], kind);
        assert_eq!(reruns(&gh).len(), 1);
        assert_eq!(
            graphql_calls(&gh),
            before,
            "no refresh after a failed rerun"
        );
    }

    fn graphql_calls(gh: &FakeGh) -> usize {
        gh.calls()
            .iter()
            .filter(|c| c.starts_with(&["api".to_string(), "graphql".to_string()]))
            .count()
    }

    #[tokio::test]
    async fn rerun_refuses_what_is_not_rerunnable() {
        let (router, _app, gh, id, _dir) = ready(gh(None)).await;
        for name in ["lint", "e2e", "missing"] {
            let (s, v) = call(&router, "POST", &uri(id), Some(json!({"name": name}))).await;
            assert_eq!(s, StatusCode::CONFLICT, "{name}: {v}");
            assert_eq!(v["reason"], "not-rerunnable");
        }
        assert!(reruns(&gh).is_empty());
    }

    #[tokio::test]
    async fn rerun_checks_the_gh_account_like_merge() {
        let (router, _app, gh, id, _dir) = ready(gh(Some("other\n"))).await;
        let (s, v) = call(&router, "POST", &uri(id), Some(json!({"name": "unit"}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "{v}");
        assert_eq!(v["reason"], "account-changed");
        assert!(reruns(&gh).is_empty());

        let snap = snapshot();
        let unread = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&snap))
            .on(&["run", "rerun"], Ok(""))
            .on(
                &["api", "user"],
                Err(GhError::Failed {
                    code: Some(1),
                    stderr: "boom".into(),
                }),
            )
            .on(&["api", "user"], Ok("me\n"));
        let (router, app, gh, id, _dir) = ready(unread).await;
        assert!(app.gh.cached_user("github.com").is_none());
        let (s, v) = call(&router, "POST", &uri(id), Some(json!({"name": "unit"}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "{v}");
        assert_eq!(v["reason"], "account-unknown");
        assert!(reruns(&gh).is_empty());
        let _: Value = v;
    }
}
