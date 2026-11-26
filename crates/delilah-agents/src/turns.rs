//! A runtime for agents that run one process per turn (Antigravity). Stub: WP-08 fills
//! it in (process group, events channel, log tee, turn deadline).

use std::io;
use std::sync::atomic::{AtomicBool, Ordering};

use tokio::sync::Notify;

#[derive(Default)]
pub struct TurnSession {
    killed: AtomicBool,
    done: Notify,
}

impl TurnSession {
    pub fn new() -> Self {
        Self::default()
    }

    /// Not supported yet: no turn process is started.
    pub async fn send_prompt(&self, _text: &str) -> io::Result<()> {
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "turn sessions cannot run a prompt yet",
        ))
    }

    /// Nothing runs between turns, so there is nothing to interrupt.
    pub async fn stop(&self) -> io::Result<()> {
        Ok(())
    }

    pub fn kill(&self) {
        self.killed.store(true, Ordering::SeqCst);
        self.done.notify_waiters();
    }

    pub fn has_exited(&self) -> bool {
        self.killed.load(Ordering::SeqCst)
    }

    /// Resolves once the session has been killed.
    pub async fn wait(&self) {
        loop {
            let notified = self.done.notified();
            if self.has_exited() {
                return;
            }
            notified.await;
        }
    }
}
