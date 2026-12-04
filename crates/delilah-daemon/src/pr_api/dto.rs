//! What the PR routes send and receive.

use chrono::{DateTime, Utc};
use delilah_core::hierarchy::TaskKind;
use delilah_core::{ProjectSettings, TaskKey};
use serde::{Deserialize, Serialize};

use crate::api::ApiError;
use crate::autofix::{self, PrAutofix, State, StopReason};
use crate::integration::{self, Base};
use crate::pr_types::{
    Check, MergeMethod, Outcome, PrState, ReviewComment, ReviewDecision, Rollup, Snapshot,
};
use crate::prs;
use crate::state::AppState;
use crate::store_prs::{ArmDropped, ArmState, MergeWhenGreen, PrRow};

#[derive(Serialize)]
pub struct SnapshotView {
    state: PrState,
    draft: bool,
    title: String,
    head: String,
    base: String,
    checks: Vec<CheckView>,
    /// How many checks the PR has on GitHub (spec 025): more than `checks_shown` when the
    /// read keeps only the first 100.
    checks_total: usize,
    /// How many of them `checks` lists.
    checks_shown: usize,
    ci: Rollup,
    review_decision: Option<ReviewDecision>,
    comments: usize,
    review_comments: Vec<ReviewComment>,
    merge_methods: Vec<MergeMethod>,
}

/// A check as the PR tab shows it: the stored check, flattened, plus what the view adds.
#[derive(Serialize)]
pub struct CheckView {
    #[serde(flatten)]
    check: Check,
    /// Whether "Reintentar" works on it.
    #[serde(default)]
    rerunnable: bool,
    /// Short text about the check (its duration); `null` when there is none.
    #[serde(default)]
    detail: Option<String>,
}

impl From<&Check> for CheckView {
    fn from(check: &Check) -> Self {
        Self {
            check: check.clone(),
            rerunnable: job_of(check).is_some(),
            detail: duration_text(check),
        }
    }
}

/// The GitHub Actions job a failed check ran as: its URL is
/// `https://<host>/<owner>/<repo>/actions/runs/<run>/job/<job>` with numeric ids. `None`
/// for any other outcome or URL (an external status, a run without a job).
pub(super) fn job_of(check: &Check) -> Option<u64> {
    if check.outcome != Outcome::Failure {
        return None;
    }
    let url = check.url.as_deref()?.strip_prefix("https://")?;
    let path = url.split(['?', '#']).next()?;
    let parts: Vec<&str> = path.split('/').collect();
    let [host, owner, repo, "actions", "runs", run, "job", job] = parts[..] else {
        return None;
    };
    let numeric = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if host.is_empty() || owner.is_empty() || repo.is_empty() || !numeric(run) {
        return None;
    }
    numeric(job).then(|| job.parse().ok()).flatten()
}

/// How long a finished check ran, as "1m 30s"; `None` without both times.
fn duration_text(check: &Check) -> Option<String> {
    let secs = (check.finished_at? - check.started_at?).num_seconds();
    if secs < 0 {
        return None;
    }
    Some(match (secs / 3600, secs / 60 % 60, secs % 60) {
        (0, 0, s) => format!("{s}s"),
        (0, m, s) => format!("{m}m {s}s"),
        (h, m, _) => format!("{h}h {m}m"),
    })
}

/// What clients see of a PR's merge-when-green: the watcher's bookkeeping stays out.
#[derive(Serialize)]
pub struct MergeWhenGreenView {
    method: MergeMethod,
    armed_at: String,
    state: ArmState,
    dropped: Option<ArmDropped>,
}

impl From<&MergeWhenGreen> for MergeWhenGreenView {
    fn from(a: &MergeWhenGreen) -> Self {
        Self {
            method: a.method,
            armed_at: a.armed_at.clone(),
            state: a.state,
            dropped: a.dropped.clone(),
        }
    }
}

