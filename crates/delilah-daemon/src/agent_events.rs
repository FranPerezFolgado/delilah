//! What a non-Claude agent's events do to the session (spec 016): each `AgentEvent` becomes
//! the `Signal` and synthetic hook Claude's hooks would give, so `hooks::apply_signal` stays
//! the one place a turn's start and end are applied. The rest goes to its own sinks: live
//! text for the view, the progress, the stored conversation and the saved conversation id.
//! The table is in `specs/016-agent-providers/contracts/provider.md`.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use chrono::Utc;
use delilah_agents::runtime::Runtime;
use delilah_agents::stream::StreamEvent;
use delilah_agents::{AgentEvent, FailureKind, Signal};
use serde_json::{Value, json};
use tokio::sync::{broadcast, mpsc};

use crate::state::AppState;

/// How long, once the process is gone, the pump waits for what it said last to arrive.
const DRAIN: Duration = Duration::from_millis(200);

fn conversation_key(session: &str) -> String {
    format!("agy-conversation:{session}")
}

/// The conversation id agy reported for the session, to resume with. It lives in a
/// setting, not in `sessions.conversation` (an integer flag for idea conversations).
pub(crate) async fn saved_conversation(app: &AppState, session: &str) -> Option<String> {
    app.store
        .setting::<String>(&conversation_key(session))
        .await
        .ok()
        .flatten()
}

pub(crate) async fn save_conversation(app: &AppState, session: &str, id: &str) {
    if let Err(e) = app
        .store
        .set_setting(&conversation_key(session), &id.to_string())
        .await
    {
        tracing::warn!(session, "cannot save the conversation id: {e}");
    }
}

/// The error text of a failed turn that can be resumed.
fn failure_text(reason: &FailureKind) -> &'static str {
    match reason {
        FailureKind::TimedOut => "Antigravity: the turn timed out",
        FailureKind::Crashed => "Antigravity stopped unexpectedly",
        _ => "Antigravity: the turn failed",
    }
}

/// The login hint of an agent that is not signed in.
const LOGIN_HINT: &str = "Antigravity needs login: run `agy` once in a terminal to sign in";

/// The `Signal` and synthetic hook an event stands for, `None` when it applies nothing
/// through `apply_signal` (text, usage, a quota, an interrupt: those have their own sinks).
/// The pump adds what the event does not carry: the prompt, the closing message, a tool's
/// name on `ToolDone`.
pub(crate) fn hook_for(event: &AgentEvent) -> Option<(Signal, Value)> {
    Some(match event {
        AgentEvent::SessionStarted { conversation } => (
            Signal::SessionStarted,
            json!({ "hook_event_name": "SessionStart", "session_id": conversation }),
        ),
        AgentEvent::TurnStarted => (
            Signal::PromptSubmitted,
            json!({ "hook_event_name": "UserPromptSubmit" }),
        ),
        AgentEvent::ToolStarted { name, input } => (
            Signal::Working,
            json!({ "hook_event_name": "PostToolUse", "tool_name": name, "tool_input": input }),
        ),
        AgentEvent::ToolDone => (Signal::Working, json!({ "hook_event_name": "PostToolUse" })),
        // An edit: the name Claude's phase tracking knows (the pump adds the file).
        AgentEvent::CodeEdited => (
            Signal::Working,
            json!({ "hook_event_name": "PostToolUse", "tool_name": "Edit", "tool_input": {} }),
        ),
        AgentEvent::TurnEnded => (Signal::TurnEnded, json!({ "hook_event_name": "Stop" })),
        AgentEvent::TurnFailed { reason } => match reason {
            FailureKind::NeedsLogin => (
                Signal::NeedsUser,
                json!({ "hook_event_name": "Notification", "message": LOGIN_HINT }),
            ),
            FailureKind::Crashed | FailureKind::Other | FailureKind::TimedOut => (
                Signal::TurnFailed,
                json!({ "hook_event_name": "StopFailure", "error": failure_text(reason) }),
            ),
            // The usage limit pauses the task; a stop is the interrupted path.
            FailureKind::QuotaExhausted { .. } | FailureKind::Interrupted => return None,
        },
        AgentEvent::TextDelta(_)
        | AgentEvent::Usage { .. }
        | AgentEvent::LimitHit { .. }
        | AgentEvent::PermissionRequested
        | AgentEvent::QuestionAsked
        | AgentEvent::BackgroundStarted
        | AgentEvent::BackgroundEnded => return None,
    })
}

