//! `GET /api/v1/sessions/{id}/live`: the text a chat-mode agent is writing, as it comes.
//!
//! The server sends `{"message": "<msg id>", "text": "<delta>"}` for each piece and
//! `{"message": "<msg id>", "done": true}` when the message is complete. Nothing is
//! replayed: a client that connects late sees what comes after. A terminal session
//! closes at once with code 4409.

use axum::extract::ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, State};
use axum::response::Response;
use delilah_agents::stream::StreamEvent;
use serde_json::json;
use std::time::Duration;
use tokio::sync::broadcast::{self, error::RecvError};
use tokio::sync::watch;
use tokio::time::Instant;

use crate::progress::Progress;

use crate::api::ApiError;
use crate::state::AppState;

/// At most one progress message per this window; the latest state is never lost.
const PROGRESS_WINDOW: Duration = Duration::from_millis(250);

/// Close code for a session that is not in chat mode.
const NOT_IN_CHAT_MODE: u16 = 4409;

pub async fn session_live(
    ws: WebSocketUpgrade,
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    let live = app
        .sessions
        .get(&id)
        .ok_or_else(|| ApiError::not_found(format!("session {id} is not running")))?;
    // Subscribed before the upgrade finishes, so nothing said after the request is lost.
    let events = live.runtime.as_stream().map(|s| s.subscribe());
    let progress = live.subscribe_progress();
    Ok(ws
        .protocols([crate::auth::caller::WS_PROTOCOL])
        .on_upgrade(move |mut socket| async move {
            match events {
                Some(events) => relay(socket, events, progress).await,
                None => {
                    let _ = socket
                        .send(Message::Close(Some(CloseFrame {
                            code: NOT_IN_CHAT_MODE,
                            reason: "not in chat mode".into(),
                        })))
                        .await;
                }
            }
        }))
}

async fn relay(
    socket: WebSocket,
    events: broadcast::Receiver<StreamEvent>,
    progress: watch::Receiver<Progress>,
) {
    relay_with(socket, events, progress, || {}).await
}

/// `relay`, calling `on_turn` once per loop turn (a seam for tests).
async fn relay_with(
    mut socket: WebSocket,
    mut events: broadcast::Receiver<StreamEvent>,
    mut progress: watch::Receiver<Progress>,
    mut on_turn: impl FnMut(),
) {
    // The current state goes first, so a client that connects mid-turn is up to date.
    let first = json!({ "progress": &*progress.borrow_and_update() });
    if socket
        .send(Message::Text(first.to_string().into()))
        .await
        .is_err()
    {
        return;
    }
    let mut last_sent = Instant::now();
    // A change that came inside the window: the latest value goes out when it ends.
    let mut due: Option<Instant> = None;
    // False once the sender is gone: polling `changed()` again would return at once.
    let mut progress_open = true;
    loop {
        on_turn();
        tokio::select! {
            changed = progress.changed(), if progress_open => {
                if changed.is_err() {
                    // The sender is gone; the stream branch ends the relay.
                    progress_open = false;
                    due = None;
                    continue;
                }
                let at = last_sent + PROGRESS_WINDOW;
                if Instant::now() >= at {
                    if !send_progress(&mut socket, &mut progress).await {
                        return;
                    }
                    last_sent = Instant::now();
                    due = None;
                } else {
                    due.get_or_insert(at);
                }
            }
            _ = async { tokio::time::sleep_until(due.unwrap()).await }, if due.is_some() => {
                due = None;
                if !send_progress(&mut socket, &mut progress).await {
                    return;
                }
                last_sent = Instant::now();
            }
            event = events.recv() => {
                let text = match event {
                    Ok(StreamEvent::TextDelta { message, text }) => {
                        json!({ "message": message, "text": text })
                    }
                    Ok(StreamEvent::MessageDone { message, .. }) => {
                        json!({ "message": message, "done": true })
                    }
                    // Deltas were dropped: the client drops its partial text and reloads.
                    Err(RecvError::Lagged(_)) => json!({ "reset": true }),
                    Ok(StreamEvent::Exited { .. }) | Err(RecvError::Closed) => break,
                    Ok(_) => continue,
                };
                if socket.send(Message::Text(text.to_string().into())).await.is_err() {
                    return;
                }
            }
            msg = socket.recv() => match msg {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return,
                Some(Ok(_)) => {}
            },
        }
    }
    let _ = socket.send(Message::Close(None)).await;
}