#[derive(Serialize)]
pub struct PrView {
    id: i64,
    repo: String,
    host: String,
    owner_name: String,
    number: i64,
    url: String,
    linked_by: String,
    /// The id of the PR that replaced this closed one.
    replaced_by: Option<i64>,
    /// The PR's head branch, from its snapshot.
    head_branch: Option<String>,
    checked_at: Option<DateTime<Utc>>,
    error: Option<String>,
    snapshot: Option<SnapshotView>,
    /// `null` until CI autofix first acts on the PR.
    autofix: Option<PrAutofixView>,
    /// What Merge will use; `null` while the repository's methods are unknown.
    method: Option<MergeMethod>,
    /// The branch the PR targets (`null` until it is read).
    base_branch: Option<String>,
    /// The branch it should target: the parent task's for a subtask, else `null`.
    expected_base: Option<String>,
    /// `null` until a person arms merge-when-green on it.
    merge_when_green: Option<MergeWhenGreenView>,
}

/// What a task's PRs need beyond the PR itself: its kind and project settings (the merge
/// method) and, for a subtask, the parent task's branch.
pub(super) struct TaskContext {
    kind: TaskKind,
    settings: ProjectSettings,
    expected_base: Option<String>,
}

impl TaskContext {
    pub(super) async fn of(app: &AppState, key: &TaskKey) -> Result<Self, ApiError> {
        let Some(task) = app.store.get_task(key).await? else {
            return Ok(Self {
                kind: TaskKind::Normal,
                settings: ProjectSettings::default(),
                expected_base: None,
            });
        };
        let settings = match &task.project {
            Some(name) => app
                .store
                .project(name)
                .await
                .map(|p| p.settings)
                .unwrap_or_default(),
            None => ProjectSettings::default(),
        };
        // A subtask whose parent has no workspace has no expected base to compare.
        let expected_base = match integration::base_for(&app.store, &task).await {
            Ok(Base::Branch(b)) => Some(b),
            _ => None,
        };
        Ok(Self {
            kind: task.kind,
            settings,
            expected_base,
        })
    }

    /// The method Merge uses when the request names none.
    pub(super) fn method(&self, allowed: &[MergeMethod]) -> Option<MergeMethod> {
        integration::preferred_method(self.kind, &self.settings, allowed)
    }
}

/// What clients see of a PR's autofix state: the internal `session` stays out.
#[derive(Serialize)]
pub struct PrAutofixView {
    state: State,
    attempts: u32,
    limit: u32,
    sha: Option<String>,
    sent_at: Option<String>,
    reason: Option<StopReason>,
}

#[derive(Serialize)]
pub struct Problem {
    pub(super) kind: String,
    pub(super) message: String,
}

#[derive(Serialize)]
pub struct TaskPrs {
    pub(super) account: Option<String>,
    pub(super) problem: Option<Problem>,
    pub(super) prs: Vec<PrView>,
}

#[derive(Deserialize)]
pub struct LinkRequest {
    pub(super) url: String,
}

#[derive(Deserialize)]
pub struct ProposalQuery {
    pub(super) repo: Option<String>,
}

#[derive(Serialize)]
pub struct Proposal {
    pub(super) repo: String,
    pub(super) title: String,
    pub(super) body: String,
    pub(super) base: String,
    pub(super) needs_push: bool,
    /// The task's repos that have no open PR yet.
    pub(super) repos: Vec<String>,
}

#[derive(Deserialize)]
pub struct OpenRequest {
    #[serde(default)]
    pub(super) repo: Option<String>,
    pub(super) title: String,
    #[serde(default)]
    pub(super) body: String,
    #[serde(default)]
    pub(super) draft: bool,
    /// Parent task only: commit `chore: start <KEY> <title>` when the branch has none.
    #[serde(default)]
    pub(super) empty_commit: bool,
}

impl From<&Snapshot> for SnapshotView {
    fn from(s: &Snapshot) -> Self {
        Self {
            state: s.state,
            draft: s.draft,
            title: s.title.clone(),
            head: s.head.clone(),
            base: s.base.clone(),
            checks: s.checks.iter().map(CheckView::from).collect(),
            checks_total: s.checks_total.unwrap_or(0).max(s.checks.len()),
            checks_shown: s.checks.len(),
            ci: prs::ci_outcome(&s.checks),
            review_decision: s.review_decision,
            comments: s.comments.len(),
            review_comments: s.review_comments.clone(),
            merge_methods: s.merge_methods.clone(),
        }
    }
}