type TextChannels = Mutex<HashMap<String, broadcast::Sender<StreamEvent>>>;

fn channels() -> &'static TextChannels {
    static CHANNELS: OnceLock<TextChannels> = OnceLock::new();
    CHANNELS.get_or_init(Default::default)
}

fn text_sender(session: &str) -> broadcast::Sender<StreamEvent> {
    channels()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .entry(session.to_string())
        .or_insert_with(|| broadcast::channel(512).0)
        .clone()
}

/// The session's live text, in the shape the stream sessions use (`TextDelta`,
/// `MessageDone`), for `live::session_live`. It closes when the pump ends.
pub(crate) fn subscribe_text(session: &str) -> broadcast::Receiver<StreamEvent> {
    text_sender(session).subscribe()
}

/// The tool the agent last started, to name what `ToolDone` and `CodeEdited` finished.
#[derive(Default)]
struct Tool {
    name: String,
    input: Value,
}

impl Tool {
    /// The tool as Claude's phase tracking knows it: a command is a `Bash`.
    fn claude_view(&self) -> (String, Value) {
        match (self.name.as_str(), self.input["CommandLine"].as_str()) {
            ("run_command", Some(command)) => ("Bash".into(), json!({ "command": command })),
            _ => (self.name.clone(), self.input.clone()),
        }
    }

    fn file(&self) -> Option<&str> {
        ["Path", "TargetFile", "AbsolutePath"]
            .iter()
            .find_map(|k| self.input[k].as_str())
    }
}

struct Pump {
    app: AppState,
    task: String,
    session: String,
    /// The text of the step in progress.
    text: String,
    /// The last whole message of the turn: its closing message.
    last_message: String,
    messages: u64,
    tool: Tool,
    live: Option<crate::sessions::Live>,
    out: broadcast::Sender<StreamEvent>,
}

impl Pump {
    fn message_id(&self) -> String {
        format!("agy-{}-{}", self.session, self.messages)
    }

    fn progress(&self, event: &StreamEvent) {
        if let Some(live) = &self.live {
            live.update_progress(|p| crate::progress::apply(p, event, Utc::now()));
        }
    }

    /// The step is done: its text becomes a stored message.
    async fn flush_text(&mut self) {
        let text = std::mem::take(&mut self.text);
        if text.trim().is_empty() {
            return;
        }
        let _ = self.out.send(StreamEvent::MessageDone {
            message: self.message_id(),
            value: json!({}),
        });
        self.messages += 1;
        crate::conversation_stored::record_agent_text(&self.app, &self.session, &text).await;
        self.last_message = text.trim().to_string();
    }

    async fn apply(&self, signal: Signal, hook: &Value) {
        crate::hooks::apply_signal(
            self.app.clone(),
            &self.task,
            Some(&self.session),
            signal,
            hook,
        )
        .await;
    }