/// Sends the latest progress; false when the client is gone.
async fn send_progress(socket: &mut WebSocket, progress: &mut watch::Receiver<Progress>) -> bool {
    let msg = json!({ "progress": &*progress.borrow_and_update() });
    socket
        .send(Message::Text(msg.to_string().into()))
        .await
        .is_ok()
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use delilah_agents::stream::StreamSession;
    use futures_util::StreamExt;
    use portable_pty::CommandBuilder;
    use tokio_tungstenite::tungstenite::Message as WsMessage;

    use crate::config::Config;
    use crate::state::AppState;
    use crate::store::Store;
    use crate::store_sessions::SessionKind;
    use delilah_agents::stream::StreamEvent;

    async fn serve() -> (AppState, String) {
        let config = Config {
            home: std::env::temp_dir().join(format!("delilah-live-{}", uuid::Uuid::new_v4())),
            addr: "127.0.0.1:0".parse().unwrap(),
            allow_file_protocol: false,
            notify: false,
            ui_origin: None,
            claude_bin: "claude".into(),
            agent_program: None,
            claude_projects: Config::scratch_projects(),
            ..Config::test_defaults()
        };
        let state = AppState::new(Store::in_memory().await.unwrap(), config);
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let app = crate::api::router(state.clone());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (state, format!("ws://{addr}"))
    }

    /// A chat-mode session "s-1" of PROJ-1 running the fake stream agent.
    fn insert_stream(state: &AppState) -> std::sync::Arc<StreamSession> {
        let script = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../delilah-agents/tests/fixtures/fake-claude-stream.sh"
        );
        let (session, _rx) = StreamSession::spawn(tokio::process::Command::new(script)).unwrap();
        let session = std::sync::Arc::new(session);
        state
            .sessions
            .insert("s-1", "PROJ-1", SessionKind::Claude, true, session.clone());
        session
    }

    async fn next_json(
        ws: &mut (
                 impl StreamExt<Item = Result<WsMessage, tokio_tungstenite::tungstenite::Error>> + Unpin
             ),
    ) -> serde_json::Value {
        let msg = tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .expect("a message")
            .unwrap()
            .unwrap();
        match msg {
            WsMessage::Text(t) => serde_json::from_str(t.as_str()).unwrap(),
            other => panic!("not a text message: {other:?}"),
        }
    }

    fn step(text: &str) -> impl FnOnce(&mut crate::progress::Progress) -> bool + '_ {
        move |p| {
            p.turn = Some(crate::progress::Turn {
                started_at: chrono::Utc::now(),
                by: "user",
                reason: None,
                step: Some(text.into()),
                last_signal_at: chrono::Utc::now(),
            });
            true
        }
    }

    /// A device on the live socket: `delilah.v1` selected, and what it sends is ignored.
    #[tokio::test]
    async fn a_device_gets_the_subprotocol_and_its_messages_are_ignored() {
        use futures_util::SinkExt;
        use tokio_tungstenite::tungstenite::client::IntoClientRequest;

        let (state, base) = serve().await;
        state.set_mobile_config(crate::auth::caller::MobileConfig {
            enabled: true,
            tailnet_host: Some("mac.tail1.ts.net".into()),
        });
        let (_, token) = state.devices.create("phone", "en").await.unwrap();
        insert_stream(&state);
        let mut req = format!("{base}/api/v1/sessions/s-1/live")
            .into_client_request()
            .unwrap();
        req.headers_mut()
            .insert("Host", "mac.tail1.ts.net".parse().unwrap());
        let (mut ws, res) = {
            let mut r = req.clone();
            r.headers_mut().insert(
                "Sec-WebSocket-Protocol",
                format!("delilah.v1, {token}").parse().unwrap(),
            );
            tokio_tungstenite::connect_async(r).await.unwrap()
        };
        assert_eq!(res.headers()["sec-websocket-protocol"], "delilah.v1");
        let err = tokio_tungstenite::connect_async(req).await.unwrap_err();
        assert!(err.to_string().contains("401"), "{err}");

        let first = next_json(&mut ws).await;
        assert!(first.get("progress").is_some());
        ws.send(WsMessage::Text(r#"{"text":"hello"}"#.into()))
            .await
            .unwrap();
        ws.send(WsMessage::Binary(b"hello\n".to_vec().into()))
            .await
            .unwrap();
        // Nothing comes back for it, and the socket stays open.
        assert!(
            tokio::time::timeout(Duration::from_millis(400), ws.next())
                .await
                .is_err(),
            "the socket answered an inbound message"
        );
    }

    #[tokio::test]
    async fn progress_is_sent_on_open_and_changes_are_coalesced_to_the_latest() {
        let (state, base) = serve().await;
        insert_stream(&state);
        let live = state.sessions.get("s-1").unwrap();
        let (mut ws, _) =
            tokio_tungstenite::connect_async(format!("{base}/api/v1/sessions/s-1/live"))
                .await
                .unwrap();
        let first = next_json(&mut ws).await;
        assert_eq!(first["progress"]["turn"], serde_json::Value::Null);

        // Inside the window of the first send: ten changes, one message with the last.
        for i in 0..10 {
            live.update_progress(step(&format!("paso {i}")));
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        let second = tokio::time::timeout(Duration::from_millis(600), next_json(&mut ws))
            .await
            .expect("a trailing send");
        assert_eq!(second["progress"]["turn"]["step"], "paso 9");
        assert!(
            tokio::time::timeout(Duration::from_millis(400), ws.next())
                .await
                .is_err(),
            "the ten changes made one message"
        );
    }

    #[tokio::test]
    async fn a_sub_agent_turn_sends_no_text_or_done() {
        let (state, base) = serve().await;
        // Reads one line, then prints only lines of a sub-agent.
        let body = concat!(
            "read -r line; ",
            r#"echo '{"type":"stream_event","parent_tool_use_id":"A","event":{"type":"message_start","message":{"id":"s1"}}}'; "#,
            r#"echo '{"type":"stream_event","parent_tool_use_id":"A","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"sub"}}}'; "#,
            r#"echo '{"type":"assistant","parent_tool_use_id":"A","message":{"id":"s1","content":[{"type":"text","text":"sub"}]}}'; "#,
            "sleep 3"
        );
        let mut cmd = tokio::process::Command::new("bash");
        cmd.args(["-c", body]);
        let (session, _rx) = StreamSession::spawn(cmd).unwrap();
        let session = std::sync::Arc::new(session);
        state
            .sessions
            .insert("s-1", "PROJ-1", SessionKind::Claude, true, session.clone());
        let (mut ws, _) =
            tokio_tungstenite::connect_async(format!("{base}/api/v1/sessions/s-1/live"))
                .await
                .unwrap();
        let _ = next_json(&mut ws).await; // the initial progress
        session.send_user("go").await.unwrap();
        while let Ok(Some(Ok(WsMessage::Text(t)))) =
            tokio::time::timeout(Duration::from_millis(700), ws.next()).await
        {
            let v: serde_json::Value = serde_json::from_str(t.as_str()).unwrap();
            assert!(v.get("message").is_none(), "{v}");
        }
    }

    #[tokio::test]
    async fn a_stream_session_relays_deltas_and_the_end_of_the_message() {
        let (state, base) = serve().await;
        let session = insert_stream(&state);
        let (mut ws, _) =
            tokio_tungstenite::connect_async(format!("{base}/api/v1/sessions/s-1/live"))
                .await
                .unwrap();
        assert!(next_json(&mut ws).await.get("progress").is_some());
        session.send_user("hola").await.unwrap();
        let first = next_json(&mut ws).await;
        let second = next_json(&mut ws).await;
        let done = next_json(&mut ws).await;
        assert_eq!(first["text"], "Hel");
        assert_eq!(second["text"], "lo");
        assert_eq!(first["message"], "msg_1");
        assert_eq!(second["message"], "msg_1");
        assert_eq!(
            done,
            serde_json::json!({ "message": "msg_1", "done": true })
        );
    }

    #[tokio::test]
    async fn nothing_is_replayed_to_a_late_client() {
        let (state, base) = serve().await;
        let session = insert_stream(&state);
        let mut events = session.subscribe();
        session.send_user("hola").await.unwrap();
        // The whole turn has been said before the client arrives.
        while !matches!(
            tokio::time::timeout(Duration::from_secs(5), events.recv())
                .await
                .unwrap()
                .unwrap(),
            delilah_agents::stream::StreamEvent::TurnResult { .. }
        ) {}
        let (mut ws, _) =
            tokio_tungstenite::connect_async(format!("{base}/api/v1/sessions/s-1/live"))
                .await
                .unwrap();
        // Only the current progress arrives on open.
        assert!(next_json(&mut ws).await.get("progress").is_some());
        assert!(
            tokio::time::timeout(Duration::from_millis(400), ws.next())
                .await
                .is_err(),
            "no message for a turn that is over"
        );
        // What comes next does arrive, as its own message.
        session.send_user("otra").await.unwrap();
        let next = next_json(&mut ws).await;
        assert_eq!(next["message"], "msg_2");
    }

    #[tokio::test]
    async fn a_terminal_session_closes_with_4409() {
        let (state, base) = serve().await;
        let mut cmd = CommandBuilder::new("bash");
        cmd.args(["--noprofile", "--norc", "-c", "sleep 5"]);
        state.sessions.insert(
            "s-1",
            "PROJ-1",
            SessionKind::Claude,
            true,
            delilah_agents::pty::PtySession::spawn(cmd, 80, 24, None).unwrap(),
        );
        let (mut ws, _) =
            tokio_tungstenite::connect_async(format!("{base}/api/v1/sessions/s-1/live"))
                .await
                .unwrap();
        let msg = tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        let WsMessage::Close(Some(frame)) = msg else {
            panic!("expected a close, got {msg:?}");
        };
        assert_eq!(u16::from(frame.code), 4409);
        assert_eq!(frame.reason.as_str(), "not in chat mode");
    }

    #[tokio::test]
    async fn an_unknown_session_is_a_404() {
        let (_, base) = serve().await;
        let err = tokio_tungstenite::connect_async(format!("{base}/api/v1/sessions/nope/live"))
            .await
            .unwrap_err();
        assert!(err.to_string().contains("404"), "{err}");
    }

    /// A dropped progress sender must not turn the relay into a busy loop, and the
    /// text keeps flowing.
    #[tokio::test]
    async fn relay_does_not_spin_when_progress_sender_is_dropped() {
        use std::sync::Arc;
        use std::sync::atomic::{AtomicUsize, Ordering};

        let turns = Arc::new(AtomicUsize::new(0));
        let (tx, _) = tokio::sync::broadcast::channel::<StreamEvent>(16);
        let (ptx, prx) = tokio::sync::watch::channel(crate::progress::Progress::default());
        drop(ptx);
        let (events, counter) = (tx.subscribe(), turns.clone());
        let slot = Arc::new(std::sync::Mutex::new(Some((events, prx))));
        let app = axum::Router::new().route(
            "/",
            axum::routing::get(move |ws: axum::extract::WebSocketUpgrade| async move {
                let (events, prx) = slot.lock().unwrap().take().unwrap();
                ws.on_upgrade(move |socket| async move {
                    super::relay_with(socket, events, prx, move || {
                        counter.fetch_add(1, Ordering::SeqCst);
                    })
                    .await
                })
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let (mut ws, _) = tokio_tungstenite::connect_async(format!("ws://{addr}/"))
            .await
            .unwrap();
        let first = next_json(&mut ws).await;
        assert!(first.get("progress").is_some());

        tokio::time::sleep(Duration::from_millis(200)).await;
        tx.send(StreamEvent::TextDelta {
            message: "m1".into(),
            text: "hi".into(),
        })
        .unwrap();
        let got = next_json(&mut ws).await;
        assert_eq!(got["text"], "hi");
        let n = turns.load(Ordering::SeqCst);
        assert!(n < 20, "relay spun: {n} loop turns");
    }
}
