//! The conversation of an Antigravity session. agy keeps no transcript Delilah can read,
//! so what is said is stored as `conversation_entries` while it happens: the prompts, the
//! agent's text (a message when its step is done) and its tool steps. They come back
//! with the conversation API after a restart.
//!
//! The store's entry kinds are `user`, `claude`, `card` and `marker`: agent text uses
//! `claude` (the neutral "agent reply"), and a tool step is a `marker` carrying a
//! `tool_step` object, which [`shape`] turns into the `tool` entry the view already knows.

use serde_json::{Value, json};

use crate::events::Topic;
use crate::state::AppState;
use crate::store_sessions::EntryKind;

const AGENT: &str = "antigravity";

/// What the view shows of a tool step: the command or path, else the tool's name.
pub(crate) fn step_summary(tool: &str, input: &Value) -> String {
    let field = |name: &str| input[name].as_str().filter(|s| !s.is_empty());
    let target = field("CommandLine")
        .or_else(|| field("Path"))
        .or_else(|| field("TargetFile"))
        .or_else(|| field("AbsolutePath"))
        .or_else(|| field("Query"));
    match target {
        Some(t) => format!("{tool} {}", t.chars().take(80).collect::<String>()),
        None => tool.to_string(),
    }
}

async fn add(app: &AppState, session: &str, kind: EntryKind, body: Value) {
    match app.store.add_entry(session, kind, &body).await {
        Ok(_) => app.emit(Topic::Conversations),
        Err(e) => tracing::warn!(session, "cannot store the conversation entry: {e}"),
    }
}

/// A prompt Delilah sent that the view did not (the first message, an autofix nudge).
/// One the view sent is already stored, `sent`, and is not written twice.
pub(crate) async fn record_user(app: &AppState, session: &str, text: &str) {
    let text = text.trim();
    if text.is_empty() {
        return;
    }
    let sent = app.store.entries(session).await.unwrap_or_default();
    if sent
        .iter()
        .any(|e| e.kind == EntryKind::User && e.body["state"] == "sent" && e.body["text"] == text)
    {
        return;
    }
    add(
        app,
        session,
        EntryKind::User,
        json!({ "text": text, "state": "delivered", "from": "view", "agent": AGENT }),
    )
    .await;
}

/// The agent's text of a finished step.
pub(crate) async fn record_agent_text(app: &AppState, session: &str, text: &str) {
    let text = text.trim();
    if text.is_empty() {
        return;
    }
    add(
        app,
        session,
        EntryKind::Claude,
        json!({ "text": text, "agent": AGENT }),
    )
    .await;
}

/// A tool the agent started.
pub(crate) async fn record_tool(app: &AppState, session: &str, tool: &str, input: &Value) {
    let step = json!({
        "tool": tool,
        "summary": step_summary(tool, input),
        "input": input,
    });
    add(
        app,
        session,
        EntryKind::Marker,
        json!({ "tool_step": step, "agent": AGENT }),
    )
    .await;
}

