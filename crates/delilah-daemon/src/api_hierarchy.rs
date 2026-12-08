//! HTTP handlers for parent tasks and subtasks.

use std::collections::HashSet;

use axum::Json;
use axum::extract::{Path, State};
use delilah_core::TaskKey;
use delilah_core::hierarchy::TaskKind;
use serde::Serialize;

use crate::api::ApiError;
use crate::branching::is_free;
use crate::integration::{self, SubtaskPr};
use crate::pr_types::PrState;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct SubtaskPrSummary {
    pub url: String,
    /// `open`, `merged` or `closed`; `open` also while the PR was not read yet.
    pub state: &'static str,
}

#[derive(Debug, Serialize)]
pub struct SubtaskSummary {
    pub key: String,
    pub title: String,
    pub status: delilah_core::TaskStatus,
    pub archived: bool,
    pub dropped: bool,
    pub pr: Option<SubtaskPrSummary>,
}

impl From<SubtaskPr> for SubtaskPrSummary {
    fn from(p: SubtaskPr) -> Self {
        let state = match p.state {
            Some(PrState::Merged) => "merged",
            Some(PrState::Closed) => "closed",
            _ => "open",
        };
        Self { url: p.url, state }
    }
}

/// The task `key`, which must be a parent task (404 otherwise).
async fn parent_task(app: &AppState, key: &str) -> Result<delilah_core::Task, ApiError> {
    let key = TaskKey::new(key);
    match app.store.get_task(&key).await? {
        Some(t) if t.kind == TaskKind::ParentTask => Ok(t),
        Some(_) => Err(ApiError::not_found(format!("{key} is not a parent task"))),
        None => Err(ApiError::not_found(format!("no task {key}"))),
    }
}

