//! Agent-neutral events: what a hook means (`Signal`) and what a non-Claude agent's stream says
//! (`AgentEvent`), plus what each agent can do (`Capabilities`).

use chrono::{DateTime, Utc};
use serde_json::Value;

/// What a hook payload means for the task.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Signal {
    SessionStarted,
    /// The user (or Delilah) sent a prompt: the agent is working again.
    PromptSubmitted,
    /// A tool just ran: the agent is working (e.g. after the user approved it).
    Working,
    /// The agent is blocked on the user: a permission prompt or an idle notification.
    NeedsUser,
    /// The turn ended normally and the agent waits for the next message.
    TurnEnded,
    /// The turn ended on an API error, such as a usage limit.
    TurnFailed,
    SessionEnded,
    Other,
}

/// Why a turn failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FailureKind {
    /// The agent is not logged in.
    NeedsLogin,
    /// The usage quota is spent; `resets_at` is when it comes back, if known.
    QuotaExhausted {
        resets_at: Option<DateTime<Utc>>,
    },
    TimedOut,
    Crashed,
    /// Delilah (or the user) stopped the turn.
    Interrupted,
    Other,
}

/// One thing a non-Claude agent's stream reported.
#[derive(Debug, Clone, PartialEq)]
pub enum AgentEvent {
    SessionStarted {
        conversation: String,
    },
    /// Delilah sent a prompt: the agent is working.
    TurnStarted,
    TextDelta(String),
    ToolStarted {
        name: String,
        input: Value,
    },
    ToolDone,
    CodeEdited,
    PermissionRequested,
    QuestionAsked,
    BackgroundStarted,
    BackgroundEnded,
    Usage {
        tokens: u64,
    },
    LimitHit {
        resets_at: Option<DateTime<Utc>>,
    },
    TurnEnded,
    TurnFailed {
        reason: FailureKind,
    },
}

/// What an agent offers; the flow checks a flag before relying on it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Capabilities {
    pub terminal: bool,
    pub hooks: bool,
    pub questions: bool,
    pub permission_answers: bool,
    pub usage_windows: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_compare_and_carry_data() {
        let a = AgentEvent::ToolStarted {
            name: "edit".into(),
            input: serde_json::json!({"path": "a.rs"}),
        };
        assert_eq!(a.clone(), a);
        assert_ne!(a, AgentEvent::ToolDone);
        let q = FailureKind::QuotaExhausted { resets_at: None };
        assert_ne!(q, FailureKind::Other);
        assert_eq!(
            AgentEvent::TurnFailed {
                reason: FailureKind::NeedsLogin
            },
            AgentEvent::TurnFailed {
                reason: FailureKind::NeedsLogin
            }
        );
    }

    #[test]
    fn signal_is_reexported_from_claude() {
        assert_eq!(crate::claude::Signal::TurnEnded, Signal::TurnEnded);
    }
}