/// Turns the stored tool steps of `entries` (the conversation API's stored part) into
/// `tool` entries; every other entry is left as it is.
pub(crate) fn shape(entries: &mut [Value]) {
    for entry in entries {
        if entry["kind"] != "marker" || !entry["tool_step"].is_object() {
            continue;
        }
        let step = entry["tool_step"].take();
        let id = entry["id"].clone();
        entry["kind"] = json!("tool");
        entry["tool"] = step["tool"].clone();
        entry["summary"] = step["summary"].clone();
        entry["input"] = step["input"].clone();
        entry["tool_use_id"] = json!(format!("agy-{}", id.as_str().unwrap_or_default()));
        entry["result"] = Value::Null;
        entry["is_error"] = json!(false);
        entry["truncated"] = json!(false);
        entry.as_object_mut().map(|o| o.remove("tool_step"));
    }
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::Request;
    use delilah_core::AgentKind;
    use tower::ServiceExt;

    use super::*;
    use crate::config::Config;
    use crate::store::Store;
    use crate::store_sessions::{SessionKind, SessionRecord};

    fn record(id: &str, agent: Option<AgentKind>) -> SessionRecord {
        SessionRecord {
            id: id.into(),
            task: "PROJ-1".into(),
            kind: SessionKind::Claude,
            label: "Principal".into(),
            primary: true,
            closed: false,
            read_only: false,
            conversation: false,
            step: None,
            agent,
        }
    }

    async fn app_on(store: Store) -> AppState {
        let config = Config {
            home: std::env::temp_dir().join(format!("delilah-cs-{}", uuid::Uuid::new_v4())),
            ..Config::test_defaults()
        };
        AppState::new(store, config)
    }

    async fn conversation(app: &AppState, id: &str) -> Value {
        let req = Request::get(format!("/api/v1/sessions/{id}/conversation"))
            .body(Body::empty())
            .unwrap();
        let res = crate::api::router(app.clone()).oneshot(req).await.unwrap();
        assert_eq!(res.status(), 200);
        let body = axum::body::to_bytes(res.into_body(), usize::MAX)
            .await
            .unwrap();
        serde_json::from_slice(&body).unwrap()
    }

    #[tokio::test]
    async fn entries_survive_a_restart_and_come_back_in_order() {
        let path = std::env::temp_dir().join(format!("delilah-cs-{}.db", uuid::Uuid::new_v4()));
        {
            let app = app_on(Store::open(&path).await.unwrap()).await;
            app.store
                .create_task(&delilah_core::Task::new(
                    delilah_core::TaskKey::new("PROJ-1"),
                    "t",
                    "project",
                ))
                .await
                .unwrap();
            app.store
                .create_session(&record("s-1", Some(AgentKind::Antigravity)))
                .await
                .unwrap();
            record_user(&app, "s-1", "haz X").await;
            record_tool(&app, "s-1", "run_command", &json!({"CommandLine": "ls"})).await;
            record_agent_text(&app, "s-1", "  hecho  ").await;
        }
        // A new process: a fresh store on the same file.
        let app = app_on(Store::open(&path).await.unwrap()).await;
        let body = conversation(&app, "s-1").await;
        let entries = body["entries"].as_array().unwrap();
        let kinds: Vec<&str> = entries
            .iter()
            .map(|e| e["kind"].as_str().unwrap())
            .collect();
        assert_eq!(kinds, ["user", "tool", "claude"], "{entries:?}");
        assert_eq!(entries[0]["text"], "haz X");
        assert_eq!(entries[1]["tool"], "run_command");
        assert_eq!(entries[1]["summary"], "run_command ls");
        assert_eq!(entries[1]["input"]["CommandLine"], "ls");
        assert!(entries[1].get("tool_step").is_none());
        assert_eq!(entries[2]["text"], "hecho");
        assert_eq!(entries[2]["agent"], "antigravity");
    }

    #[tokio::test]
    async fn a_prompt_the_view_already_stored_is_not_written_twice() {
        let app = app_on(Store::in_memory().await.unwrap()).await;
        app.store
            .create_task(&delilah_core::Task::new(
                delilah_core::TaskKey::new("PROJ-1"),
                "t",
                "project",
            ))
            .await
            .unwrap();
        app.store
            .create_session(&record("s-1", Some(AgentKind::Antigravity)))
            .await
            .unwrap();
        app.store
            .add_entry(
                "s-1",
                EntryKind::User,
                &json!({"text": "hola", "state": "sent"}),
            )
            .await
            .unwrap();
        record_user(&app, "s-1", "hola").await;
        record_user(&app, "s-1", "  ").await;
        assert_eq!(app.store.entries("s-1").await.unwrap().len(), 1);
        record_user(&app, "s-1", "otro").await;
        assert_eq!(app.store.entries("s-1").await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn record_user_stores_from_view() {
        let app = app_on(Store::in_memory().await.unwrap()).await;
        app.store
            .create_task(&delilah_core::Task::new(
                delilah_core::TaskKey::new("PROJ-1"),
                "t",
                "project",
            ))
            .await
            .unwrap();
        app.store
            .create_session(&record("s-1", Some(AgentKind::Antigravity)))
            .await
            .unwrap();
        record_user(&app, "s-1", "un prompt").await;
        let entries = app.store.entries("s-1").await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].body["from"], "view", "user entry missing `from`");
        assert_eq!(entries[0].body["state"], "delivered");
    }

    #[test]
    fn shape_leaves_other_markers_and_entries_alone() {
        let mut entries = vec![
            json!({"id": "1", "kind": "marker", "marker": "stopped"}),
            json!({"id": "2", "kind": "claude", "text": "x"}),
        ];
        let before = entries.clone();
        shape(&mut entries);
        assert_eq!(entries, before);
    }
}