impl From<&PrAutofix> for PrAutofixView {
    fn from(a: &PrAutofix) -> Self {
        Self {
            state: a.state,
            attempts: a.attempts,
            limit: autofix::LIMIT,
            sha: a.sha.clone(),
            sent_at: a.sent_at.clone(),
            reason: a.reason,
        }
    }
}

impl PrView {
    /// The PR with the arm read from its column (`PrRow` does not carry it).
    pub(super) fn armed(mut self, arm: Option<&MergeWhenGreen>) -> Self {
        self.merge_when_green = arm.map(MergeWhenGreenView::from);
        self
    }

    /// `with`, plus the arm read from its column: what the list and the routes answer.
    pub(super) async fn of(
        app: &AppState,
        row: &PrRow,
        ctx: &TaskContext,
    ) -> Result<Self, ApiError> {
        let arm = app.store.get_merge_when_green(row.id).await?;
        Ok(Self::with(row, ctx).armed(arm.as_ref()))
    }

    /// The PR with what the task's kind adds: the merge method and the expected base.
    pub(super) fn with(row: &PrRow, ctx: &TaskContext) -> Self {
        let method = row
            .snapshot
            .as_ref()
            .and_then(|s| ctx.method(&s.merge_methods));
        Self {
            method,
            expected_base: ctx.expected_base.clone(),
            ..Self::from(row)
        }
    }
}

