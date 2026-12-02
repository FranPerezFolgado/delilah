//! A runtime for agents that run one process per turn (Antigravity). Each `send_prompt`
//! spawns the CLI in its own process group, forwards what it prints as `AgentEvent`s,
//! tees the raw output to log files and enforces the turn deadline. Between turns nothing
//! runs.

use std::fs::{File, OpenOptions};
use std::io::{self, Write};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Child;
use tokio::sync::{Notify, mpsc};
use tokio::time::{Instant, sleep_until, timeout};

use crate::antigravity::{TurnLaunch, classify_failure, parse_line, turn_command};
use crate::events::{AgentEvent, FailureKind};

/// How long agy gets to exit by itself after its `result` before the group is killed.
const EXIT_AFTER_RESULT: Duration = Duration::from_secs(2);
/// Stderr kept for classifying a failure.
const STDERR_CAP: usize = 16 * 1024;

/// Where the raw output of a session is teed (appended, turn after turn).
#[derive(Debug, Clone)]
pub struct TurnLogs {
    /// stdout, the stream-json (`<id>.agy.jsonl`).
    pub stdout: PathBuf,
    /// stderr (`<id>.stderr`).
    pub stderr: PathBuf,
}

struct Active {
    id: u64,
    pgid: i32,
    stopping: bool,
}

struct Inner {
    launch: TurnLaunch,
    logs: Option<TurnLogs>,
    events: mpsc::UnboundedSender<AgentEvent>,
    state: Mutex<State>,
    next_id: AtomicU64,
    killed: AtomicBool,
    done: Notify,
}

struct State {
    conversation: Option<String>,
    active: Option<Active>,
    events_rx: Option<mpsc::UnboundedReceiver<AgentEvent>>,
}

pub struct TurnSession {
    inner: Arc<Inner>,
}

/// Signals a whole process group (the workspace forbids `unsafe`, so no `kill(2)`).
fn signal_group(pgid: i32, sig: &str) {
    if pgid <= 0 {
        return;
    }
    let _ = std::process::Command::new("/bin/kill")
        .arg(format!("-{sig}"))
        .arg("--")
        .arg(format!("-{pgid}"))
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

fn open_log(path: &PathBuf) -> Option<File> {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    use std::os::unix::fs::OpenOptionsExt;
    // Raw agent output can carry secrets: owner-only.
    OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(path)
        .ok()
}

impl TurnSession {
    pub fn new(launch: TurnLaunch, logs: Option<TurnLogs>) -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        Self {
            inner: Arc::new(Inner {
                state: Mutex::new(State {
                    conversation: launch.conversation.clone(),
                    active: None,
                    events_rx: Some(rx),
                }),
                launch,
                logs,
                events: tx,
                next_id: AtomicU64::new(1),
                killed: AtomicBool::new(false),
                done: Notify::new(),
            }),
        }
    }

    /// The events of every turn, in order. Only the first caller gets the receiver.
    pub fn take_events(&self) -> Option<mpsc::UnboundedReceiver<AgentEvent>> {
        self.inner.state.lock().unwrap().events_rx.take()
    }

    /// The conversation id agy reported, to resume with.
    pub fn conversation(&self) -> Option<String> {
        self.inner.state.lock().unwrap().conversation.clone()
    }

    /// Starts a turn: spawns the CLI with `text`. Fails if it can't be spawned or a
    /// turn is already running.
    pub async fn send_prompt(&self, text: &str) -> io::Result<()> {
        let inner = &self.inner;
        if inner.killed.load(Ordering::SeqCst) {
            return Err(io::Error::other("the session was killed"));
        }
        let mut st = inner.state.lock().unwrap();
        if st.active.is_some() {
            return Err(io::Error::other("a turn is already running"));
        }
        let mut launch = inner.launch.clone();
        launch.conversation = st.conversation.clone();
        let mut cmd = turn_command(&launch, text);
        cmd.process_group(0)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = cmd.spawn()?;
        let pgid = child.id().unwrap_or(0) as i32;
        let id = inner.next_id.fetch_add(1, Ordering::SeqCst);
        st.active = Some(Active {
            id,
            pgid,
            stopping: false,
        });
        drop(st);
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let deadline = launch.turn_limit.map(|d| Instant::now() + d);
        let inner = inner.clone();
        tokio::spawn(async move {
            run_turn(&inner, id, pgid, child, stdout, stderr, deadline).await;
            inner.state.lock().unwrap().active = None;
            inner.done.notify_waiters();
        });
        Ok(())
    }

    /// Interrupts the running turn: SIGINT, then SIGKILL after the grace period.
    /// Nothing runs between turns, so then it does nothing.
    pub async fn stop(&self) -> io::Result<()> {
        let (id, pgid) = {
            let mut st = self.inner.state.lock().unwrap();
            let Some(a) = st.active.as_mut() else {
                return Ok(());
            };
            a.stopping = true;
            (a.id, a.pgid)
        };
        signal_group(pgid, "INT");
        let inner = self.inner.clone();
        tokio::spawn(async move {
            tokio::time::sleep(inner.launch.stop_grace).await;
            let still = inner.state.lock().unwrap().active.as_ref().map(|a| a.id) == Some(id);
            if still {
                signal_group(pgid, "KILL");
            }
        });
        Ok(())
    }

    /// Kills the running turn, if any; the session takes no more prompts.
    pub fn kill(&self) {
        self.inner.killed.store(true, Ordering::SeqCst);
        if let Some(a) = self.inner.state.lock().unwrap().active.as_ref() {
            signal_group(a.pgid, "KILL");
        }
        self.inner.done.notify_waiters();
    }

    /// Killed, and the turn process (if there was one) has really exited.
    pub fn has_exited(&self) -> bool {
        self.inner.killed.load(Ordering::SeqCst)
            && self.inner.state.lock().unwrap().active.is_none()
    }

    /// Resolves once the session was killed and its process is gone.
    pub async fn wait(&self) {
        loop {
            let notified = self.inner.done.notified();
            if self.has_exited() {
                return;
            }
            notified.await;
        }
    }
}