    async fn handle(&mut self, event: AgentEvent) {
        match &event {
            AgentEvent::TextDelta(delta) => {
                let _ = self.out.send(StreamEvent::TextDelta {
                    message: self.message_id(),
                    text: delta.clone(),
                });
                self.text.push_str(delta);
                // A lone newline is how agy marks a step DONE.
                if delta == "\n" {
                    self.flush_text().await;
                }
                return;
            }
            // Delilah has no way to meter or answer these for agy (its capabilities say so).
            AgentEvent::Usage { .. }
            | AgentEvent::PermissionRequested
            | AgentEvent::QuestionAsked
            | AgentEvent::BackgroundStarted
            | AgentEvent::BackgroundEnded => return,
            _ => {}
        }
        match &event {
            AgentEvent::TurnStarted => {
                self.last_message.clear();
                self.progress(&StreamEvent::Init {
                    session_id: self.session.clone(),
                    self_started: false,
                });
            }
            AgentEvent::ToolStarted { name, input } => {
                self.flush_text().await;
                self.tool = Tool {
                    name: name.clone(),
                    input: input.clone(),
                };
                self.progress(&StreamEvent::ToolStarted {
                    tool_use_id: String::new(),
                    tool: name.clone(),
                    input: input.clone(),
                });
                crate::conversation_stored::record_tool(&self.app, &self.session, name, input)
                    .await;
            }
            AgentEvent::SessionStarted { conversation } => {
                save_conversation(&self.app, &self.session, conversation).await;
            }
            AgentEvent::TurnEnded | AgentEvent::TurnFailed { .. } | AgentEvent::LimitHit { .. } => {
                self.flush_text().await;
                self.progress(&StreamEvent::TurnResult {
                    subtype: "success".into(),
                    is_error: false,
                    result: None,
                });
            }
            _ => {}
        }

        // The quota and the interrupt end the turn their own way.
        match &event {
            AgentEvent::LimitHit { resets_at }
            | AgentEvent::TurnFailed {
                reason: FailureKind::QuotaExhausted { resets_at },
            } => {
                crate::stream_events::pause_on_quota(
                    &self.app,
                    &self.task,
                    &self.session,
                    *resets_at,
                )
                .await;
                return;
            }
            AgentEvent::TurnFailed {
                reason: FailureKind::Interrupted,
            } => {
                if let Some(live) = &self.live {
                    crate::conversation::turn_interrupted(&self.app, live).await;
                }
                return;
            }
            _ => {}
        }

        let Some((signal, mut hook)) = hook_for(&event) else {
            return;
        };
        match &event {
            AgentEvent::ToolDone => {
                let (name, input) = self.tool.claude_view();
                hook["tool_name"] = json!(name);
                hook["tool_input"] = input;
            }
            AgentEvent::CodeEdited => {
                if let Some(file) = self.tool.file() {
                    hook["tool_input"] = json!({ "file_path": file });
                }
            }
            AgentEvent::TurnEnded if !self.last_message.is_empty() => {
                hook["last_assistant_message"] = json!(self.last_message);
            }
            _ => {}
        }
        self.apply(signal, &hook).await;
    }
}

