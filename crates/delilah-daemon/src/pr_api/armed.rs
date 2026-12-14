//! "Merge when green" (spec 025, US3): a person arms one PR and Delilah merges it as soon
//! as its checks pass and nothing blocks it. This module holds the `PUT` and `DELETE
//! /tasks/{key}/prs/{id}/merge-when-green` routes and the evaluation the PR loop runs
//! after each check ([`evaluate`]). Only a person arms: nothing else calls the setter.

use std::future::Future;
use std::pin::Pin;

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, State};
use chrono::{DateTime, Utc};
use delilah_core::TaskKey;
use serde::Deserialize;

use super::dto::{PrView, TaskContext};
use super::known_task;
use super::merge::{
    REASON_ACCOUNT_CHANGED, REASON_HEAD_CHANGED, REASON_METHOD_NOT_ALLOWED, guard_account,
    guard_live_subtasks, merge_now, pick_method,
};
use crate::api::ApiError;
use crate::events::Topic;
use crate::pr_loop;
use crate::pr_types::{MergeMethod, PrState, ReviewDecision, Rollup};
use crate::prs;
use crate::state::AppState;
use crate::store_prs::{ArmDropped, ArmState, MergeWhenGreen, PrRow};

/// A `merging` older than this is taken as abandoned (the daemon died between the
/// compare-and-set and `gh`) and tried again.
const MERGING_STALE_SECS: i64 = 120;

#[derive(Debug, Deserialize, Default)]
pub struct ArmRequest {
    /// The merge method; the task's default when absent. The body itself may be empty.
    #[serde(default)]
    pub method: Option<MergeMethod>,
}

/// A 409 the client tells apart by `reason`.
fn refuse(message: &str, reason: &str) -> ApiError {
    ApiError::conflict_reason(message, reason)
}

/// The task's PR `id`, or 404.
async fn pr_of(app: &AppState, key: &TaskKey, id: i64) -> Result<PrRow, ApiError> {
    app.store
        .pr(id)
        .await?
        .filter(|r| r.task_key == key.as_str())
        .ok_or_else(|| ApiError::not_found(format!("{key} has no PR {id}")))
}

pub async fn arm(
    State(app): State<AppState>,
    Path((key, id)): Path<(String, i64)>,
    body: Bytes,
) -> Result<Json<PrView>, ApiError> {
    let key = known_task(&app, &key).await?;
    let request: ArmRequest = if body.iter().all(u8::is_ascii_whitespace) {
        ArmRequest::default()
    } else {
        serde_json::from_slice(&body).map_err(|e| ApiError::bad_request(e.to_string()))?
    };
    let row = pr_of(&app, &key, id).await?;

    // The same refusals as Merge, in the same order, plus the ones that only matter to
    // waiting.
    guard_live_subtasks(&app, &key).await?;
    guard_account(&app, &row).await?;
    let snapshot = row
        .snapshot
        .as_ref()
        .ok_or_else(|| refuse("the PR has not been read yet", "not-read"))?;
    if snapshot.state != PrState::Open {
        return Err(refuse("the PR is not open", "not-open"));
    }
    if snapshot.draft {
        return Err(refuse("the PR is a draft", "draft"));
    }
    let rollup = prs::ci_outcome(&snapshot.checks);
    if rollup == Rollup::None {
        return Err(refuse(
            "the PR has no checks to wait for: use Merge",
            "no-checks",
        ));
    }
    let method = pick_method(&app, &key, snapshot, request.method).await?;

    if app
        .store
        .get_merge_when_green(id)
        .await?
        .is_some_and(|a| a.dropped.is_none() && a.state == ArmState::Merging)
    {
        return Err(refuse("the PR is being merged right now", "merging"));
    }

    if rollup == Rollup::Success {
        // Nothing to wait for: merge now (scenario 6).
        merge_now(&app, &key, &row, Some(method), false, None).await?;
        app.store.set_merge_when_green(id, None).await?;
        pr_loop::check_task(&app, &key, true).await;
        app.emit(Topic::Prs);
        app.emit(Topic::Tasks);
    } else {
        let arm = MergeWhenGreen {
            method,
            armed_at: Utc::now().to_rfc3339(),
            state: ArmState::Waiting,
            dropped: None,
            merging_at: None,
            head: snapshot.head.clone(),
            // `guard_account` just asked `gh`, so the cache holds who is signed in now.
            armed_by: app.gh.cached_user(&row.host).unwrap_or_default(),
        };
        app.store.set_merge_when_green(id, Some(&arm)).await?;
        app.emit(Topic::Prs);
    }
    view(&app, &key, id).await
}