fn is_stopping(inner: &Inner, id: u64) -> bool {
    inner
        .state
        .lock()
        .unwrap()
        .active
        .as_ref()
        .is_some_and(|a| a.id == id && a.stopping)
}

async fn run_turn(
    inner: &Inner,
    id: u64,
    pgid: i32,
    mut child: Child,
    stdout: Option<tokio::process::ChildStdout>,
    stderr: Option<tokio::process::ChildStderr>,
    deadline: Option<Instant>,
) {
    let send = |e: AgentEvent| {
        let _ = inner.events.send(e);
    };
    let err_log = inner.logs.as_ref().and_then(|l| open_log(&l.stderr));
    let err_task = tokio::spawn(async move {
        let mut text = String::new();
        let mut log = err_log;
        if let Some(stderr) = stderr {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(f) = log.as_mut() {
                    let _ = writeln!(f, "{line}");
                }
                if text.len() < STDERR_CAP {
                    text.push_str(&line);
                    text.push('\n');
                }
            }
        }
        text
    });

    let mut log = inner.logs.as_ref().and_then(|l| open_log(&l.stdout));
    let mut result: Option<serde_json::Value> = None;
    let mut timed_out = false;
    if let Some(stdout) = stdout {
        let mut lines = BufReader::new(stdout).lines();
        loop {
            let next = match deadline {
                Some(d) => tokio::select! {
                    r = lines.next_line() => r,
                    _ = sleep_until(d) => { timed_out = true; break; }
                },
                None => lines.next_line().await,
            };
            let Ok(Some(line)) = next else { break };
            if let Some(f) = log.as_mut() {
                let _ = writeln!(f, "{line}");
            }
            let is_result = serde_json::from_str::<serde_json::Value>(&line)
                .ok()
                .filter(|v| v["event"] == "result")
                .map(|v| result = Some(v["result"].clone()))
                .is_some();
            for ev in parse_line(&line) {
                match ev {
                    AgentEvent::SessionStarted { ref conversation } => {
                        inner.state.lock().unwrap().conversation = Some(conversation.clone());
                        send(ev);
                    }
                    // The terminal event is decided below: a stop or the deadline
                    // changes what a failed result means.
                    AgentEvent::TurnEnded | AgentEvent::TurnFailed { .. } => {}
                    other => send(other),
                }
            }
            if is_result {
                break;
            }
        }
    }

    // agy may not exit after its result: give it a moment, then kill the group.
    let lingers = result.is_some() && timeout(EXIT_AFTER_RESULT, child.wait()).await.is_err();
    if timed_out || lingers {
        signal_group(pgid, "KILL");
    }
    let status = child.wait().await.ok();
    // Anything the process left behind holding the pipes goes too.
    signal_group(pgid, "KILL");
    let stderr_text = timeout(Duration::from_secs(2), err_task)
        .await
        .ok()
        .and_then(Result::ok)
        .unwrap_or_default();

    let stopped = is_stopping(inner, id) || inner.killed.load(Ordering::SeqCst);
    let ok = result.as_ref().is_some_and(|r| r["status"] == "SUCCESS");
    let terminal = if timed_out {
        AgentEvent::TurnFailed {
            reason: FailureKind::TimedOut,
        }
    } else if ok && !stopped {
        AgentEvent::TurnEnded
    } else if stopped {
        AgentEvent::TurnFailed {
            reason: FailureKind::Interrupted,
        }
    } else {
        AgentEvent::TurnFailed {
            reason: classify_failure(status.and_then(|s| s.code()), &stderr_text, result.as_ref()),
        }
    };
    send(terminal);
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::PermissionsExt;
    use std::path::Path;

    use super::*;

    /// A shell script standing in for agy: the scenario is the first word of the prompt.
    const FAKE: &str = r##"#!/bin/sh
