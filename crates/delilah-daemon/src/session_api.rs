//! `/api/v1/sessions` and `/api/v1/tasks/{key}/sessions`: extra Claude sessions and
//! shells in a task's workspace, next to its primary session.

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use delilah_agents::runtime::RuntimeKind;
use delilah_core::TaskKey;
use serde::{Deserialize, Serialize};

use crate::api::ApiError;
use crate::events::Topic;
use crate::run::launch_session;
use crate::sessions::LiveState;
use crate::state::AppState;
use crate::store::StoreError;
use crate::store_sessions::{EntryKind, SessionKind, SessionRecord, project_of, project_owner};

use crate::conversation::MAX_MESSAGE_CHARS as MAX_PROMPT_CHARS;

#[derive(Debug, Serialize)]
pub struct SessionView {
    #[serde(flatten)]
    pub record: SessionRecord,
    /// The agent that runs it; `claude` when none was recorded.
    pub agent: delilah_core::AgentKind,
    /// Whether its process is running in this daemon now.
    pub live: bool,
    /// Live sessions only.
    pub state: Option<LiveState>,
    /// `"stream"` for a chat-mode agent, else `"pty"`: what is running, or what a
    /// launch would use (the task's flag; project sessions are always terminals).
    pub runtime: RuntimeKind,
    /// What the next launch uses: the session's own runtime, else the task's `chat_mode`.
    /// It differs from `runtime` only between a switch and the relaunch.
    pub effective_runtime: RuntimeKind,
    /// The stored per-session choice; `None` follows the task.
    pub runtime_override: Option<RuntimeKind>,
    pub last_activity_at: Option<chrono::DateTime<chrono::Utc>>,
    pub last_message: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct OpenSession {
    pub kind: SessionKind,
    pub label: Option<String>,
    /// Claude only: a first message, e.g. "Revisa los cambios de esta rama".
    pub prompt: Option<String>,
    /// Claude in plan mode. Defaults to true in a project (its checkout is yours),
    /// false in a task.
    pub read_only: Option<bool>,
    /// An idea conversation (Claude, in a project only): shown as a chat that ends
    /// in a task. Its label is "Idea" and it is never read-only.
    pub conversation: Option<bool>,
}

/// Every open session, of every task.
pub async fn list_all(State(app): State<AppState>) -> Result<Json<Vec<SessionView>>, ApiError> {
    let records = app.store.open_sessions(None).await?;
    Ok(Json(views(&app, records).await))
}

/// What each live Claude session's agents are doing, for those doing something, and the
/// tokens of each live session whose transcript was read (`tokens`, independent of it).
pub async fn activity(State(app): State<AppState>) -> Json<serde_json::Value> {
    let sessions: std::collections::BTreeMap<_, _> = app.sessions.busy().into_iter().collect();
    let live: std::collections::HashSet<String> =
        app.sessions.all().into_iter().map(|l| l.id).collect();
    let tokens: std::collections::BTreeMap<_, _> = app
        .transcript_progress
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .iter()
        .filter(|(id, _)| live.contains(*id))
        .filter_map(|(id, p)| p.tokens().map(|t| (id.clone(), t)))
        .collect();
    Json(serde_json::json!({ "sessions": sessions, "tokens": tokens }))
}

#[derive(Deserialize)]
pub struct HistoryQuery {
    owner: Option<String>,
    /// A string so a non-number answers 400 with our error body.
    after: Option<String>,
}

/// The recent activity events of an owner's sessions, live or ended (see `activity_log.rs`).
pub async fn activity_history(
    State(app): State<AppState>,
    Query(q): Query<HistoryQuery>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let owner = q
        .owner
        .filter(|o| !o.is_empty())
        .ok_or_else(|| ApiError::bad_request("owner is required".to_string()))?;
    let after = match q.after.as_deref() {
        None | Some("") => None,
        Some(a) => Some(
            a.parse::<u64>()
                .map_err(|_| ApiError::bad_request(format!("after must be a number: {a}")))?,
        ),
    };
    let live_ids: std::collections::HashSet<String> =
        app.sessions.all().into_iter().map(|l| l.id).collect();
    let log = app.activity_log.lock().unwrap_or_else(|e| e.into_inner());
    Ok(Json(serde_json::json!({
        "started_at": log.started_at,
        "sessions": log.for_owner(&owner, after, &live_ids),
    })))
}

pub async fn list_for_task(
    State(app): State<AppState>,
    Path(key): Path<String>,
) -> Result<Json<Vec<SessionView>>, ApiError> {
    let records = app.store.open_sessions(Some(&key)).await?;
    Ok(Json(views(&app, records).await))
}

/// Opens another session in the task's workspace.
pub async fn open(
    State(app): State<AppState>,
    Path(key): Path<String>,
    Json(req): Json<OpenSession>,
) -> Result<(StatusCode, Json<SessionView>), ApiError> {
    let task_key = TaskKey::new(&key);
    app.store
        .get_task(&task_key)
        .await?
        .ok_or(StoreError::NotFound(task_key.clone()))?;
    open_for(&app, key, req).await
}

/// Opens a session in a project's own checkout, to ask about the code without a task:
/// Claude starts read-only unless asked otherwise.
pub async fn open_in_project(
    State(app): State<AppState>,
    Path(name): Path<String>,
    Json(req): Json<OpenSession>,
) -> Result<(StatusCode, Json<SessionView>), ApiError> {
    app.store.project(&name).await?;
    open_for(&app, project_owner(&name), req).await
}

async fn open_for(
    app: &AppState,
    key: String,
    req: OpenSession,
) -> Result<(StatusCode, Json<SessionView>), ApiError> {
    if req.kind == SessionKind::Setup {
        return Err(ApiError::bad_request(
            "a setup session is started by the task, not opened",
        ));
    }
    let conversation = req.conversation.unwrap_or(false);
    if conversation && req.kind != SessionKind::Claude {
        return Err(ApiError::bad_request("a conversation is a Claude session"));
    }
    if conversation && project_of(&key).is_none() {
        return Err(ApiError::bad_request(
            "a conversation can only be opened in a project",
        ));
    }
    // As in `conversation::send`: what reaches the terminal is what is recorded.
    let prompt = req
        .prompt
        .as_deref()
        .map(|p| crate::actions::sanitize_prompt(p.trim()))
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    if prompt
        .as_deref()
        .is_some_and(|p| p.chars().count() > MAX_PROMPT_CHARS)
    {
        return Err(ApiError::bad_request(format!(
            "the prompt is longer than {MAX_PROMPT_CHARS} characters"
        )));
    }
    let ws = crate::owners::workspace(app, &key)
        .await
        .map_err(|_| ApiError::conflict(format!("{key} has no workspace (archived?)")))?;
    let read_only = !conversation
        && req.kind == SessionKind::Claude
        && req.read_only.unwrap_or(project_of(&key).is_some());

    let existing = app.store.open_sessions(Some(&key)).await?;
    // A conversation is always "Idea".
    let label = req
        .label
        .filter(|_| !conversation)
        .filter(|l| !l.trim().is_empty())
        .or_else(|| conversation.then(|| "Idea".to_string()))
        .unwrap_or_else(|| {
            let same = existing.iter().filter(|s| s.kind == req.kind).count() + 1;
            match req.kind {
                SessionKind::Claude => format!("Claude {same}"),
                SessionKind::Setup => "Setup".into(),
                SessionKind::Shell => {
                    if same == 1 {
                        "Terminal".into()
                    } else {
                        format!("Terminal {same}")
                    }
                }
            }
        });
    let record = SessionRecord {
        id: uuid::Uuid::new_v4().to_string(),
        task: key.clone(),
        kind: req.kind,
        label,
        primary: false,
        closed: false,
        read_only,
        conversation,
        step: None,
        agent: None,
    };
    app.store.create_session(&record).await?;
    let prompt = prompt.as_deref();
    if let (true, Some(text)) = (conversation, prompt) {
        // The prompt goes to Claude on launch: the first line of the chat.
        app.store
            .add_entry(
                &record.id,
                EntryKind::User,
                &serde_json::json!({ "text": text, "state": "sent", "from": "view" }),
            )
            .await?;
    }
    app.emit(Topic::Sessions);
    if let Err(e) = launch_session(app, &record, &ws.path, prompt, false).await {
        // A chat-mode agent can fail to come up: no dead tab is left behind.
        if let Err(err) = app.store.forget_session(&record.id).await {
            tracing::warn!(session = %record.id, "cannot forget the failed session: {err}");
        }
        app.emit(Topic::Sessions);
        return Err(e);
    }
    Ok((StatusCode::CREATED, Json(view(app, record).await)))
}

/// Lets a read-only Claude edit: it starts again in normal mode on the same
/// conversation (`--resume`), so nothing said so far is lost.
pub async fn allow_edits(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<SessionView>, ApiError> {
    let mut record = app
        .store
        .session(&id)
        .await?
        .filter(|r| !r.closed && r.kind == SessionKind::Claude)
        .ok_or_else(|| ApiError::not_found(format!("no open Claude session {id}")))?;
    if record.conversation {
        return Err(ApiError::conflict(
            "a conversation is read-only through dontAsk: there is nothing to allow",
        ));
    }
    app.store.set_read_only(&id, false).await?;
    record.read_only = false;
    if let Some(live) = app.sessions.get(&id) {
        crate::permissions::release_session(&app, &id).await;
        let _ = live.runtime.kill();
        live.runtime.wait().await;
    }
    let ws = crate::owners::workspace(&app, &record.task).await?;
    launch_session(&app, &record, &ws.path, None, true).await?;
    app.emit(Topic::Sessions);
    Ok(Json(view(&app, record).await))
}

/// Stops an extra session and removes it from the task. The primary one stays: it
/// ends with the task (`done`).
pub async fn close(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let record = app
        .store
        .session(&id)
        .await?
        .ok_or_else(|| ApiError::not_found(format!("session {id} does not exist")))?;
    if record.primary {
        return Err(ApiError::conflict(
            "the primary session ends with the task: mark the task done",
        ));
    }
    if let Some(live) = app.sessions.get(&id) {
        crate::permissions::release_session(&app, &id).await;
        let _ = live.runtime.kill();
    }
    app.store.close_session(&id).await?;
    app.emit(Topic::Sessions);
    app.emit(Topic::Inbox);
    Ok(StatusCode::NO_CONTENT)
}

/// Starts a session that is no longer running again: Claude picks its conversation
/// back up with `--resume`; a shell starts fresh.
pub async fn reopen(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<SessionView>, ApiError> {
    let record = app
        .store
        .session(&id)
        .await?
        .filter(|r| !r.closed)
        .ok_or_else(|| ApiError::not_found(format!("session {id} does not exist or was closed")))?;
    if app
        .sessions
        .get(&id)
        .is_some_and(|l| !l.runtime.has_exited())
    {
        return Err(ApiError::conflict("the session is already running"));
    }
    relaunch(&app, &record, None).await?;
    Ok(Json(view(&app, record).await))
}

/// Starts an ended session again in its workspace (Claude with `--resume`), with
/// `prompt` as its first message if any.
pub(crate) async fn relaunch(
    app: &AppState,
    record: &SessionRecord,
    prompt: Option<&str>,
) -> Result<(), ApiError> {
    let ws = crate::owners::workspace(app, &record.task)
        .await
        .map_err(|_| ApiError::conflict(format!("{} has no workspace (archived?)", record.task)))?;
    launch_session(
        app,
        record,
        &ws.path,
        prompt,
        record.kind == SessionKind::Claude,
    )
    .await?;
    Ok(())
}

async fn views(app: &AppState, records: Vec<SessionRecord>) -> Vec<SessionView> {
    let mut views = Vec::with_capacity(records.len());
    for record in records {
        views.push(view(app, record).await);
    }
    views
}

async fn view(app: &AppState, record: SessionRecord) -> SessionView {
    let live = app
        .sessions
        .get(&record.id)
        .filter(|l| !l.runtime.has_exited());
    let extras = app
        .store
        .session_extras(&record.id)
        .await
        .unwrap_or_default();
    SessionView {
        runtime: runtime_name(app, &record, live.as_ref()).await,
        effective_runtime: crate::run::runtime_kind(app, &record)
            .await
            .unwrap_or(RuntimeKind::Pty),
        runtime_override: extras.runtime_override,
        last_activity_at: extras.last_activity_at,
        last_message: extras.last_message,
        live: live.is_some(),
        state: live.map(|l| l.state()),
        agent: record.agent.unwrap_or(delilah_core::AgentKind::Claude),
        record,
    }
}

/// What the session runs now, or what a launch would use.
pub(crate) async fn runtime_name(
    app: &AppState,
    record: &SessionRecord,
    live: Option<&crate::sessions::Live>,
) -> RuntimeKind {
    match live.filter(|l| !l.runtime.has_exited()) {
        // Only a terminal is a pty: a stream and an agent's turns (Antigravity) are chats.
        Some(l) if l.runtime.as_pty().is_none() => RuntimeKind::Stream,
        Some(_) => RuntimeKind::Pty,
        None => crate::run::runtime_kind(app, record)
            .await
            .unwrap_or(RuntimeKind::Pty),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn session_payload_agent_is_never_null() {
        let record = |agent| SessionRecord {
            id: "s".into(),
            task: "PROJ-1".into(),
            kind: SessionKind::Claude,
            label: "main".into(),
            primary: true,
            closed: false,
            read_only: false,
            conversation: false,
            step: None,
            agent,
        };
        let json = |agent| {
            let r = record(agent);
            serde_json::to_value(SessionView {
                agent: r.agent.unwrap_or(delilah_core::AgentKind::Claude),
                record: r,
                live: false,
                state: None,
                runtime: RuntimeKind::Pty,
                effective_runtime: RuntimeKind::Pty,
                runtime_override: None,
                last_activity_at: None,
                last_message: None,
            })
            .unwrap()
        };
        assert_eq!(json(None)["agent"], "claude");
        assert_eq!(
            json(Some(delilah_core::AgentKind::Antigravity))["agent"],
            "antigravity"
        );
    }

    use std::sync::Arc;
    use std::time::Duration;

    use axum::body::Body;
    use axum::http::Request;
    use chrono::Utc;
    use delilah_agents::pty::PtySession;
    use delilah_core::{Event, Task, TaskStatus};
    use delilah_git::Workspace;
    use portable_pty::CommandBuilder;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;
    use crate::config::Config;
    use crate::store::Store;

    /// A running task with a workspace folder, its primary session and one extra
    /// Claude session, both played by `bash` echoing what they are sent.
    async fn task_with_two_sessions() -> (AppState, Arc<PtySession>) {
        let home = std::env::temp_dir().join(format!("delilah-sessions-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(home.join("ws")).unwrap();
        let config = Config {
            home: home.clone(),
            addr: "127.0.0.1:7420".parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let app = AppState::new(Store::in_memory().await.unwrap(), config);
        app.lang.set(crate::lang::Lang::Es); // Spanish fixtures
        let key = TaskKey::new("PROJ-1");
        app.store
            .create_task(&Task::new(key.clone(), "Card retries", "project"))
            .await
            .unwrap();
        app.transition(&key, Event::Start).await.unwrap();
        app.transition(&key, Event::WorkspaceReady).await.unwrap();
        let ws = Workspace {
            path: home.join("ws"),
            branch: "feature/PROJ-1".into(),
            kind: delilah_core::ProjectKind::Repo,
            submodules: vec![],
        };
        app.store.save_workspace(&key, &home, &ws).await.unwrap();
        let mut extra = None;
        for (id, primary) in [("main", true), ("review", false)] {
            let record = SessionRecord {
                id: id.into(),
                task: "PROJ-1".into(),
                kind: SessionKind::Claude,
                label: id.into(),
                primary,
                closed: false,
                read_only: false,
                conversation: false,
                step: None,
                agent: None,
            };
            app.store.create_session(&record).await.unwrap();
            let mut cmd = CommandBuilder::new("bash");
            cmd.args([
                "--noprofile",
                "--norc",
                "-c",
                "read line; echo \"got:$line\"; sleep 5",
            ]);
            let pty = PtySession::spawn(cmd, 200, 24, None).unwrap();
            app.sessions
                .insert(id, "PROJ-1", SessionKind::Claude, primary, pty.clone());
            if !primary {
                extra = Some(pty);
            }
        }
        (app, extra.unwrap())
    }

    async fn call(
        app: &AppState,
        method: &str,
        uri: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut req = Request::builder().method(method).uri(uri);
        let body = match body {
            Some(b) => {
                req = req.header("content-type", "application/json");
                Body::from(b.to_string())
            }
            None => Body::empty(),
        };
        let res = crate::api::router(app.clone())
            .oneshot(req.body(body).unwrap())
            .await
            .unwrap();
        let status = res.status();
        let bytes = http_body_util::BodyExt::collect(res.into_body())
            .await
            .unwrap()
            .to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    async fn status(app: &AppState) -> TaskStatus {
        app.store
            .get_task(&TaskKey::new("PROJ-1"))
            .await
            .unwrap()
            .unwrap()
            .status
    }

    #[tokio::test]
    async fn activity_carries_the_tokens_of_a_live_session_with_a_transcript() {
        let (app, _) = task_with_two_sessions().await;
        let (_, a) = call(&app, "GET", "/api/v1/activity", None).await;
        assert_eq!(a, json!({ "sessions": {}, "tokens": {} }));

        let root = &app.config.claude_projects;
        std::fs::create_dir_all(root).unwrap();
        let path = root.join(format!("delilah-sa-{}.jsonl", uuid::Uuid::new_v4()));
        let line = json!({"type":"assistant","message":{"id":"m1","usage":{
            "input_tokens":3,"output_tokens":4,"cache_creation_input_tokens":5,
            "cache_read_input_tokens":100}}});
        std::fs::write(&path, format!("{line}\n")).unwrap();
        let live = app.sessions.of_task("PROJ-1").remove(0);
        live.set_transcript(path);
        crate::transcript_watch::tick(&app).await;

        let (_, a) = call(&app, "GET", "/api/v1/activity", None).await;
        let t = &a["tokens"][live.id.as_str()];
        assert_eq!(
            (t["total"].as_u64(), t["cache_read"].as_u64()),
            (Some(12), Some(100))
        );
        assert_eq!(a["tokens"].as_object().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_session_reports_its_runtime() {
        let (app, _) = task_with_two_sessions().await;
        let (_, list) = call(&app, "GET", "/api/v1/tasks/PROJ-1/sessions", None).await;
        assert!(
            list.as_array()
                .unwrap()
                .iter()
                .all(|s| s["runtime"] == "pty")
        );

        // Not running: the task's flag decides.
        for live in app.sessions.of_task("PROJ-1") {
            let _ = live.runtime.kill();
            live.runtime.wait().await;
        }
        app.store
            .set_chat_mode(&TaskKey::new("PROJ-1"), true)
            .await
            .unwrap();
        let (_, list) = call(&app, "GET", "/api/v1/tasks/PROJ-1/sessions", None).await;
        assert!(
            list.as_array()
                .unwrap()
                .iter()
                .all(|s| s["runtime"] == "stream")
        );

        // A project's session is a terminal whatever any task says.
        let project = SessionRecord {
            id: "p-1".into(),
            task: "@web".into(),
            kind: SessionKind::Claude,
            label: "Claude 1".into(),
            primary: false,
            closed: false,
            read_only: true,
            conversation: false,
            step: None,
            agent: None,
        };
        assert_eq!(view(&app, project).await.runtime, RuntimeKind::Pty);
    }

    #[tokio::test]
    async fn effective_runtime_is_the_override_else_the_tasks_mode() {
        let (app, _) = task_with_two_sessions().await;
        let (_, list) = call(&app, "GET", "/api/v1/tasks/PROJ-1/sessions", None).await;
        for s in list.as_array().unwrap() {
            assert_eq!(s["effective_runtime"], "pty");
            assert!(s["runtime_override"].is_null());
            assert!(s["last_activity_at"].is_null() && s["last_message"].is_null());
        }
        app.store
            .set_runtime_override("main", Some(RuntimeKind::Stream))
            .await
            .unwrap();
        app.store.touch_session("main", Some("done")).await.unwrap();
        let (_, list) = call(&app, "GET", "/api/v1/tasks/PROJ-1/sessions", None).await;
        let main = list
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["id"] == "main")
            .unwrap();
        // The live process still runs on the terminal until the relaunch.
        assert_eq!(main["runtime"], "pty");
        assert_eq!(main["effective_runtime"], "stream");
        assert_eq!(main["runtime_override"], "stream");
        assert_eq!(main["last_message"], "done");
        assert!(main["last_activity_at"].is_string());
    }

    #[tokio::test]
    async fn a_live_stream_session_reports_the_stream_runtime() {
        let (app, _) = task_with_two_sessions().await;
        // The task's flag is off: it is the running process that says what it runs on.
        for live in app.sessions.of_task("PROJ-1") {
            let _ = live.runtime.kill();
            live.runtime.wait().await;
        }
        let script = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../delilah-agents/tests/fixtures/fake-claude-stream.sh"
        );
        let (stream, _rx) =
            delilah_agents::stream::StreamSession::spawn(tokio::process::Command::new(script))
                .unwrap();
        let stream = Arc::new(stream);
        app.sessions
            .insert("main", "PROJ-1", SessionKind::Claude, true, stream.clone());
        let (_, list) = call(&app, "GET", "/api/v1/tasks/PROJ-1/sessions", None).await;
        let runtime_of = |id: &str| {
            list.as_array()
                .unwrap()
                .iter()
                .find(|s| s["id"] == id)
                .map(|s| s["runtime"].clone())
        };
        assert_eq!(runtime_of("main"), Some(serde_json::json!("stream")));
        // The other one is not running, and the task is not in chat mode.
        assert_eq!(runtime_of("review"), Some(serde_json::json!("pty")));
        stream.kill();
    }

    #[tokio::test]
    async fn an_extra_sessions_turns_do_not_move_the_task() {
        let (app, _) = task_with_two_sessions().await;
        call(
            &app,
            "POST",
            "/hooks/claude?task=PROJ-1&session=review",
            Some(json!({ "hook_event_name": "Stop" })),
        )
        .await;
        assert_eq!(status(&app).await, TaskStatus::Running);
        assert_eq!(
            app.sessions.get("review").unwrap().state(),
            LiveState::Waiting
        );

        call(
            &app,
            "POST",
            "/hooks/claude?task=PROJ-1&session=main",
            Some(json!({ "hook_event_name": "Stop" })),
        )
        .await;
        assert_eq!(status(&app).await, TaskStatus::WaitingForUser);
    }

    #[tokio::test]
    async fn a_limit_in_an_extra_session_pauses_the_task_and_both_resume() {
        let (app, review) = task_with_two_sessions().await;
        // A reset in the past would mean "retry in 30 min": make it due in 2 s.
        let reset = (Utc::now() + chrono::Duration::seconds(2)).timestamp();
        call(&app, "POST", "/hooks/claude/statusline?task=PROJ-1&session=review",
            Some(json!({ "rate_limits": { "five_hour": { "used_percentage": 100, "resets_at": reset } } }))).await;
        call(
            &app,
            "POST",
            "/hooks/claude?task=PROJ-1&session=review",
            Some(json!({ "hook_event_name": "StopFailure" })),
        )
        .await;
        assert_eq!(status(&app).await.name(), "paused-by-limit");
        assert_eq!(
            app.sessions.get("review").unwrap().state(),
            LiveState::Paused
        );

        let (_, mut output) = review.attach();
        tokio::time::sleep(Duration::from_millis(2600)).await;
        crate::scheduler::tick(&app).await;
        assert_eq!(status(&app).await, TaskStatus::Running);
        let mut seen = String::new();
        tokio::time::timeout(Duration::from_secs(5), async {
            while !seen.contains("got:Se ha restablecido") {
                seen.push_str(&String::from_utf8_lossy(&output.recv().await.unwrap()));
            }
        })
        .await
        .unwrap_or_else(|_| panic!("the paused extra session was not resumed: {seen:?}"));
    }

    #[tokio::test]
    async fn lists_sessions_and_refuses_to_close_the_primary() {
        let (app, _) = task_with_two_sessions().await;
        let (_, list) = call(&app, "GET", "/api/v1/tasks/PROJ-1/sessions", None).await;
        assert_eq!(list.as_array().unwrap().len(), 2);
        assert_eq!(list[0]["primary"], true);
        assert_eq!(list[1]["live"], true);

        let (code, body) = call(&app, "POST", "/api/v1/sessions/main/close", None).await;
        assert_eq!(code, StatusCode::CONFLICT, "{body}");
        let (code, _) = call(&app, "POST", "/api/v1/sessions/review/close", None).await;
        assert_eq!(code, StatusCode::NO_CONTENT);
        let (_, list) = call(&app, "GET", "/api/v1/sessions", None).await;
        assert_eq!(list.as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_task_cannot_open_a_conversation() {
        let (app, _) = task_with_two_sessions().await;
        let (code, body) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/sessions",
            Some(json!({ "kind": "claude", "conversation": true })),
        )
        .await;
        assert_eq!(code, StatusCode::BAD_REQUEST, "{body}");
    }

    #[tokio::test]
    async fn a_task_without_workspace_cannot_open_sessions() {
        let (app, _) = task_with_two_sessions().await;
        app.store
            .delete_workspace(&TaskKey::new("PROJ-1"))
            .await
            .unwrap();
        let (code, body) = call(
            &app,
            "POST",
            "/api/v1/tasks/PROJ-1/sessions",
            Some(json!({ "kind": "shell" })),
        )
        .await;
        assert_eq!(code, StatusCode::CONFLICT, "{body}");
    }
}

#[cfg(test)]
mod project_tests {
    use axum::body::Body;
    use axum::http::Request;
    use delilah_core::{Project, ProjectKind};
    use serde_json::{Value, json};
    use tower::ServiceExt;

    use super::*;
    use crate::config::Config;
    use crate::store::Store;

    async fn call(app: &AppState, req: Request<Body>) -> (StatusCode, Value) {
        let res = crate::api::router(app.clone()).oneshot(req).await.unwrap();
        let status = res.status();
        let body = axum::body::to_bytes(res.into_body(), usize::MAX)
            .await
            .unwrap();
        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }

    #[tokio::test]
    async fn a_project_session_runs_in_the_project_checkout() {
        let home = std::env::temp_dir().join(format!("delilah-proj-{}", uuid::Uuid::new_v4()));
        let repo = home.join("platform");
        std::fs::create_dir_all(repo.join("src")).unwrap();
        std::fs::write(repo.join("src/main.rs"), "fn main() {}\n").unwrap();
        let config = Config {
            home: home.clone(),
            addr: "127.0.0.1:7420".parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            ..crate::config::Config::test_defaults()
        };
        let app = AppState::new(Store::in_memory().await.unwrap(), config);
        app.lang.set(crate::lang::Lang::Es); // Spanish fixtures
        app.store
            .create_project(&Project {
                name: "platform".into(),
                path: repo.clone(),
                kind: ProjectKind::Repo,
                workflow: "project".into(),
                settings: Default::default(),
                preview_command: None,
            })
            .await
            .unwrap();

        let req = Request::post("/api/v1/projects/platform/sessions")
            .header("content-type", "application/json")
            .body(Body::from(json!({ "kind": "shell" }).to_string()))
            .unwrap();
        let (status, session) = call(&app, req).await;
        assert_eq!(status, StatusCode::CREATED, "{session}");
        assert_eq!(session["task"], "@platform");
        assert_eq!(session["read_only"], false, "a terminal is never read-only");

        let (_, listed) = call(
            &app,
            Request::get("/api/v1/sessions")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert!(
            listed
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["task"] == "@platform")
        );
        let (status, tree) = call(
            &app,
            Request::get("/api/v1/tasks/@platform/tree?path=")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(tree[0]["name"], "src");

        let id = session["id"].as_str().unwrap();
        if let Some(live) = app.sessions.get(id) {
            let _ = live.runtime.kill();
        }
        std::fs::remove_dir_all(home).ok();
    }

    async fn project_app() -> (AppState, std::path::PathBuf) {
        let home = std::env::temp_dir().join(format!("delilah-conv-{}", uuid::Uuid::new_v4()));
        let repo = home.join("platform");
        std::fs::create_dir_all(&repo).unwrap();
        // Stands in for `claude`, which CI doesn't have: stays up until the test kills it.
        let fake = home.join("fake-claude.sh");
        std::fs::write(&fake, "#!/bin/sh\nsleep 30\n").unwrap();
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&fake, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let config = Config {
            home: home.clone(),
            addr: "127.0.0.1:7420".parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            agent_program: Some(fake),
            ..crate::config::Config::test_defaults()
        };
        let app = AppState::new(Store::in_memory().await.unwrap(), config);
        app.lang.set(crate::lang::Lang::Es); // Spanish fixtures
        app.store
            .create_project(&Project {
                name: "platform".into(),
                path: repo,
                kind: ProjectKind::Repo,
                workflow: "project".into(),
                settings: Default::default(),
                preview_command: None,
            })
            .await
            .unwrap();
        (app, home)
    }

    fn post(body: Value) -> Request<Body> {
        Request::post("/api/v1/projects/platform/sessions")
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap()
    }

    #[tokio::test]
    async fn a_conversation_opens_in_a_project_as_an_idea() {
        let (app, home) = project_app().await;
        let (status, s) = call(
            &app,
            post(json!({ "kind": "claude", "conversation": true })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{s}");
        assert_eq!(s["conversation"], true);
        assert_eq!(s["label"], "Idea");
        assert_eq!(s["read_only"], false);
        if let Some(live) = app.sessions.get(s["id"].as_str().unwrap()) {
            let _ = live.runtime.kill();
        }
        std::fs::remove_dir_all(home).ok();
    }

    #[tokio::test]
    async fn a_shell_conversation_is_refused() {
        let (app, home) = project_app().await;
        let (status, s) = call(&app, post(json!({ "kind": "shell", "conversation": true }))).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{s}");
        std::fs::remove_dir_all(home).ok();
    }

    #[tokio::test]
    async fn without_conversation_a_project_claude_is_as_before() {
        let (app, home) = project_app().await;
        let (status, s) = call(&app, post(json!({ "kind": "claude" }))).await;
        assert_eq!(status, StatusCode::CREATED, "{s}");
        assert_eq!(s["conversation"], false);
        assert_eq!(s["label"], "Claude 1");
        assert_eq!(s["read_only"], true);
        if let Some(live) = app.sessions.get(s["id"].as_str().unwrap()) {
            let _ = live.runtime.kill();
        }
        std::fs::remove_dir_all(home).ok();
    }

    #[tokio::test]
    async fn a_conversation_label_is_always_idea() {
        let (app, home) = project_app().await;
        let (status, s) = call(
            &app,
            post(json!({ "kind": "claude", "conversation": true, "label": "x" })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{s}");
        assert_eq!(s["label"], "Idea");
        if let Some(live) = app.sessions.get(s["id"].as_str().unwrap()) {
            let _ = live.runtime.kill();
        }
        std::fs::remove_dir_all(home).ok();
    }

    #[tokio::test]
    async fn a_conversation_prompt_is_its_first_user_entry() {
        let (app, home) = project_app().await;
        let (status, s) = call(
            &app,
            post(json!({ "kind": "claude", "conversation": true, "prompt": "an idea" })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{s}");
        let id = s["id"].as_str().unwrap();
        let entries = app.store.entries(id).await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].kind, EntryKind::User);
        assert_eq!(
            entries[0].body,
            json!({ "text": "an idea", "state": "sent", "from": "view" })
        );
        if let Some(live) = app.sessions.get(id) {
            let _ = live.runtime.kill();
        }
        std::fs::remove_dir_all(home).ok();
    }

    #[tokio::test]
    async fn the_first_prompt_is_sanitised_and_capped() {
        let (app, home) = project_app().await;
        let (status, s) = call(
            &app,
            post(json!({ "kind": "claude", "conversation": true, "prompt": "an\u{1b}[31m idea\u{3}" })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{s}");
        let id = s["id"].as_str().unwrap();
        let entries = app.store.entries(id).await.unwrap();
        assert_eq!(entries[0].body["text"], "an[31m idea");
        if let Some(live) = app.sessions.get(id) {
            let _ = live.runtime.kill();
        }
        let long = "x".repeat(MAX_PROMPT_CHARS + 1);
        let (status, body) = call(
            &app,
            post(json!({ "kind": "claude", "conversation": true, "prompt": long })),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
        std::fs::remove_dir_all(home).ok();
    }

    #[tokio::test]
    async fn allow_edits_refuses_a_conversation() {
        let (app, home) = project_app().await;
        let (_, s) = call(
            &app,
            post(json!({ "kind": "claude", "conversation": true })),
        )
        .await;
        let id = s["id"].as_str().unwrap().to_string();
        let (status, body) = call(
            &app,
            Request::post(format!("/api/v1/sessions/{id}/allow-edits"))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT, "{body}");
        if let Some(live) = app.sessions.get(&id) {
            let _ = live.runtime.kill();
        }
        std::fs::remove_dir_all(home).ok();
    }
}