/// Starts the pump of an Antigravity session over its events (`TurnSession::take_events`).
/// It ends when the process is gone and what it said last has been read.
pub(crate) fn spawn_pump(
    app: &AppState,
    task: &str,
    session: &str,
    mut events: mpsc::UnboundedReceiver<AgentEvent>,
) -> tokio::task::JoinHandle<()> {
    let live = app.sessions.get(session);
    let runtime: Option<Runtime> = live.as_ref().map(|l| l.runtime.clone());
    let mut pump = Pump {
        app: app.clone(),
        task: task.to_string(),
        session: session.to_string(),
        text: String::new(),
        last_message: String::new(),
        messages: 0,
        tool: Tool::default(),
        live: live.clone(),
        out: text_sender(session),
    };
    tokio::spawn(async move {
        let mut gone = false;
        loop {
            let event = if gone {
                tokio::time::timeout(DRAIN, events.recv())
                    .await
                    .ok()
                    .flatten()
            } else {
                tokio::select! {
                    event = events.recv() => event,
                    () = crate::stream_events::process_exit(runtime.as_ref()) => {
                        gone = true;
                        continue;
                    }
                }
            };
            let Some(event) = event else { break };
            pump.handle(event).await;
        }
        pump.flush_text().await;
        if let Some(live) = &pump.live {
            crate::stream_events::on_process_exit(&pump.app, live).await;
        }
        // The view's live text ends with the pump.
        channels()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&pump.session);
    })
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::Request;
    use chrono::Utc;
    use delilah_core::{Event, Task, TaskKey, TaskStatus};
    use tower::ServiceExt;

    use super::*;
    use crate::config::Config;
    use crate::store::Store;

    async fn running_task() -> AppState {
        let config = Config {
            home: std::env::temp_dir().join(format!("delilah-ae-{}", uuid::Uuid::new_v4())),
            ..Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        state.lang.set(crate::lang::Lang::En);
        let key = TaskKey::new("PROJ-1");
        state
            .store
            .create_task(&Task::new(key.clone(), "t", "project"))
            .await
            .unwrap();
        for event in [Event::Start, Event::WorkspaceReady] {
            state
                .store
                .apply_event(&key, event, Utc::now())
                .await
                .unwrap();
        }
        state
            .store
            .create_session(&crate::store_sessions::SessionRecord {
                id: "s-1".into(),
                task: "PROJ-1".into(),
                kind: crate::store_sessions::SessionKind::Claude,
                label: "Principal".into(),
                primary: true,
                closed: false,
                read_only: false,
                conversation: false,
                step: None,
                agent: Some(delilah_core::AgentKind::Antigravity),
            })
            .await
            .unwrap();
        state
    }

    async fn status(state: &AppState) -> TaskStatus {
        state
            .store
            .get_task(&TaskKey::new("PROJ-1"))
            .await
            .unwrap()
            .unwrap()
            .status
    }

    async fn inbox(state: &AppState) -> Vec<Value> {
        let req = Request::get("/api/v1/inbox").body(Body::empty()).unwrap();
        let res = crate::api::router(state.clone())
            .oneshot(req)
            .await
            .unwrap();
        let body = axum::body::to_bytes(res.into_body(), usize::MAX)
            .await
            .unwrap();
        serde_json::from_slice(&body).unwrap()
    }

    /// `hook_for` then `apply_signal`, as the pump does.
    async fn feed(state: &AppState, event: AgentEvent) {
        if let Some((signal, hook)) = hook_for(&event) {
            crate::hooks::apply_signal(state.clone(), "PROJ-1", Some("s-1"), signal, &hook).await;
        }
    }

    fn name_of(hook: &Value) -> &str {
        hook["hook_event_name"].as_str().unwrap()
    }

    #[test]
    fn every_row_of_the_contract_table_maps_to_its_signal_and_hook() {
        let (s, h) = hook_for(&AgentEvent::SessionStarted {
            conversation: "c1".into(),
        })
        .unwrap();
        assert_eq!((s, name_of(&h)), (Signal::SessionStarted, "SessionStart"));
        assert_eq!(h["session_id"], "c1");

        let (s, h) = hook_for(&AgentEvent::TurnStarted).unwrap();
        assert_eq!(
            (s, name_of(&h)),
            (Signal::PromptSubmitted, "UserPromptSubmit")
        );

        let started = AgentEvent::ToolStarted {
            name: "view_file".into(),
            input: json!({"Path": "a"}),
        };
        let (s, h) = hook_for(&started).unwrap();
        assert_eq!((s, name_of(&h)), (Signal::Working, "PostToolUse"));
        assert_eq!(h["tool_name"], "view_file");

        for event in [AgentEvent::ToolDone, AgentEvent::CodeEdited] {
            let (s, h) = hook_for(&event).unwrap();
            assert_eq!((s, name_of(&h)), (Signal::Working, "PostToolUse"));
        }
        assert_eq!(
            hook_for(&AgentEvent::CodeEdited).unwrap().1["tool_name"],
            "Edit"
        );

        let (s, h) = hook_for(&AgentEvent::TurnEnded).unwrap();
        assert_eq!((s, name_of(&h)), (Signal::TurnEnded, "Stop"));

        for reason in [
            FailureKind::Crashed,
            FailureKind::Other,
            FailureKind::TimedOut,
        ] {
            let (s, h) = hook_for(&AgentEvent::TurnFailed { reason }).unwrap();
            assert_eq!((s, name_of(&h)), (Signal::TurnFailed, "StopFailure"));
            assert!(!h["error"].as_str().unwrap().is_empty());
        }

        let (s, h) = hook_for(&AgentEvent::TurnFailed {
            reason: FailureKind::NeedsLogin,
        })
        .unwrap();
        assert_eq!((s, name_of(&h)), (Signal::NeedsUser, "Notification"));
        assert!(h["message"].as_str().unwrap().contains("login"));
    }

    #[test]
    fn events_with_their_own_sink_make_no_hook() {
        for event in [
            AgentEvent::TextDelta("x".into()),
            AgentEvent::Usage { tokens: 3 },
            AgentEvent::LimitHit { resets_at: None },
            AgentEvent::TurnFailed {
                reason: FailureKind::QuotaExhausted { resets_at: None },
            },
            AgentEvent::TurnFailed {
                reason: FailureKind::Interrupted,
            },
        ] {
            assert!(hook_for(&event).is_none(), "{event:?}");
        }
    }

    #[tokio::test]
    async fn the_hooks_move_the_task_like_claudes_do() {
        let state = running_task().await;
        feed(
            &state,
            AgentEvent::SessionStarted {
                conversation: "c1".into(),
            },
        )
        .await;
        feed(&state, AgentEvent::TurnStarted).await;
        assert_eq!(status(&state).await, TaskStatus::Running);
        feed(&state, AgentEvent::ToolDone).await;
        assert_eq!(status(&state).await, TaskStatus::Running);

        feed(&state, AgentEvent::TurnEnded).await;
        assert_eq!(status(&state).await, TaskStatus::WaitingForUser);
        let items = inbox(&state).await;
        assert_eq!(items.len(), 1, "{items:?}");
        assert_eq!(items[0]["session"]["id"], "s-1");

        // The next prompt answers it.
        feed(&state, AgentEvent::TurnStarted).await;
        assert_eq!(status(&state).await, TaskStatus::Running);
        assert!(inbox(&state).await.is_empty());
    }

    #[tokio::test]
    async fn a_failed_turn_waits_with_an_error_in_the_inbox() {
        let state = running_task().await;
        feed(&state, AgentEvent::TurnStarted).await;
        feed(
            &state,
            AgentEvent::TurnFailed {
                reason: FailureKind::Crashed,
            },
        )
        .await;
        assert_eq!(status(&state).await, TaskStatus::WaitingForUser);
        let items = inbox(&state).await;
        assert_eq!(items.len(), 1, "{items:?}");
        assert!(items[0]["text"].as_str().unwrap().contains("unexpectedly"));
    }

    #[tokio::test]
    async fn needing_login_raises_the_hint_in_the_inbox() {
        let state = running_task().await;
        feed(&state, AgentEvent::TurnStarted).await;
        feed(
            &state,
            AgentEvent::TurnFailed {
                reason: FailureKind::NeedsLogin,
            },
        )
        .await;
        assert_eq!(status(&state).await, TaskStatus::WaitingForUser);
        let items = inbox(&state).await;
        assert_eq!(items.len(), 1, "{items:?}");
        assert!(items[0]["text"].as_str().unwrap().contains("login"));
    }

    /// Runs `events` through a pump and waits for it to end.
    async fn pump_events(state: &AppState, events: Vec<AgentEvent>) {
        let (tx, rx) = mpsc::unbounded_channel();
        let pump = spawn_pump(state, "PROJ-1", "s-1", rx);
        for event in events {
            tx.send(event).unwrap();
        }
        drop(tx);
        pump.await.unwrap();
    }

    #[tokio::test]
    async fn quota_pauses_the_task_until_the_reset_time() {
        let state = running_task().await;
        let reset = Utc::now() + chrono::Duration::hours(3);
        pump_events(
            &state,
            vec![
                AgentEvent::TurnStarted,
                AgentEvent::TurnFailed {
                    reason: FailureKind::QuotaExhausted {
                        resets_at: Some(reset),
                    },
                },
            ],
        )
        .await;
        let task = state
            .store
            .get_task(&TaskKey::new("PROJ-1"))
            .await
            .unwrap()
            .unwrap();
        let TaskStatus::PausedByLimit { resume_at } = task.status else {
            panic!("{:?}", task.status);
        };
        assert!((resume_at - reset).num_seconds().abs() <= 1, "{resume_at}");
        // Claude's usage state is left as it was.
        assert!(state.latest_limits().is_none());
    }

    #[tokio::test]
    async fn quota_without_a_reset_time_retries_in_an_hour() {
        let state = running_task().await;
        pump_events(
            &state,
            vec![
                AgentEvent::TurnStarted,
                AgentEvent::TurnFailed {
                    reason: FailureKind::QuotaExhausted { resets_at: None },
                },
            ],
        )
        .await;
        let task = state
            .store
            .get_task(&TaskKey::new("PROJ-1"))
            .await
            .unwrap()
            .unwrap();
        let TaskStatus::PausedByLimit { resume_at } = task.status else {
            panic!("{:?}", task.status);
        };
        let wait = (resume_at - Utc::now()).num_seconds();
        assert!((3590..=3601).contains(&wait), "{wait}");
        assert!(state.latest_limits().is_none());
    }

    #[tokio::test]
    async fn a_timeout_waits_with_a_timed_out_item_in_the_inbox() {
        let state = running_task().await;
        feed(&state, AgentEvent::TurnStarted).await;
        feed(
            &state,
            AgentEvent::TurnFailed {
                reason: FailureKind::TimedOut,
            },
        )
        .await;
        assert_eq!(status(&state).await, TaskStatus::WaitingForUser);
        let items = inbox(&state).await;
        assert_eq!(items.len(), 1, "{items:?}");
        assert!(items[0]["text"].as_str().unwrap().contains("timed out"));
    }

    #[tokio::test]
    async fn the_pump_stores_the_conversation_id_the_text_and_the_tool_steps() {
        let state = running_task().await;
        let (tx, rx) = mpsc::unbounded_channel();
        let mut live_text = subscribe_text("s-1");
        let pump = spawn_pump(&state, "PROJ-1", "s-1", rx);
        for event in [
            AgentEvent::SessionStarted {
                conversation: "conv-1".into(),
            },
            AgentEvent::TurnStarted,
            AgentEvent::TextDelta("Voy a ".into()),
            AgentEvent::TextDelta("mirar".into()),
            AgentEvent::TextDelta("\n".into()),
            AgentEvent::ToolStarted {
                name: "run_command".into(),
                input: json!({"CommandLine": "ls"}),
            },
            AgentEvent::ToolDone,
            AgentEvent::TextDelta("Listo".into()),
            AgentEvent::TurnEnded,
        ] {
            tx.send(event).unwrap();
        }
        drop(tx);
        pump.await.unwrap();

        assert_eq!(
            saved_conversation(&state, "s-1").await.as_deref(),
            Some("conv-1")
        );
        let entries = state.store.entries("s-1").await.unwrap();
        let shape: Vec<(String, String)> = entries
            .iter()
            .map(|e| {
                (
                    e.kind.name().to_string(),
                    e.body["text"]
                        .as_str()
                        .or(e.body["tool_step"]["tool"].as_str())
                        .unwrap_or_default()
                        .to_string(),
                )
            })
            .collect();
        assert_eq!(
            shape,
            [
                ("claude".into(), "Voy a mirar".into()),
                ("marker".into(), "run_command".into()),
                ("claude".into(), "Listo".into()),
            ]
        );
        // The turn ended with its closing message as the question.
        assert_eq!(status(&state).await, TaskStatus::WaitingForUser);
        assert_eq!(inbox(&state).await[0]["text"], "Listo");
        // The live text came through, then closed with the pump.
        let mut deltas = String::new();
        while let Ok(event) = live_text.try_recv() {
            if let StreamEvent::TextDelta { text, .. } = event {
                deltas.push_str(&text);
            }
        }
        assert_eq!(deltas, "Voy a mirar\nListo");
        assert!(matches!(
            live_text.try_recv(),
            Err(broadcast::error::TryRecvError::Closed)
        ));
    }
}