prompt="$2"
init='{"event":"init","conversation_id":"conv-1"}'
delta='{"event":"step_update","step_update":{"step_type":"agent_response","state":"ACTIVE","text_delta":"hi"}}'
res='{"event":"result","result":{"status":"SUCCESS","response":"hi"}}'
echo "$@" >> "$FAKE_DIR/argv"
case "$prompt" in
  ok) echo "$init"; echo "$delta"; echo "$res" ;;
  slow) echo "$init"; sleep 1; echo "$delta"; sleep 1; echo "$res" ;;
  crash) echo "$init"; echo "boom" >&2; exit 1 ;;
  hang) echo "$init"; sleep 30 ;;
  linger) echo "$init"; echo "$res"; sleep 30 ;;
  interruptible) trap 'echo "{\"event\":\"result\",\"result\":{\"status\":\"ERROR\",\"error\":\"interrupted\"}}"; exit 1' INT
    echo "$init"; sleep 30 & wait ;;
  stubborn) trap '' INT; echo "$init"; while true; do sleep 1; done ;;
esac
"##;

    fn fake(dir: &Path) -> PathBuf {
        let p = dir.join("agy");
        std::fs::write(&p, FAKE).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }

    fn session(dir: &Path, tweak: impl FnOnce(&mut TurnLaunch)) -> TurnSession {
        let mut l = TurnLaunch::new(fake(dir), dir);
        l.env = vec![
            ("PATH".into(), std::env::var_os("PATH").unwrap()),
            ("FAKE_DIR".into(), dir.into()),
        ];
        l.stop_grace = Duration::from_millis(300);
        tweak(&mut l);
        let logs = TurnLogs {
            stdout: dir.join("logs/s.agy.jsonl"),
            stderr: dir.join("logs/s.stderr"),
        };
        TurnSession::new(l, Some(logs))
    }

    async fn until_terminal(rx: &mut mpsc::UnboundedReceiver<AgentEvent>) -> Vec<AgentEvent> {
        let mut out = Vec::new();
        loop {
            let ev = timeout(Duration::from_secs(10), rx.recv())
                .await
                .expect("no terminal event")
                .expect("channel closed");
            let end = matches!(ev, AgentEvent::TurnEnded | AgentEvent::TurnFailed { .. });
            out.push(ev);
            if end {
                return out;
            }
        }
    }

    #[tokio::test]
    async fn one_process_per_turn_with_events_in_order_and_the_conversation_resumed() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        assert!(s.take_events().is_none());
        s.send_prompt("ok").await.unwrap();
        let ev = until_terminal(&mut rx).await;
        assert_eq!(
            ev,
            vec![
                AgentEvent::SessionStarted {
                    conversation: "conv-1".into()
                },
                AgentEvent::TurnStarted,
                AgentEvent::TextDelta("hi".into()),
                AgentEvent::TurnEnded,
            ]
        );
        assert_eq!(s.conversation().as_deref(), Some("conv-1"));
        // wait for the turn task to clear the active turn
        for _ in 0..50 {
            if s.send_prompt("ok").await.is_ok() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        until_terminal(&mut rx).await;
        let argv = std::fs::read_to_string(dir.path().join("argv")).unwrap();
        let runs: Vec<_> = argv.lines().collect();
        assert_eq!(runs.len(), 2);
        assert!(!runs[0].contains("--conversation"));
        assert!(runs[1].contains("--conversation conv-1"));
        assert!(runs[1].contains("--sandbox"));
    }

    #[tokio::test]
    async fn raw_output_is_teed_to_the_logs() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        s.send_prompt("crash").await.unwrap();
        until_terminal(&mut rx).await;
        let out = std::fs::read_to_string(dir.path().join("logs/s.agy.jsonl")).unwrap();
        assert!(out.contains(r#""conversation_id":"conv-1""#));
        let err = std::fs::read_to_string(dir.path().join("logs/s.stderr")).unwrap();
        assert!(err.contains("boom"));
        for log in ["logs/s.agy.jsonl", "logs/s.stderr"] {
            let mode = std::fs::metadata(dir.path().join(log))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600, "{log}");
        }
    }

    #[tokio::test]
    async fn an_exit_without_result_is_a_crash() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        s.send_prompt("crash").await.unwrap();
        let ev = until_terminal(&mut rx).await;
        assert_eq!(
            ev.last(),
            Some(&AgentEvent::TurnFailed {
                reason: FailureKind::Crashed
            })
        );
    }

    #[tokio::test]
    async fn the_deadline_kills_a_hung_turn() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |l| {
            l.turn_limit = Some(Duration::from_millis(500))
        });
        let mut rx = s.take_events().unwrap();
        let t = std::time::Instant::now();
        s.send_prompt("hang").await.unwrap();
        let ev = until_terminal(&mut rx).await;
        assert!(t.elapsed() < Duration::from_secs(8));
        assert_eq!(
            ev.last(),
            Some(&AgentEvent::TurnFailed {
                reason: FailureKind::TimedOut
            })
        );
    }

    #[tokio::test]
    async fn a_process_that_lingers_after_the_result_is_killed() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        s.send_prompt("linger").await.unwrap();
        let ev = until_terminal(&mut rx).await;
        assert_eq!(ev.last(), Some(&AgentEvent::TurnEnded));
    }

    #[tokio::test]
    async fn stop_sends_sigint_and_the_turn_is_interrupted() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        s.send_prompt("interruptible").await.unwrap();
        assert!(matches!(
            rx.recv().await,
            Some(AgentEvent::SessionStarted { .. })
        ));
        s.stop().await.unwrap();
        let ev = until_terminal(&mut rx).await;
        assert_eq!(
            ev.last(),
            Some(&AgentEvent::TurnFailed {
                reason: FailureKind::Interrupted
            })
        );
    }

    #[tokio::test]
    async fn stop_escalates_to_sigkill_when_sigint_is_ignored() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        s.send_prompt("stubborn").await.unwrap();
        assert!(matches!(
            rx.recv().await,
            Some(AgentEvent::SessionStarted { .. })
        ));
        s.stop().await.unwrap();
        let ev = until_terminal(&mut rx).await;
        assert_eq!(
            ev.last(),
            Some(&AgentEvent::TurnFailed {
                reason: FailureKind::Interrupted
            })
        );
    }

    #[tokio::test]
    async fn each_text_delta_arrives_within_a_second_of_being_written() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        s.send_prompt("slow").await.unwrap();
        // the fake sleeps 1 s before the delta and 1 s more before the result: the
        // delta must be there well before the result.
        let mut delta_at = None;
        let start = std::time::Instant::now();
        loop {
            let ev = timeout(Duration::from_secs(10), rx.recv())
                .await
                .unwrap()
                .unwrap();
            match ev {
                AgentEvent::TextDelta(_) => delta_at = Some(start.elapsed()),
                AgentEvent::TurnEnded => break,
                _ => {}
            }
        }
        let end = start.elapsed();
        let delta_at = delta_at.unwrap();
        assert!(
            end - delta_at > Duration::from_millis(700),
            "{delta_at:?} {end:?}"
        );
    }

    #[tokio::test]
    async fn kill_ends_the_turn_and_wait_resolves_on_the_real_exit() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        let mut rx = s.take_events().unwrap();
        assert!(!s.has_exited());
        s.send_prompt("hang").await.unwrap();
        assert!(matches!(
            rx.recv().await,
            Some(AgentEvent::SessionStarted { .. })
        ));
        s.kill();
        timeout(Duration::from_secs(10), s.wait()).await.unwrap();
        assert!(s.has_exited());
        assert!(s.send_prompt("ok").await.is_err());
    }

    #[tokio::test]
    async fn a_second_prompt_while_a_turn_runs_is_refused_and_a_missing_binary_errors() {
        let dir = tempfile::tempdir().unwrap();
        let s = session(dir.path(), |_| {});
        s.send_prompt("hang").await.unwrap();
        assert!(s.send_prompt("ok").await.is_err());
        s.kill();
        let missing = TurnSession::new(TurnLaunch::new(dir.path().join("nope"), dir.path()), None);
        assert!(missing.send_prompt("ok").await.is_err());
    }
}