pub async fn disarm(
    State(app): State<AppState>,
    Path((key, id)): Path<(String, i64)>,
) -> Result<Json<PrView>, ApiError> {
    let key = known_task(&app, &key).await?;
    pr_of(&app, &key, id).await?;
    // A PR that is mid-merge cannot be called back; one already dropped keeps its reason.
    if let Some(arm) = app.store.get_merge_when_green(id).await?
        && arm.dropped.is_none()
    {
        if arm.state == ArmState::Merging && !stale(&arm) {
            return Err(refuse("the PR is being merged right now", "merging"));
        }
        drop_arm(&app, id, arm, "cancelled").await;
    }
    app.emit(Topic::Prs);
    view(&app, &key, id).await
}

async fn view(app: &AppState, key: &TaskKey, id: i64) -> Result<Json<PrView>, ApiError> {
    let row = pr_of(app, key, id).await?;
    let ctx = TaskContext::of(app, key).await?;
    Ok(Json(PrView::of(app, &row, &ctx).await?))
}

/// Keeps the arm stored as dropped, with the reason, until the next arm.
async fn drop_arm(app: &AppState, id: i64, mut arm: MergeWhenGreen, reason: &str) {
    arm.dropped = Some(ArmDropped {
        reason: reason.to_string(),
        at: Utc::now().to_rfc3339(),
    });
    if let Err(e) = app.store.set_merge_when_green(id, Some(&arm)).await {
        tracing::warn!(pr = id, "cannot drop the merge-when-green ({reason}): {e}");
    }
}

/// Whether a `merging` arm was left behind (older than [`MERGING_STALE_SECS`]).
fn stale(arm: &MergeWhenGreen) -> bool {
    arm.merging_at
        .as_deref()
        .and_then(|at| DateTime::parse_from_rfc3339(at).ok())
        .is_none_or(|at| (Utc::now() - at.with_timezone(&Utc)).num_seconds() >= MERGING_STALE_SECS)
}

/// What the PR loop runs after each check: for the task's armed PRs, drops the arm when
/// the PR can no longer be merged by it, and merges the ones that went green. A merge is
/// followed by a forced check, so archive-on-merge happens in the same tick.
///
/// Boxed because it reads the PR again, and that read spawns this evaluation: the future
/// type would otherwise contain itself.
pub(crate) fn evaluate<'a>(
    app: &'a AppState,
    key: &'a TaskKey,
) -> Pin<Box<dyn Future<Output = ()> + Send + 'a>> {
    Box::pin(evaluate_armed(app, key))
}

async fn evaluate_armed(app: &AppState, key: &TaskKey) {
    let Ok(rows) = app.store.prs_of(key).await else {
        return;
    };
    let mut merged = false;
    for row in rows {
        let Ok(Some(arm)) = app.store.get_merge_when_green(row.id).await else {
            continue;
        };
        if arm.dropped.is_none() {
            merged |= evaluate_one(app, key, &row, arm).await;
        }
    }
    if merged {
        pr_loop::check_task(app, key, true).await;
        app.emit(Topic::Prs);
        app.emit(Topic::Tasks);
    }
}