impl From<&PrRow> for PrView {
    fn from(row: &PrRow) -> Self {
        Self {
            method: None,
            base_branch: row.snapshot.as_ref().map(|s| s.base.clone()),
            expected_base: None,
            merge_when_green: None,
            id: row.id,
            repo: row.repo.clone(),
            host: row.host.clone(),
            owner_name: row.owner_name.clone(),
            number: row.number,
            url: row.url.clone(),
            linked_by: row.linked_by.clone(),
            replaced_by: row.replaced_by,
            head_branch: row.snapshot.as_ref().and_then(|s| s.head_branch.clone()),
            checked_at: row.checked_at,
            error: row.error.clone(),
            snapshot: row.snapshot.as_ref().map(SnapshotView::from),
            autofix: row.autofix.as_ref().map(PrAutofixView::from),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pr_api::support::{call, fake, setup};
    use crate::pr_loop;
    use delilah_core::TaskKey;

    #[tokio::test]
    async fn each_pr_carries_replaced_by_and_head_branch_and_comes_ordered() {
        let (router, app, _dir) = setup(fake()).await;
        let key = TaskKey::new("PROJ-1");
        pr_loop::check_task(&app, &key, true).await;
        let new = |repo: &str, n: i64, by: &str| crate::store_prs::NewPr {
            repo: repo.into(),
            host: "github.com".into(),
            owner_name: "me/other".into(),
            number: n,
            url: format!("https://github.com/me/other/pull/{n}"),
            linked_by: by.into(),
        };
        app.store
            .link_pr(&key, &new("github.com/me/other", 90, "agent"))
            .await
            .unwrap();
        app.store
            .link_pr(&key, &new(".", 91, "agent"))
            .await
            .unwrap();
        let (_, v) = call(&router, "GET", "/api/v1/tasks/PROJ-1/prs", None).await;
        let prs = v["prs"].as_array().unwrap();
        assert_eq!(prs.first().unwrap()["repo"], ".");
        assert_eq!(prs.last().unwrap()["repo"], "github.com/me/other");
        assert_eq!(prs.last().unwrap()["linked_by"], "agent");
        for p in prs {
            let o = p.as_object().unwrap();
            assert!(o.contains_key("replaced_by") && o.contains_key("head_branch"));
        }
    }

    #[tokio::test]
    async fn each_pr_carries_autofix_without_the_session_and_null_when_it_never_acted() {
        let (router, app, _dir) = setup(fake()).await;
        let key = TaskKey::new("PROJ-1");
        pr_loop::check_task(&app, &key, true).await;
        let (s, v) = call(&router, "GET", "/api/v1/tasks/PROJ-1/prs", None).await;
        assert_eq!(s, axum::http::StatusCode::OK);
        assert!(v["prs"][0]["autofix"].is_null());
        assert!(v["prs"][0].as_object().unwrap().contains_key("autofix"));

        let pr = app.store.prs_of(&key).await.unwrap().remove(0);
        let a = PrAutofix {
            state: State::Stopped,
            attempts: 3,
            sha: Some("abc".into()),
            session: Some("s-1".into()),
            sent_at: Some("2026-01-01T00:00:00Z".into()),
            reason: Some(StopReason::Limit),
        };
        assert!(
            app.store
                .update_pr_autofix(pr.id, None, Some(&a))
                .await
                .unwrap()
        );
        let (_, v) = call(&router, "GET", "/api/v1/tasks/PROJ-1/prs", None).await;
        assert_eq!(
            v["prs"][0]["autofix"],
            serde_json::json!({
                "state": "stopped", "attempts": 3, "limit": 3, "sha": "abc",
                "sent_at": "2026-01-01T00:00:00Z", "reason": "limit",
            })
        );
    }

    #[test]
    fn the_new_fields_are_additive_and_old_names_stay() {
        let snapshot = crate::prs::tests::snapshot(
            PrState::Open,
            vec![Check {
                name: "build".into(),
                outcome: crate::pr_types::Outcome::Failure,
                url: Some("https://ci/1".into()),
                started_at: None,
                finished_at: None,
            }],
        );
        let row = PrRow {
            id: 4,
            task_key: "PROJ-1".into(),
            repo: ".".into(),
            host: "github.com".into(),
            owner_name: "me/repo".into(),
            number: 1,
            url: "https://github.com/me/repo/pull/1".into(),
            linked_by: "detected".into(),
            snapshot: Some(snapshot),
            marks: crate::pr_types::Marks::default(),
            checked_at: None,
            error: None,
            error_kind: None,
            created_at: Utc::now(),
            autofix: None,
            replaced_by: None,
        };
        let arm = MergeWhenGreen {
            method: MergeMethod::Squash,
            armed_at: "2026-12-03T10:00:00Z".into(),
            state: ArmState::Waiting,
            dropped: None,
            merging_at: Some("internal".into()),
            head: "deadbeef".into(),
            armed_by: "me".into(),
        };
        let v = serde_json::to_value(PrView::from(&row).armed(Some(&arm))).unwrap();
        let check = &v["snapshot"]["checks"][0];
        // The stored check's fields keep their names, flattened.
        for old in ["name", "outcome", "url", "started_at", "finished_at"] {
            assert!(check.get(old).is_some(), "{old}");
        }
        assert_eq!(check["rerunnable"], false);
        assert!(check["detail"].is_null());
        assert_eq!(v["snapshot"]["checks_total"], 1);
        assert_eq!(v["snapshot"]["checks_shown"], 1);
        for old in [
            "state",
            "draft",
            "ci",
            "comments",
            "merge_methods",
            "review_comments",
        ] {
            assert!(v["snapshot"].get(old).is_some(), "{old}");
        }
        assert_eq!(
            v["merge_when_green"],
            serde_json::json!({
                "method": "squash", "armed_at": "2026-12-03T10:00:00Z",
                "state": "waiting", "dropped": null,
            })
        );
        let unarmed = serde_json::to_value(PrView::from(&row)).unwrap();
        assert!(unarmed["merge_when_green"].is_null());
        assert!(
            unarmed
                .as_object()
                .unwrap()
                .contains_key("merge_when_green")
        );
        for old in [
            "id",
            "repo",
            "number",
            "url",
            "autofix",
            "method",
            "base_branch",
        ] {
            assert!(unarmed.get(old).is_some(), "{old}");
        }
    }

    fn check(outcome: crate::pr_types::Outcome, url: &str) -> Check {
        Check {
            name: "build".into(),
            outcome,
            url: Some(url.into()),
            started_at: None,
            finished_at: None,
        }
    }

    #[test]
    fn job_of_needs_a_failure_and_an_actions_job_url_with_numeric_ids() {
        use crate::pr_types::Outcome::{Failure, Success};
        let ok = "https://github.com/o/r/actions/runs/12/job/34";
        assert_eq!(job_of(&check(Failure, ok)), Some(34));
        assert_eq!(job_of(&check(Failure, &format!("{ok}?pr=7"))), Some(34));
        assert_eq!(job_of(&check(Success, ok)), None);
        for bad in [
            "https://github.com/o/r/actions/runs/12",
            "https://github.com/o/r/actions/runs/x/job/34",
            "https://github.com/o/r/actions/runs/12/job/3x",
            "https://github.com/o/r/actions/runs/12/job/",
            "https://github.com/o/r/actions/runs/12/job/34/extra",
            "https://github.com/o/r/pull/7/checks",
            "http://github.com/o/r/actions/runs/12/job/34",
            "https://ci.example.com/build/1",
        ] {
            assert_eq!(job_of(&check(Failure, bad)), None, "{bad}");
        }
        let mut none = check(Failure, ok);
        none.url = None;
        assert_eq!(job_of(&none), None);
    }

    #[test]
    fn detail_is_the_duration_when_both_times_are_known() {
        let at = |s: &str| Some(s.parse::<DateTime<Utc>>().unwrap());
        let mut c = check(crate::pr_types::Outcome::Success, "u");
        assert_eq!(duration_text(&c), None);
        c.started_at = at("2026-10-20T09:00:00Z");
        assert_eq!(duration_text(&c), None);
        for (end, text) in [
            ("2026-10-20T09:00:42Z", "42s"),
            ("2026-10-20T09:01:30Z", "1m 30s"),
            ("2026-10-20T10:05:00Z", "1h 5m"),
        ] {
            c.finished_at = at(end);
            assert_eq!(duration_text(&c).as_deref(), Some(text));
        }
    }

    #[tokio::test]
    async fn the_view_shows_the_total_checks_and_an_armed_row() {
        let (router, app, _dir) = setup(fake()).await;
        let key = TaskKey::new("PROJ-1");
        pr_loop::check_task(&app, &key, true).await;
        let row = app.store.prs_of(&key).await.unwrap().remove(0);
        // The total GitHub reported is stored with the snapshot and the view shows it.
        let mut snapshot = row.snapshot.clone().unwrap();
        snapshot.checks_total = Some(137);
        let shown = snapshot.checks.len();
        let (_, v) = call(&router, "GET", "/api/v1/tasks/PROJ-1/prs", None).await;
        assert!(v["prs"][0]["merge_when_green"].is_null());
        assert_eq!(v["prs"][0]["snapshot"]["checks_total"], shown);
        let view = serde_json::to_value(SnapshotView::from(&snapshot)).unwrap();
        assert_eq!(view["checks_total"], 137);
        assert_eq!(view["checks_shown"], shown);
        // A stored snapshot without the field still reads.
        let mut old = serde_json::to_value(&snapshot).unwrap();
        old.as_object_mut().unwrap().remove("checks_total");
        let old: Snapshot = serde_json::from_value(old).unwrap();
        assert_eq!(old.checks_total, None);

        let arm = MergeWhenGreen {
            method: MergeMethod::Squash,
            armed_at: "2026-12-03T10:00:00Z".into(),
            state: ArmState::Waiting,
            dropped: None,
            merging_at: None,
            head: String::new(),
            armed_by: String::new(),
        };
        assert!(
            app.store
                .set_merge_when_green(row.id, Some(&arm))
                .await
                .unwrap()
        );
        let (_, v) = call(&router, "GET", "/api/v1/tasks/PROJ-1/prs", None).await;
        assert_eq!(v["prs"][0]["merge_when_green"]["state"], "waiting");
        assert_eq!(v["prs"][0]["merge_when_green"]["method"], "squash");
    }
}