/// `GET /api/v1/tasks/{key}/subtasks`.
pub async fn subtasks(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<Json<Vec<SubtaskSummary>>, ApiError> {
    let parent = parent_task(&app, &key).await?;
    let facts = integration::subtask_facts(&app.store, &parent.key)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    Ok(Json(
        facts
            .into_iter()
            .map(|f| SubtaskSummary {
                key: f.task.key.to_string(),
                title: f.task.title,
                status: f.task.status,
                archived: f.facts.archived,
                dropped: f.facts.archived && !f.facts.merged,
                pr: f.pr.map(Into::into),
            })
            .collect(),
    ))
}

/// `POST /api/v1/tasks/{key}/push-branch`: pushes the parent task's branch again.
pub async fn push_branch(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let parent = parent_task(&app, &key).await?;
    let (_, ws) = app
        .store
        .workspace(&parent.key)
        .await?
        .ok_or_else(|| ApiError::conflict(format!("{} has no workspace yet", parent.key)))?;
    let opts = delilah_git::GitOptions {
        allow_file_protocol: app.config.allow_file_protocol,
    };
    let pushing = ws.clone();
    tokio::task::spawn_blocking(move || integration::push_workspace_branch(&pushing, &opts))
        .await
        .map_err(|e| ApiError::internal(format!("git task failed: {e}")))?
        .map_err(|e| ApiError::conflict(e.to_string()))?;
    Ok(Json(serde_json::json!({ "branch": ws.branch })))
}

/// A known task, 404 otherwise.
async fn known(app: &AppState, key: &str) -> Result<delilah_core::Task, ApiError> {
    let key = TaskKey::new(key);
    app.store
        .get_task(&key)
        .await?
        .ok_or_else(|| ApiError::not_found(format!("no task {key}")))
}

/// [`known`] inside a transaction.
async fn known_tx(
    tx: &mut sqlx::SqliteConnection,
    key: &str,
) -> Result<delilah_core::Task, ApiError> {
    let key = TaskKey::new(key);
    crate::store::task_tx(tx, &key)
        .await?
        .ok_or_else(|| ApiError::not_found(format!("no task {key}")))
}

/// Whether the task left the backlog or has a workspace.
async fn started_tx(
    tx: &mut sqlx::SqliteConnection,
    task: &delilah_core::Task,
) -> Result<bool, ApiError> {
    Ok(task.status != delilah_core::TaskStatus::Queued
        || crate::store::has_workspace_tx(tx, &task.key).await?)
}

/// `POST /api/v1/tasks/{key}/make-parent-task`: turns a normal task into a parent task.
/// A running task keeps its workspace; its agent settings are turned off and no agent starts.
pub async fn make_parent_task(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<Json<delilah_core::Task>, ApiError> {
    let task = known(&app, &key).await?;
    let has_open_pr = app
        .store
        .prs_of(&task.key)
        .await?
        .iter()
        .any(|p| p.snapshot.as_ref().is_none_or(|s| s.state == PrState::Open));
    let has_session = !app
        .store
        .open_sessions(Some(task.key.as_str()))
        .await?
        .is_empty();
    delilah_core::hierarchy::check_make_parent_task(&task, has_open_pr, has_session)
        .map_err(|r| ApiError::refused(app.lang(), r, serde_json::Value::Null))?;
    if task.kind == TaskKind::ParentTask {
        return Ok(Json(task));
    }
    crate::store::become_parent_task(&app.store.pool, &task.key).await?;
    let updated = known(&app, &key).await?;
    app.emit(crate::events::Topic::Tasks);
    Ok(Json(updated))
}

#[derive(Debug, serde::Deserialize)]
pub struct AttachBody {
    pub parent_task: String,
}

/// `POST /api/v1/tasks/{key}/attach`: makes a never-started normal task a subtask.
pub async fn attach(
    State(app): State<AppState>,
    Path(key): Path<String>,
    Json(body): Json<AttachBody>,
) -> Result<Json<delilah_core::Task>, ApiError> {
    use delilah_core::hierarchy::Refusal;
    let parent_key = TaskKey::new(&body.parent_task);
    let refused = |r: Refusal| {
        let detail = serde_json::json!({ "key": parent_key.as_str() });
        ApiError::refused(app.lang(), r, detail)
    };
    // Checked under the write lock: a start that got there first is seen.
    let mut tx = app.store.begin_immediate().await?;
    let task = known_tx(&mut tx, &key).await?;
    let Some(parent) = crate::store::task_tx(&mut *tx, &parent_key).await? else {
        return Err(refused(Refusal::NotAParentTask));
    };
    let archived = parent.status.is_terminal()
        && !crate::store::has_workspace_tx(&mut *tx, &parent.key).await?;
    let started = started_tx(&mut tx, &task).await?;
    delilah_core::hierarchy::check_attach(&task, &parent, archived, started).map_err(refused)?;
    // A subtask takes its parent task's project; attaching it also forgets that the
    // import was told to skip it.
    sqlx::query("UPDATE tasks SET project = ? WHERE key = ?")
        .bind(parent.project.as_deref())
        .bind(task.key.as_str())
        .execute(&mut *tx)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    crate::store::set_kind_tx(&mut *tx, &task.key, TaskKind::Subtask, Some(&parent.key)).await?;
    let unskip = HashSet::from([task.key.to_string()]);
    crate::store::remove_jira_skips(&mut tx, &parent.key, &unskip).await?;
    tx.commit()
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    let updated = known(&app, &key).await?;
    app.emit(crate::events::Topic::Tasks);
    Ok(Json(updated))
}

/// `POST /api/v1/tasks/{key}/detach`: makes a never-started subtask a normal task of the
/// same project. A Jira sub-ticket of a Jira parent task is remembered as skipped, so the
/// next import does not attach it again.
pub async fn detach(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<Json<delilah_core::Task>, ApiError> {
    let mut tx = app.store.begin_immediate().await?;
    let task = known_tx(&mut tx, &key).await?;
    let started = started_tx(&mut tx, &task).await?;
    delilah_core::hierarchy::check_detach(&task, started).map_err(|r| {
        let detail = serde_json::json!({ "key": task.parent_task.as_ref().map(TaskKey::as_str) });
        ApiError::refused(app.lang(), r, detail)
    })?;
    crate::store::set_kind_tx(&mut *tx, &task.key, TaskKind::Normal, None).await?;
    if let Some(parent) = &task.parent_task
        && !is_free(parent)
        && !is_free(&task.key)
    {
        let skip = HashSet::from([task.key.to_string()]);
        crate::store::add_jira_skips(&mut tx, parent, &skip).await?;
    }
    tx.commit()
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    let updated = known(&app, &key).await?;
    app.emit(crate::events::Topic::Tasks);
    // It may have been the last subtask still to merge.
    if let Some(parent) = &task.parent_task {
        integration::parent_ready(&app, parent).await;
    }
    Ok(Json(updated))
}

#[cfg(test)]
mod tests {
    use axum::Router;
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use delilah_core::hierarchy::TaskKind;
    use delilah_core::{Task, TaskKey};

    use crate::api::router;
    use crate::events::Topic;
    use crate::pr_types::PrState;
    use crate::state::AppState;
    use crate::store::Store;

    async fn call(
        app: &Router,
        method: &str,
        uri: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut req = Request::builder().method(method).uri(uri);
        let body = match body {
            Some(json) => {
                req = req.header("content-type", "application/json");
                Body::from(json.to_string())
            }
            None => Body::empty(),
        };
        let res = app.clone().oneshot(req.body(body).unwrap()).await.unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let value = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap()
        };
        (status, value)
    }

    async fn app() -> (Router, AppState) {
        let config = crate::config::Config {
            home: std::env::temp_dir().join(format!("delilah-api-{}", uuid::Uuid::new_v4())),
            addr: crate::config::DEFAULT_ADDR.parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        for name in ["web", "api"] {
            state
                .store
                .create_project(&delilah_core::Project {
                    name: name.into(),
                    path: format!("/w/{name}").into(),
                    kind: delilah_core::ProjectKind::Repo,
                    workflow: "prompt".into(),
                    settings: crate::autopilot::feature_settings(),
                    preview_command: None,
                })
                .await
                .unwrap();
        }
        (router(state.clone()), state)
    }

    async fn create(app: &Router, body: Value) -> (StatusCode, Value) {
        call(app, "POST", "/api/v1/tasks", Some(body)).await
    }

    async fn parent(app: &Router) -> Value {
        let (s, p) = create(
            app,
            json!({"free": true, "title": "P", "project": "web", "kind": "parent_task",
                   "saving_mode": true, "autopilot": false, "ci_autofix": true}),
        )
        .await;
        assert_eq!(s, StatusCode::CREATED, "{p}");
        p
    }

    #[tokio::test]
    async fn a_parent_task_has_no_agent_settings() {
        let (app, _) = app().await;
        let p = parent(&app).await;
        assert_eq!(p["kind"], "parent_task");
        assert_eq!(p["workflow"], "none");
        assert_eq!(p["saving_mode"], false);
        assert!(p["autopilot"].is_null());
        assert_eq!(p["ci_autofix"], false);
        assert_ne!(p["in_checkout"], true);
    }

    #[tokio::test]
    async fn a_subtask_lands_in_the_parent_tasks_project_with_free_keys() {
        let (app, _) = app().await;
        let p = parent(&app).await;
        let pk = p["key"].as_str().unwrap();
        let (s, a) = create(&app, json!({"free": true, "title": "a", "parent_task": pk})).await;
        assert_eq!(s, StatusCode::CREATED, "{a}");
        assert_eq!(a["kind"], "subtask");
        assert_eq!(a["parent_task"], pk);
        assert_eq!(a["project"], "web");
        let (s, b) = create(
            &app,
            json!({"free": true, "title": "b", "parent_task": pk, "project": "web"}),
        )
        .await;
        assert_eq!(s, StatusCode::CREATED, "{b}");
        assert_ne!(a["key"], b["key"]);
        assert_ne!(a["key"], p["key"]);
    }

    #[tokio::test]
    async fn creating_a_subtask_is_refused_with_the_contract_reason() {
        let (app, state) = app().await;
        let p = parent(&app).await;
        let pk = p["key"].as_str().unwrap().to_string();
        let (_, normal) = create(&app, json!({"free": true, "title": "n", "project": "web"})).await;
        let (_, sub) = create(&app, json!({"free": true, "title": "s", "parent_task": pk})).await;

        let (s, body) = create(
            &app,
            json!({"free": true, "title": "x", "parent_task": normal["key"]}),
        )
        .await;
        assert_eq!(
            (s, body["error"].as_str()),
            (StatusCode::CONFLICT, Some("not-a-parent-task")),
            "{body}"
        );
        assert!(body["message"].is_string());
        let (s, body) = create(
            &app,
            json!({"free": true, "title": "x", "parent_task": sub["key"]}),
        )
        .await;
        assert_eq!(
            (s, body["error"].as_str()),
            (StatusCode::CONFLICT, Some("not-a-parent-task"))
        );
        let (s, body) = create(
            &app,
            json!({"free": true, "title": "x", "parent_task": "NOPE-1"}),
        )
        .await;
        assert_eq!(
            (s, body["error"].as_str()),
            (StatusCode::CONFLICT, Some("not-a-parent-task"))
        );
        let (s, body) = create(
            &app,
            json!({"free": true, "title": "x", "kind": "parent_task", "parent_task": pk}),
        )
        .await;
        assert_eq!(
            (s, body["error"].as_str()),
            (StatusCode::CONFLICT, Some("nesting")),
            "{body}"
        );
        let (s, body) = create(
            &app,
            json!({"free": true, "title": "x", "parent_task": pk, "project": "api"}),
        )
        .await;
        assert_eq!(
            (s, body["error"].as_str()),
            (StatusCode::CONFLICT, Some("project-mismatch")),
            "{body}"
        );

        sqlx::query("UPDATE tasks SET status = '{\"type\":\"done\"}' WHERE key = ?")
            .bind(&pk)
            .execute(&state.store.pool)
            .await
            .unwrap();
        let (s, body) = create(&app, json!({"free": true, "title": "x", "parent_task": pk})).await;
        assert_eq!(
            (s, body["error"].as_str()),
            (StatusCode::CONFLICT, Some("parent-task-archived")),
            "{body}"
        );
    }

    #[tokio::test]
    async fn tasks_carry_kind_parent_and_progress() {
        let (app, _) = app().await;
        let p = parent(&app).await;
        let pk = p["key"].as_str().unwrap();
        create(&app, json!({"free": true, "title": "a", "parent_task": pk})).await;
        create(&app, json!({"free": true, "title": "b", "parent_task": pk})).await;
        let (_, list) = call(&app, "GET", "/api/v1/tasks", None).await;
        let list = list.as_array().unwrap();
        let by_key = |k: &str| list.iter().find(|t| t["key"] == k).unwrap().clone();
        let got = by_key(pk);
        assert_eq!(
            got["subtask_progress"],
            json!({"merged": 0, "counted": 2, "dropped": 0, "ready": false})
        );
        let sub = list.iter().find(|t| t["kind"] == "subtask").unwrap();
        assert_eq!(sub["parent_task"], pk);
        assert!(sub.get("subtask_progress").is_none());
        let (_, one) = call(&app, "GET", &format!("/api/v1/tasks/{pk}"), None).await;
        assert_eq!(one["subtask_progress"]["counted"], 2);
        assert_eq!(one["kind"], "parent_task");
    }

    #[tokio::test]
    async fn subtasks_lists_the_children_and_404s_for_other_kinds() {
        let (app, _) = app().await;
        let p = parent(&app).await;
        let pk = p["key"].as_str().unwrap();
        let (_, a) = create(&app, json!({"free": true, "title": "a", "parent_task": pk})).await;
        let (s, list) = call(&app, "GET", &format!("/api/v1/tasks/{pk}/subtasks"), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(list.as_array().unwrap().len(), 1);
        assert_eq!(list[0]["key"], a["key"]);
        assert_eq!(list[0]["archived"], false);
        assert_eq!(list[0]["dropped"], false);
        assert!(list[0]["pr"].is_null());
        let ak = a["key"].as_str().unwrap();
        let (s, _) = call(&app, "GET", &format!("/api/v1/tasks/{ak}/subtasks"), None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        let (s, _) = call(&app, "GET", "/api/v1/tasks/NOPE-1/subtasks", None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn push_branch_is_for_started_parent_tasks_only() {
        let (app, _) = app().await;
        let p = parent(&app).await;
        let pk = p["key"].as_str().unwrap();
        let (_, a) = create(&app, json!({"free": true, "title": "a", "parent_task": pk})).await;
        let ak = a["key"].as_str().unwrap();
        let (s, _) = call(
            &app,
            "POST",
            &format!("/api/v1/tasks/{ak}/push-branch"),
            None,
        )
        .await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        let (s, _) = call(
            &app,
            "POST",
            &format!("/api/v1/tasks/{pk}/push-branch"),
            None,
        )
        .await;
        assert_eq!(s, StatusCode::CONFLICT);
    }

    async fn status_of(app: &Router, key: &str) -> Value {
        call(app, "GET", &format!("/api/v1/tasks/{key}"), None)
            .await
            .1
    }

    async fn normal(app: &Router, title: &str) -> String {
        let (s, t) = create(app, json!({"free": true, "title": title, "project": "web"})).await;
        assert_eq!(s, StatusCode::CREATED, "{t}");
        t["key"].as_str().unwrap().to_string()
    }

    async fn post(app: &Router, key: &str, verb: &str, body: Option<Value>) -> (StatusCode, Value) {
        call(app, "POST", &format!("/api/v1/tasks/{key}/{verb}"), body).await
    }

    #[tokio::test]
    async fn make_parent_task_converts_a_normal_task_and_refuses_the_rest() {
        let (app, state) = app().await;
        let k = normal(&app, "n").await;
        let (s, t) = post(&app, &k, "make-parent-task", None).await;
        assert_eq!(s, StatusCode::OK, "{t}");
        assert_eq!(t["kind"], "parent_task");
        assert_eq!(t["workflow"], "none");
        assert_eq!(t["saving_mode"], false);
        assert!(t["autopilot"].is_null());
        // Again: already a parent task, nothing changes.
        assert_eq!(
            post(&app, &k, "make-parent-task", None).await.0,
            StatusCode::OK
        );

        let p = parent(&app).await;
        let (_, sub) = create(
            &app,
            json!({"free": true, "title": "s", "parent_task": p["key"]}),
        )
        .await;
        let (s, b) = post(&app, sub["key"].as_str().unwrap(), "make-parent-task", None).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("nesting")),
            "{b}"
        );

        let c = normal(&app, "c").await;
        sqlx::query("UPDATE tasks SET in_checkout = 1 WHERE key = ?")
            .bind(&c)
            .execute(&state.store.pool)
            .await
            .unwrap();
        let (s, b) = post(&app, &c, "make-parent-task", None).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("in-checkout")),
            "{b}"
        );

        let w = normal(&app, "w").await;
        sqlx::query(
            "INSERT INTO sessions (id, task_key, kind, label, is_primary, created_at)
             VALUES ('s1', ?, 'claude', 'Main', 1, 'x')",
        )
        .bind(&w)
        .execute(&state.store.pool)
        .await
        .unwrap();
        let (s, b) = post(&app, &w, "make-parent-task", None).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("has-session")),
            "{b}"
        );

        let o = normal(&app, "o").await;
        state
            .store
            .link_pr(
                &delilah_core::TaskKey::new(&o),
                &crate::store_prs::NewPr {
                    repo: "r".into(),
                    host: "github.com".into(),
                    owner_name: "me/r".into(),
                    number: 1,
                    url: "https://github.com/me/r/pull/1".into(),
                    linked_by: "detected".into(),
                },
            )
            .await
            .unwrap();
        let (s, b) = post(&app, &o, "make-parent-task", None).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("has-open-pr")),
            "{b}"
        );
    }

    #[tokio::test]
    async fn a_running_task_converted_keeps_its_workspace_and_starts_no_agent() {
        let (app, state) = app().await;
        let k = normal(&app, "r").await;
        let key = delilah_core::TaskKey::new(&k);
        state
            .store
            .save_workspace(
                &key,
                "/tmp/parent".as_ref(),
                &delilah_git::Workspace {
                    path: "/tmp/ws".into(),
                    branch: format!("feature/{k}"),
                    kind: delilah_core::ProjectKind::Repo,
                    submodules: vec![],
                },
            )
            .await
            .unwrap();
        sqlx::query("UPDATE tasks SET status = '{\"type\":\"running\"}', autopilot = NULL, saving_mode = 1, ci_autofix = 1 WHERE key = ?")
            .bind(&k)
            .execute(&state.store.pool)
            .await
            .unwrap();
        let (s, t) = post(&app, &k, "make-parent-task", None).await;
        assert_eq!(s, StatusCode::OK, "{t}");
        assert_eq!(t["kind"], "parent_task");
        assert_eq!(t["status"]["type"], "running");
        assert_eq!(t["saving_mode"], false);
        assert_eq!(t["ci_autofix"], false);
        assert!(state.store.workspace(&key).await.unwrap().is_some());
        assert!(
            state
                .store
                .open_sessions(Some(&k))
                .await
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    async fn attach_makes_a_never_started_task_a_subtask_in_the_parents_project() {
        let (app, state) = app().await;
        let p = parent(&app).await;
        let pk = p["key"].as_str().unwrap().to_string();
        let (_, n) = create(&app, json!({"free": true, "title": "n"})).await;
        assert!(n["project"].is_null(), "{n}");
        let nk = n["key"].as_str().unwrap();
        let (s, t) = post(&app, nk, "attach", Some(json!({"parent_task": pk}))).await;
        assert_eq!(s, StatusCode::OK, "{t}");
        assert_eq!(t["kind"], "subtask");
        assert_eq!(t["parent_task"], pk.as_str());
        assert_eq!(t["project"], "web");
        assert_eq!(status_of(&app, nk).await["project"], "web");

        let o = create(&app, json!({"free": true, "title": "o", "project": "api"}))
            .await
            .1;
        let (s, b) = post(
            &app,
            o["key"].as_str().unwrap(),
            "attach",
            Some(json!({"parent_task": pk})),
        )
        .await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("project-mismatch")),
            "{b}"
        );

        // Already a subtask: nesting.
        let (s, b) = post(&app, nk, "attach", Some(json!({"parent_task": pk}))).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("nesting")),
            "{b}"
        );

        let m = normal(&app, "m").await;
        let (s, b) = post(&app, &m, "attach", Some(json!({"parent_task": m}))).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("not-a-parent-task")),
            "{b}"
        );
        let (s, b) = post(&app, &m, "attach", Some(json!({"parent_task": "NOPE-1"}))).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("not-a-parent-task")),
            "{b}"
        );

        sqlx::query("UPDATE tasks SET status = '{\"type\":\"running\"}' WHERE key = ?")
            .bind(&m)
            .execute(&state.store.pool)
            .await
            .unwrap();
        let (s, b) = post(&app, &m, "attach", Some(json!({"parent_task": pk}))).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("already-started")),
            "{b}"
        );

        let q = normal(&app, "q").await;
        sqlx::query("UPDATE tasks SET status = '{\"type\":\"done\"}' WHERE key = ?")
            .bind(&pk)
            .execute(&state.store.pool)
            .await
            .unwrap();
        let (s, b) = post(&app, &q, "attach", Some(json!({"parent_task": pk}))).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("parent-task-archived")),
            "{b}"
        );
    }

    /// A task stored with a given (Jira or free) key, in project `web`.
    async fn stored(state: &AppState, key: &str, kind: TaskKind, parent: Option<&str>) {
        let mut t = Task::new(TaskKey::new(key), "t", "project");
        t.kind = kind;
        t.parent_task = parent.map(TaskKey::new);
        t.project = Some("web".into());
        state.store.create_task(&t).await.unwrap();
    }

    async fn skips(state: &AppState, parent: &str) -> Vec<String> {
        state
            .store
            .jira_skips_of(&TaskKey::new(parent))
            .await
            .unwrap()
    }

    fn topics(rx: &mut tokio::sync::broadcast::Receiver<Topic>) -> Vec<Topic> {
        std::iter::from_fn(|| rx.try_recv().ok()).collect()
    }

    #[tokio::test]
    async fn detach_makes_a_never_started_subtask_a_normal_task_and_attach_clears_the_skip() {
        let (app, state) = app().await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        stored(&state, "PROJ-2", TaskKind::Subtask, Some("PROJ-1")).await;
        let mut rx = state.events.subscribe();

        let (s, t) = post(&app, "PROJ-2", "detach", None).await;
        assert_eq!(s, StatusCode::OK, "{t}");
        // A normal task is serialised without `kind`.
        assert!(t["kind"].is_null(), "{t}");
        assert!(t["parent_task"].is_null(), "{t}");
        assert_eq!(t["project"], "web");
        assert_eq!(t["status"]["type"], "queued");
        assert_eq!(skips(&state, "PROJ-1").await, ["PROJ-2"]);
        assert!(topics(&mut rx).contains(&Topic::Tasks));

        let body = Some(json!({"parent_task": "PROJ-1"}));
        let (s, t) = post(&app, "PROJ-2", "attach", body).await;
        assert_eq!(s, StatusCode::OK, "{t}");
        assert_eq!(t["parent_task"], "PROJ-1");
        assert!(skips(&state, "PROJ-1").await.is_empty());
    }

    #[tokio::test]
    async fn detach_records_no_skip_without_a_jira_ticket_on_both_sides() {
        let (app, state) = app().await;
        stored(&state, "LIBRE-1", TaskKind::ParentTask, None).await;
        stored(&state, "PROJ-2", TaskKind::Subtask, Some("LIBRE-1")).await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        stored(&state, "LIBRE-2", TaskKind::Subtask, Some("PROJ-1")).await;
        for k in ["PROJ-2", "LIBRE-2"] {
            let (s, t) = post(&app, k, "detach", None).await;
            assert_eq!(s, StatusCode::OK, "{t}");
        }
        assert!(skips(&state, "LIBRE-1").await.is_empty());
        assert!(skips(&state, "PROJ-1").await.is_empty());
    }

    #[tokio::test]
    async fn detach_is_refused_with_the_contract_reason() {
        let (app, state) = app().await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        stored(&state, "PROJ-2", TaskKind::Subtask, Some("PROJ-1")).await;
        stored(&state, "PROJ-3", TaskKind::Normal, None).await;

        for k in ["PROJ-1", "PROJ-3"] {
            let (s, b) = post(&app, k, "detach", None).await;
            assert_eq!(
                (s, b["error"].as_str()),
                (StatusCode::CONFLICT, Some("not-a-subtask")),
                "{b}"
            );
        }
        assert_eq!(
            post(&app, "NOPE-1", "detach", None).await.0,
            StatusCode::NOT_FOUND
        );

        sqlx::query("UPDATE tasks SET status = '{\"type\":\"running\"}' WHERE key = 'PROJ-2'")
            .execute(&state.store.pool)
            .await
            .unwrap();
        let (s, b) = post(&app, "PROJ-2", "detach", None).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("already-started")),
            "{b}"
        );
        assert_eq!(status_of(&app, "PROJ-2").await["parent_task"], "PROJ-1");
        assert!(skips(&state, "PROJ-1").await.is_empty());
    }

    #[tokio::test]
    async fn detach_writes_nothing_when_the_skip_cannot_be_recorded() {
        let (app, state) = app().await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        stored(&state, "PROJ-2", TaskKind::Subtask, Some("PROJ-1")).await;
        sqlx::query(
            "CREATE TRIGGER boom BEFORE INSERT ON jira_subtask_skips \
             BEGIN SELECT RAISE(ABORT, 'boom'); END",
        )
        .execute(&state.store.pool)
        .await
        .unwrap();
        let (s, _) = post(&app, "PROJ-2", "detach", None).await;
        assert!(s.is_server_error(), "{s}");
        let t = status_of(&app, "PROJ-2").await;
        assert_eq!(t["kind"], "subtask");
        assert_eq!(t["parent_task"], "PROJ-1");
    }

    #[tokio::test]
    async fn attach_writes_nothing_when_the_skip_cannot_be_cleared() {
        let (app, state) = app().await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        let (_, n) = create(&app, json!({"free": true, "title": "n"})).await;
        let nk = n["key"].as_str().unwrap();
        sqlx::query(
            "INSERT INTO jira_subtask_skips (parent_task, jira_key, created_at) \
             VALUES ('PROJ-1', ?, '')",
        )
        .bind(nk)
        .execute(&state.store.pool)
        .await
        .unwrap();
        sqlx::query(
            "CREATE TRIGGER boom BEFORE DELETE ON jira_subtask_skips \
             BEGIN SELECT RAISE(ABORT, 'boom'); END",
        )
        .execute(&state.store.pool)
        .await
        .unwrap();
        let body = Some(json!({"parent_task": "PROJ-1"}));
        let (s, _) = post(&app, nk, "attach", body).await;
        assert!(s.is_server_error(), "{s}");
        let t = status_of(&app, nk).await;
        assert!(t["parent_task"].is_null(), "{t}");
        assert!(t["project"].is_null(), "{t}");
    }

    /// An app on a database file: several connections, so a request can read while the
    /// test holds the write lock.
    async fn file_app() -> (Router, AppState) {
        let (_, state) = app().await;
        std::fs::create_dir_all(&state.config.home).unwrap();
        let store = Store::open(&state.config.home.join("db.sqlite"))
            .await
            .unwrap();
        let state = AppState::new(store, state.config.as_ref().clone());
        (router(state.clone()), state)
    }

    /// Sends `verb` for `key` while a start holds the write lock, so the request's
    /// transaction runs only after the task stopped being queued.
    async fn post_during_a_start(
        app: &Router,
        state: &AppState,
        key: &'static str,
        verb: &'static str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut tx = state.store.begin_immediate().await.unwrap();
        sqlx::query("UPDATE tasks SET status = '{\"type\":\"running\"}' WHERE key = ?")
            .bind(key)
            .execute(&mut *tx)
            .await
            .unwrap();
        let app = app.clone();
        let request = tokio::spawn(async move { post(&app, key, verb, body).await });
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        tx.commit().await.unwrap();
        request.await.unwrap()
    }

    #[tokio::test]
    async fn detach_and_attach_check_the_task_inside_their_transaction() {
        let (app, state) = file_app().await;
        state
            .store
            .create_project(&delilah_core::Project {
                name: "web".into(),
                path: "/w/web".into(),
                kind: delilah_core::ProjectKind::Repo,
                workflow: "prompt".into(),
                settings: crate::autopilot::feature_settings(),
                preview_command: None,
            })
            .await
            .unwrap();
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        stored(&state, "PROJ-2", TaskKind::Subtask, Some("PROJ-1")).await;
        stored(&state, "PROJ-3", TaskKind::Normal, None).await;

        let (s, b) = post_during_a_start(&app, &state, "PROJ-2", "detach", None).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("already-started")),
            "{b}"
        );
        assert_eq!(status_of(&app, "PROJ-2").await["parent_task"], "PROJ-1");
        assert!(skips(&state, "PROJ-1").await.is_empty());

        let body = Some(json!({"parent_task": "PROJ-1"}));
        let (s, b) = post_during_a_start(&app, &state, "PROJ-3", "attach", body).await;
        assert_eq!(
            (s, b["error"].as_str()),
            (StatusCode::CONFLICT, Some("already-started")),
            "{b}"
        );
        assert!(status_of(&app, "PROJ-3").await["parent_task"].is_null());
    }

    /// Links a PR of `key` in the given state.
    async fn pr(state: &AppState, key: &str, n: i64, pr_state: PrState, draft: bool) {
        let row = state
            .store
            .link_pr(
                &TaskKey::new(key),
                &crate::store_prs::NewPr {
                    repo: ".".into(),
                    host: "github.com".into(),
                    owner_name: "me/repo".into(),
                    number: n,
                    url: format!("https://github.com/me/repo/pull/{n}"),
                    linked_by: "detected".into(),
                },
            )
            .await
            .unwrap();
        let mut snap = crate::prs::tests::snapshot(pr_state, vec![]);
        snap.draft = draft;
        state
            .store
            .save_check(
                row.id,
                &snap,
                &Default::default(),
                chrono::Utc::now(),
                &[],
                &[],
            )
            .await
            .unwrap();
    }

    async fn ready_notices(state: &AppState) -> usize {
        state
            .store
            .open_notices()
            .await
            .unwrap()
            .iter()
            .filter(|n| n.kind == crate::inbox::KIND_PARENT_TASK_READY && n.task_key == "PROJ-1")
            .count()
    }

    #[tokio::test]
    async fn detaching_the_last_unmerged_subtask_makes_the_parent_ready_once() {
        let (app, state) = app().await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        for k in ["PROJ-2", "PROJ-3", "PROJ-4"] {
            stored(&state, k, TaskKind::Subtask, Some("PROJ-1")).await;
        }
        pr(&state, "PROJ-1", 1, PrState::Open, true).await;
        pr(&state, "PROJ-2", 2, PrState::Merged, false).await;
        let mut rx = state.events.subscribe();

        assert_eq!(post(&app, "PROJ-3", "detach", None).await.0, StatusCode::OK);
        assert_eq!(ready_notices(&state).await, 0, "PROJ-4 is still unmerged");
        assert!(!topics(&mut rx).contains(&Topic::Inbox));

        assert_eq!(post(&app, "PROJ-4", "detach", None).await.0, StatusCode::OK);
        assert_eq!(ready_notices(&state).await, 1);
        assert!(topics(&mut rx).contains(&Topic::Inbox));

        // Attached and detached again: the same notice, not a second one.
        let body = Some(json!({"parent_task": "PROJ-1"}));
        assert_eq!(post(&app, "PROJ-4", "attach", body).await.0, StatusCode::OK);
        topics(&mut rx);
        assert_eq!(post(&app, "PROJ-4", "detach", None).await.0, StatusCode::OK);
        assert_eq!(ready_notices(&state).await, 1);
        assert!(!topics(&mut rx).contains(&Topic::Inbox));
    }

    #[tokio::test]
    async fn detaching_the_only_subtask_does_not_make_the_parent_ready() {
        let (app, state) = app().await;
        stored(&state, "PROJ-1", TaskKind::ParentTask, None).await;
        stored(&state, "PROJ-2", TaskKind::Subtask, Some("PROJ-1")).await;
        pr(&state, "PROJ-1", 1, PrState::Open, true).await;
        assert_eq!(post(&app, "PROJ-2", "detach", None).await.0, StatusCode::OK);
        assert_eq!(ready_notices(&state).await, 0);
    }
}