/// One armed PR; whether it was merged.
async fn evaluate_one(app: &AppState, key: &TaskKey, row: &PrRow, arm: MergeWhenGreen) -> bool {
    let Some(snapshot) = &row.snapshot else {
        return false;
    };
    // Cheap local checks first; `gh` is only asked once everything else says go.
    let verdict = match snapshot.state {
        PrState::Merged => Some("merged"),
        PrState::Closed => Some("closed"),
        PrState::Open if snapshot.draft => Some("draft"),
        PrState::Open if snapshot.review_decision == Some(ReviewDecision::ChangesRequested) => {
            Some("changes-requested")
        }
        PrState::Open => None,
    };
    if let Some(reason) = verdict {
        drop_arm(app, row.id, arm, reason).await;
        app.emit(Topic::Prs);
        return false;
    }
    // A commit arrived since the person armed: the green was for another head.
    if !arm.head.is_empty() && snapshot.head != arm.head {
        drop_arm(app, row.id, arm, REASON_HEAD_CHANGED).await;
        app.emit(Topic::Prs);
        return false;
    }
    // Failing or running checks: keep waiting (the CI-failed notice is the loop's).
    if prs::ci_outcome(&snapshot.checks) != Rollup::Success {
        return false;
    }
    if arm.state == ArmState::Merging {
        if !stale(&arm) {
            return false;
        }
        // Left behind by a daemon that died between the swap and `gh`: wait again, then
        // take it through the swap like any other. A swap, so a cancel in between stands.
        let seen = arm.merging_at.clone().unwrap_or_default();
        match app
            .store
            .cas_merge_when_green_reset_stale(row.id, &seen)
            .await
        {
            Ok(true) => {}
            _ => return false,
        }
    }
    // Who is signed in must still be who armed it (the process-wide cache may have been
    // refreshed by any other call since).
    // Fails closed: when the login cannot be read, nothing is merged and the arm keeps
    // waiting for the next tick.
    if !arm.armed_by.is_empty() {
        match app.gh.user_fresh(&row.host).await {
            Ok(now) if now == arm.armed_by => {}
            Ok(_) => {
                drop_arm(app, row.id, arm, REASON_ACCOUNT_CHANGED).await;
                app.emit(Topic::Prs);
                return false;
            }
            Err(e) => {
                tracing::warn!(
                    pr = row.id,
                    "merge when green waits: cannot read the gh account: {e}"
                );
                return false;
            }
        }
    }
    match app
        .store
        .cas_merge_when_green_waiting_to_merging(row.id)
        .await
    {
        Ok(true) => {}
        // Another evaluation has it, the arm is gone or it was cancelled.
        Ok(false) => return false,
        Err(e) => {
            tracing::warn!(pr = row.id, "merge-when-green swap: {e}");
            return false;
        }
    }
    let pin = Some(arm.head.as_str()).filter(|h| !h.is_empty());
    match merge_now(app, key, row, Some(arm.method), false, pin).await {
        Ok(_) => {
            if let Err(e) = app.store.set_merge_when_green(row.id, None).await {
                tracing::warn!(pr = row.id, "cannot clear the merge-when-green: {e}");
            }
            true
        }
        Err(e) => {
            let reason = match e.reason.as_deref() {
                Some(REASON_ACCOUNT_CHANGED) => REASON_ACCOUNT_CHANGED,
                Some(REASON_METHOD_NOT_ALLOWED) => REASON_METHOD_NOT_ALLOWED,
                _ => "merge-failed",
            };
            tracing::warn!(
                pr = row.id,
                reason,
                "merge when green did not merge: {}",
                e.message
            );
            // `gh` may have refused because someone merged it first: look again.
            pr_loop::check_task(app, key, true).await;
            let (now_merged, head_moved) = match app.store.pr(row.id).await {
                Ok(Some(r)) => r.snapshot.map_or((false, false), |s| {
                    (s.state == PrState::Merged, pin.is_some_and(|h| s.head != h))
                }),
                _ => (false, false),
            };
            let reason = if head_moved {
                REASON_HEAD_CHANGED
            } else {
                reason
            };
            let mut stored = app
                .store
                .get_merge_when_green(row.id)
                .await
                .ok()
                .flatten()
                .unwrap_or(arm);
            stored.state = ArmState::Waiting;
            stored.merging_at = None;
            drop_arm(
                app,
                row.id,
                stored,
                if now_merged { "merged" } else { reason },
            )
            .await;
            app.emit(Topic::Prs);
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::http::StatusCode;
    use serde_json::{Value, json};

    use super::*;
    use crate::gh::GhError;
    use crate::gh::fake::{FakeGh, PR_LIST, REPO_VIEW, bare_snapshot, ci_snapshot};
    use crate::pr_api::support::{call, setup};

    const KEY: &str = "PROJ-1";

    /// A repo whose PR reads as `first` and, after that, as `then`; signed in as `me`.
    fn fake_gh(first: &str, then: &str) -> FakeGh {
        FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(first))
            .on(&["api", "graphql"], Ok(then))
            .with_user("me")
            .on(&["pr", "merge"], Ok(""))
    }

    fn green() -> String {
        ci_snapshot("OPEN", "abc", "SUCCESS")
    }

    fn running() -> String {
        green().replace(
            "\"status\":\"COMPLETED\",\"conclusion\":\"SUCCESS\"",
            "\"status\":\"IN_PROGRESS\",\"conclusion\":null",
        )
    }

    fn key() -> TaskKey {
        TaskKey::new(KEY)
    }

    /// The router with the PR read once, and its id.
    async fn ready(gh: FakeGh) -> (axum::Router, AppState, Arc<FakeGh>, i64, impl Sized) {
        let gh = Arc::new(gh);
        let (router, app, dir) = setup(gh.clone()).await;
        pr_loop::check_task(&app, &key(), true).await;
        // The check spawns its follow-ups (autofix, this module's `evaluate`): let them
        // end before the test arms anything, or they would race its own evaluation.
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let id = app.store.prs_of(&key()).await.unwrap()[0].id;
        (router, app, gh, id, dir)
    }

    fn uri(id: i64) -> String {
        format!("/api/v1/tasks/{KEY}/prs/{id}/merge-when-green")
    }

    fn merges(gh: &FakeGh) -> usize {
        gh.calls()
            .iter()
            .filter(|c| c.starts_with(&["pr".to_string(), "merge".to_string()]))
            .count()
    }

    fn waiting(method: MergeMethod) -> MergeWhenGreen {
        MergeWhenGreen {
            method,
            armed_at: Utc::now().to_rfc3339(),
            state: ArmState::Waiting,
            dropped: None,
            merging_at: None,
            head: String::new(),
            armed_by: String::new(),
        }
    }

    async fn arm_it(app: &AppState, id: i64) {
        app.store
            .set_merge_when_green(id, Some(&waiting(MergeMethod::Squash)))
            .await
            .unwrap();
    }

    async fn stored(app: &AppState, id: i64) -> Option<MergeWhenGreen> {
        app.store.get_merge_when_green(id).await.unwrap()
    }

    fn topics(events: &mut tokio::sync::broadcast::Receiver<Topic>) -> Vec<Topic> {
        let mut out = vec![];
        while let Ok(t) = events.try_recv() {
            out.push(t);
        }
        out
    }

    #[tokio::test]
    async fn arming_a_running_pr_stores_it_waiting_and_emits_prs() {
        let r = running();
        let (router, app, gh, id, _dir) = ready(fake_gh(&r, &r)).await;
        let mut events = app.events.subscribe();
        let (s, v) = call(&router, "PUT", &uri(id), Some(json!({"method": "squash"}))).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["merge_when_green"]["state"], "waiting");
        assert_eq!(v["merge_when_green"]["method"], "squash");
        assert_eq!(stored(&app, id).await.unwrap().method, MergeMethod::Squash);
        assert!(topics(&mut events).contains(&Topic::Prs));
        assert_eq!(merges(&gh), 0);

        // The body may be empty: the task's default method.
        let (s, v) = call(&router, "PUT", &uri(id), None).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["merge_when_green"]["method"], "merge");
    }

    #[tokio::test]
    async fn arming_is_refused_like_merge() {
        let draft = running().replace("\"isDraft\":false", "\"isDraft\":true");
        let no_checks = bare_snapshot("OPEN", false);
        for (snapshot, reason) in [
            (ci_snapshot("CLOSED", "abc", "FAILURE"), "not-open"),
            (draft, "draft"),
            (no_checks, "no-checks"),
        ] {
            let (router, app, _gh, id, _dir) = ready(fake_gh(&snapshot, &snapshot)).await;
            let (s, v) = call(&router, "PUT", &uri(id), None).await;
            assert_eq!(s, StatusCode::CONFLICT, "{reason}: {v}");
            assert_eq!(v["reason"], reason);
            assert!(stored(&app, id).await.is_none());
        }

        let r = running();
        let (router, app, _gh, id, _dir) = ready(fake_gh(&r, &r)).await;
        let (s, v) = call(&router, "PUT", &uri(id), Some(json!({"method": "rebase"}))).await;
        assert_eq!(s, StatusCode::CONFLICT);
        assert_eq!(v["reason"], "method-not-allowed");
        assert!(stored(&app, id).await.is_none());
    }

    #[tokio::test]
    async fn arming_with_another_account_is_refused() {
        // The tab showed `me`; now `gh` answers `other`.
        let r = running();
        let (router, app, _gh, id, _dir) =
            ready(fake_gh(&r, &r).on(&["api", "user"], Ok("other\n"))).await;
        let (s, v) = call(&router, "PUT", &uri(id), None).await;
        assert_eq!(s, StatusCode::CONFLICT, "{v}");
        assert_eq!(v["reason"], "account-changed");
        assert!(stored(&app, id).await.is_none());

        // Signed out: the problem's kind.
        let signed_out = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&r))
            .on(
                &["api", "user"],
                Err(GhError::Failed {
                    code: Some(4),
                    stderr: "run: gh auth login".into(),
                }),
            );
        let (router, app, _gh, id, _dir) = ready(signed_out).await;
        let (s, v) = call(&router, "PUT", &uri(id), None).await;
        assert_eq!(s, StatusCode::CONFLICT, "{v}");
        assert_eq!(v["reason"], "signed-out");
        assert!(stored(&app, id).await.is_none());
    }

    #[tokio::test]
    async fn a_parent_with_live_subtasks_cannot_be_armed() {
        let r = running();
        let (router, app, _gh, id, _dir) = ready(fake_gh(&r, &r)).await;
        let key = key();
        app.store
            .set_kind(&key, delilah_core::hierarchy::TaskKind::ParentTask, None)
            .await
            .unwrap();
        let mut child = delilah_core::Task::new(TaskKey::new("C-1"), "child", "project");
        child.kind = delilah_core::hierarchy::TaskKind::Subtask;
        child.parent_task = Some(key);
        app.store.create_task(&child).await.unwrap();
        let (s, v) = call(&router, "PUT", &uri(id), None).await;
        assert_eq!(s, StatusCode::CONFLICT, "{v}");
        assert_eq!(v["error"], "live-subtasks");
        assert!(stored(&app, id).await.is_none());
    }

    #[tokio::test]
    async fn arming_a_green_pr_merges_it_now_and_returns_the_merged_pr() {
        let merged = ci_snapshot("MERGED", "abc", "SUCCESS");
        let (router, app, gh, id, _dir) = ready(fake_gh(&green(), &merged)).await;
        let mut events = app.events.subscribe();
        let (s, v) = call(&router, "PUT", &uri(id), Some(json!({"method": "squash"}))).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["snapshot"]["state"], "merged");
        assert_eq!(v["merge_when_green"], Value::Null);
        assert_eq!(merges(&gh), 1);
        assert!(stored(&app, id).await.is_none());
        let t = topics(&mut events);
        assert!(t.contains(&Topic::Prs) && t.contains(&Topic::Tasks));
    }

    #[tokio::test]
    async fn disarming_cancels_and_keeps_the_reason() {
        let r = running();
        let (router, app, gh, id, _dir) = ready(fake_gh(&r, &r)).await;
        arm_it(&app, id).await;
        let mut events = app.events.subscribe();
        let (s, v) = call(&router, "DELETE", &uri(id), None).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["merge_when_green"]["dropped"]["reason"], "cancelled");
        assert!(topics(&mut events).contains(&Topic::Prs));
        // Cancelled arms are not evaluated again.
        evaluate(&app, &key()).await;
        assert_eq!(merges(&gh), 0);

        // Nothing armed: still fine, and still no arm.
        let (router, _app, _gh, id2, _dir2) = ready(gh_running()).await;
        let (s, v) = call(&router, "DELETE", &uri(id2), None).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["merge_when_green"], Value::Null);
        // Unknown PR.
        let (s, _) = call(&router, "DELETE", &uri(9999), None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }

    fn gh_running() -> FakeGh {
        fake_gh(&running(), &running())
    }

    #[tokio::test]
    async fn a_manual_merge_clears_the_arm() {
        let merged = ci_snapshot("MERGED", "abc", "SUCCESS");
        let (router, app, _gh, id, _dir) = ready(fake_gh(&green(), &merged)).await;
        arm_it(&app, id).await;
        let (s, v) = call(
            &router,
            "POST",
            &format!("/api/v1/tasks/{KEY}/prs/{id}/merge"),
            None,
        )
        .await;
        assert_eq!(s, StatusCode::OK, "{v}");
        assert_eq!(v["merge_when_green"], Value::Null);
        assert!(stored(&app, id).await.is_none());
    }

    #[tokio::test]
    async fn the_pr_list_shows_the_arm_and_a_snapshot_save_keeps_it() {
        let r = running();
        let (router, app, _gh, id, _dir) = ready(gh_running()).await;
        let _ = r;
        arm_it(&app, id).await;
        pr_loop::check_task(&app, &key(), true).await;
        let (_, v) = call(&router, "GET", &format!("/api/v1/tasks/{KEY}/prs"), None).await;
        assert_eq!(v["prs"][0]["merge_when_green"]["state"], "waiting");
    }

    #[tokio::test]
    async fn a_green_armed_pr_is_merged_once_and_the_task_archived_in_the_same_tick() {
        let merged = ci_snapshot("MERGED", "abc", "SUCCESS");
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &merged)).await;
        arm_it(&app, id).await;
        let mut events = app.events.subscribe();
        // Two evaluations at once: the swap lets only one reach `gh`.
        let k = key();
        tokio::join!(evaluate(&app, &k), evaluate(&app, &k));
        assert_eq!(merges(&gh), 1);
        assert!(stored(&app, id).await.is_none());
        let row = app.store.pr(id).await.unwrap().unwrap();
        assert_eq!(row.snapshot.unwrap().state, PrState::Merged);
        let task = app.store.get_task(&k).await.unwrap().unwrap();
        assert!(task.status.is_terminal(), "archived: {:?}", task.status);
        let t = topics(&mut events);
        assert!(t.contains(&Topic::Prs) && t.contains(&Topic::Tasks));
    }

    #[tokio::test]
    async fn failing_or_running_checks_keep_waiting() {
        for snapshot in [running(), ci_snapshot("OPEN", "abc", "FAILURE")] {
            let (_router, app, gh, id, _dir) = ready(fake_gh(&snapshot, &snapshot)).await;
            arm_it(&app, id).await;
            evaluate(&app, &key()).await;
            let arm = stored(&app, id).await.unwrap();
            assert!(arm.dropped.is_none() && arm.state == ArmState::Waiting);
            assert_eq!(merges(&gh), 0);
        }
    }

    #[tokio::test]
    async fn what_blocks_the_merge_drops_the_arm_with_its_reason() {
        let changes = green().replace(
            "\"reviewDecision\":null",
            "\"reviewDecision\":\"CHANGES_REQUESTED\"",
        );
        let draft = green().replace("\"isDraft\":false", "\"isDraft\":true");
        for (snapshot, reason) in [
            (ci_snapshot("CLOSED", "abc", "SUCCESS"), "closed"),
            (ci_snapshot("MERGED", "abc", "SUCCESS"), "merged"),
            (draft, "draft"),
            (changes, "changes-requested"),
        ] {
            let (_router, app, gh, id, _dir) = ready(fake_gh(&snapshot, &snapshot)).await;
            arm_it(&app, id).await;
            evaluate(&app, &key()).await;
            let arm = stored(&app, id).await.unwrap();
            assert_eq!(arm.dropped.unwrap().reason, reason);
            assert_eq!(merges(&gh), 0, "{reason}");
        }
    }

    #[tokio::test]
    async fn an_account_change_or_a_method_no_longer_allowed_drops_the_arm() {
        let g = green();
        let (_router, app, gh, id, _dir) =
            ready(fake_gh(&g, &g).on(&["api", "user"], Ok("other\n"))).await;
        arm_it(&app, id).await;
        evaluate(&app, &key()).await;
        assert_eq!(
            stored(&app, id).await.unwrap().dropped.unwrap().reason,
            "account-changed"
        );
        assert_eq!(merges(&gh), 0);

        let (_router, app, gh, id, _dir) = ready(fake_gh(&g, &g)).await;
        app.store
            .set_merge_when_green(id, Some(&waiting(MergeMethod::Rebase)))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        assert_eq!(
            stored(&app, id).await.unwrap().dropped.unwrap().reason,
            "method-not-allowed"
        );
        assert_eq!(merges(&gh), 0);
    }

    #[tokio::test]
    async fn a_failed_merge_drops_the_arm_as_merge_failed() {
        let g = green();
        let fake = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&g))
            .with_user("me")
            .on(
                &["pr", "merge"],
                Err(GhError::Failed {
                    code: Some(1),
                    stderr: "not mergeable".into(),
                }),
            );
        let (_router, app, gh, id, _dir) = ready(fake).await;
        arm_it(&app, id).await;
        evaluate(&app, &key()).await;
        let arm = stored(&app, id).await.unwrap();
        assert_eq!(arm.dropped.unwrap().reason, "merge-failed");
        assert_eq!(merges(&gh), 1);
        // A dropped arm is not tried again.
        evaluate(&app, &key()).await;
        assert_eq!(merges(&gh), 1);
    }

    #[tokio::test]
    async fn live_subtasks_appearing_drop_the_arm_as_merge_failed() {
        let g = green();
        let (_router, app, gh, id, _dir) = ready(fake_gh(&g, &g)).await;
        arm_it(&app, id).await;
        let key = key();
        app.store
            .set_kind(&key, delilah_core::hierarchy::TaskKind::ParentTask, None)
            .await
            .unwrap();
        let mut child = delilah_core::Task::new(TaskKey::new("C-1"), "child", "project");
        child.kind = delilah_core::hierarchy::TaskKind::Subtask;
        child.parent_task = Some(key.clone());
        app.store.create_task(&child).await.unwrap();
        evaluate(&app, &key).await;
        assert_eq!(
            stored(&app, id).await.unwrap().dropped.unwrap().reason,
            "merge-failed"
        );
        assert_eq!(merges(&gh), 0);
    }

    #[tokio::test]
    async fn a_merging_arm_is_left_alone_until_it_is_120_seconds_old() {
        let merged = ci_snapshot("MERGED", "abc", "SUCCESS");
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &merged)).await;
        let mut arm = waiting(MergeMethod::Squash);
        arm.state = ArmState::Merging;
        arm.merging_at = Some((Utc::now() - chrono::Duration::seconds(5)).to_rfc3339());
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        assert_eq!(merges(&gh), 0);
        assert_eq!(stored(&app, id).await.unwrap().state, ArmState::Merging);

        arm.merging_at = Some((Utc::now() - chrono::Duration::seconds(200)).to_rfc3339());
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        assert_eq!(merges(&gh), 1);
        assert!(stored(&app, id).await.is_none());
    }

    #[tokio::test]
    async fn arming_stores_the_head_and_the_account() {
        let r = running();
        let (router, app, _gh, id, _dir) = ready(fake_gh(&r, &r)).await;
        let (s, v) = call(&router, "PUT", &uri(id), None).await;
        assert_eq!(s, StatusCode::OK, "{v}");
        let arm = stored(&app, id).await.unwrap();
        assert_eq!((arm.head.as_str(), arm.armed_by.as_str()), ("abc", "me"));
        assert!(v["merge_when_green"].get("head").is_none());
    }

    #[tokio::test]
    async fn the_armed_merge_is_pinned_to_the_head_and_checks_the_account() {
        let merged = ci_snapshot("MERGED", "abc", "SUCCESS");
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &merged)).await;
        let mut arm = waiting(MergeMethod::Squash);
        arm.head = "abc".into();
        arm.armed_by = "me".into();
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        let call = gh
            .calls()
            .into_iter()
            .find(|c| c.starts_with(&["pr".to_string(), "merge".to_string()]))
            .unwrap();
        assert!(
            call.join(" ").contains("--match-head-commit abc"),
            "{call:?}"
        );
        // The account was asked live, once per evaluation and once by the merge itself.
        assert!(
            gh.calls()
                .iter()
                .any(|c| c.starts_with(&["api".to_string(), "user".to_string()]))
        );
    }

    #[tokio::test]
    async fn a_new_head_drops_the_arm_and_never_merges() {
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &green())).await;
        let mut arm = waiting(MergeMethod::Squash);
        arm.head = "old".into();
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        assert_eq!(
            stored(&app, id).await.unwrap().dropped.unwrap().reason,
            "head-changed"
        );
        assert_eq!(merges(&gh), 0);
    }

    #[tokio::test]
    async fn a_rejected_pinned_merge_on_a_moved_head_is_head_changed() {
        let moved = ci_snapshot("OPEN", "def", "SUCCESS");
        let fake = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&green()))
            .on(&["api", "graphql"], Ok(&moved))
            .with_user("me")
            .on(
                &["pr", "merge"],
                Err(GhError::Failed {
                    code: Some(1),
                    stderr: "head branch was modified".into(),
                }),
            );
        let (_router, app, gh, id, _dir) = ready(fake).await;
        let mut arm = waiting(MergeMethod::Squash);
        arm.head = "abc".into();
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        assert_eq!(
            stored(&app, id).await.unwrap().dropped.unwrap().reason,
            "head-changed"
        );
        assert_eq!(merges(&gh), 1);
    }

    #[tokio::test]
    async fn the_account_that_armed_must_still_be_signed_in_whatever_the_cache_says() {
        let g = green();
        // `gh` first answers `me` (what the cache will hold), then `other` (the live login).
        let (_router, app, gh, id, _dir) = ready(
            fake_gh(&g, &g)
                .on(&["api", "user"], Ok("me\n"))
                .on(&["api", "user"], Ok("other\n")),
        )
        .await;
        let mut arm = waiting(MergeMethod::Squash);
        arm.armed_by = "me".into();
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        // The cache agrees with who armed; only the live answer differs.
        let host = app.store.pr(id).await.unwrap().unwrap().host;
        assert_eq!(app.gh.user(&host).await.unwrap(), "me");
        evaluate(&app, &key()).await;
        assert_eq!(
            stored(&app, id).await.unwrap().dropped.unwrap().reason,
            "account-changed"
        );
        assert_eq!(merges(&gh), 0);
    }

    #[tokio::test]
    async fn an_unreadable_account_never_merges_and_the_arm_keeps_waiting() {
        let g = green();
        let fake = FakeGh::new()
            .on(&["repo", "view"], Ok(REPO_VIEW))
            .on(&["pr", "list"], Ok(PR_LIST))
            .on(&["api", "graphql"], Ok(&g))
            .on(
                &["api", "user"],
                Err(GhError::Failed {
                    code: Some(1),
                    stderr: "network down".into(),
                }),
            )
            .on(&["pr", "merge"], Ok(""));
        let (_router, app, gh, id, _dir) = ready(fake).await;
        let mut arm = waiting(MergeMethod::Squash);
        arm.armed_by = "me".into();
        app.store
            .set_merge_when_green(id, Some(&arm))
            .await
            .unwrap();
        evaluate(&app, &key()).await;
        evaluate(&app, &key()).await;
        let arm = stored(&app, id).await.unwrap();
        assert!(arm.dropped.is_none() && arm.state == ArmState::Waiting);
        assert_eq!(merges(&gh), 0);
    }

    #[tokio::test]
    async fn an_arm_without_a_head_skips_the_head_check_and_merges_pinned_to_the_snapshot() {
        let merged = ci_snapshot("MERGED", "abc", "SUCCESS");
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &merged)).await;
        arm_it(&app, id).await;
        assert!(stored(&app, id).await.unwrap().head.is_empty());
        evaluate(&app, &key()).await;
        assert_eq!(merges(&gh), 1);
        let call = gh
            .calls()
            .into_iter()
            .find(|c| c.starts_with(&["pr".to_string(), "merge".to_string()]))
            .unwrap();
        assert!(
            call.join(" ").contains("--match-head-commit abc"),
            "{call:?}"
        );
        assert!(stored(&app, id).await.is_none());
    }

    #[tokio::test]
    async fn a_cancelled_arm_never_moves_to_merging_even_for_a_stale_evaluation() {
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &green())).await;
        arm_it(&app, id).await;
        let row = app.store.pr(id).await.unwrap().unwrap();
        let seen = stored(&app, id).await.unwrap();
        // The person cancels after the evaluation read the arm.
        let (s, _) = call(&_router, "DELETE", &uri(id), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(!evaluate_one(&app, &key(), &row, seen).await);
        assert_eq!(merges(&gh), 0);
        let arm = stored(&app, id).await.unwrap();
        assert_eq!(arm.state, ArmState::Waiting);
        assert_eq!(arm.dropped.unwrap().reason, "cancelled");
        assert!(
            !app.store
                .cas_merge_when_green_waiting_to_merging(id)
                .await
                .unwrap()
        );
    }

    #[tokio::test]
    async fn resetting_a_stale_merging_never_resurrects_a_cancelled_arm() {
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &green())).await;
        let mut stale_arm = waiting(MergeMethod::Squash);
        stale_arm.state = ArmState::Merging;
        stale_arm.merging_at = Some((Utc::now() - chrono::Duration::seconds(300)).to_rfc3339());
        app.store
            .set_merge_when_green(id, Some(&stale_arm))
            .await
            .unwrap();
        let row = app.store.pr(id).await.unwrap().unwrap();
        // Cancelled (stale merging is cancellable) after the evaluation read it.
        let mut cancelled = stale_arm.clone();
        cancelled.dropped = Some(ArmDropped {
            reason: "cancelled".into(),
            at: Utc::now().to_rfc3339(),
        });
        app.store
            .set_merge_when_green(id, Some(&cancelled))
            .await
            .unwrap();
        assert!(!evaluate_one(&app, &key(), &row, stale_arm).await);
        assert_eq!(stored(&app, id).await.unwrap(), cancelled);
        assert_eq!(merges(&gh), 0);
    }

    #[tokio::test]
    async fn the_pr_loop_runs_the_evaluation_after_a_check() {
        let (_router, app, gh, id, _dir) = ready(fake_gh(&green(), &green())).await;
        arm_it(&app, id).await;
        pr_loop::check_task(&app, &key(), true).await;
        for _ in 0..100 {
            if merges(&gh) > 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert_eq!(merges(&gh), 1);
    }
}
