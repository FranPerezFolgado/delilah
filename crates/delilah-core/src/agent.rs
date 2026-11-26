//! Which coding agent runs a task, and per-phase overrides.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

/// A coding agent Delilah can drive. Missing (NULL) means Claude.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentKind {
    #[default]
    Claude,
    Antigravity,
}

impl AgentKind {
    pub const ALL: [Self; 2] = [Self::Claude, Self::Antigravity];

    pub fn name(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Antigravity => "antigravity",
        }
    }
}

impl fmt::Display for AgentKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.name())
    }
}

/// The text is not a known agent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnknownAgent(pub String);

impl fmt::Display for UnknownAgent {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "unknown agent '{}'", self.0)
    }
}

impl std::error::Error for UnknownAgent {}

impl FromStr for AgentKind {
    type Err = UnknownAgent;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Self::ALL
            .into_iter()
            .find(|k| k.name() == s)
            .ok_or_else(|| UnknownAgent(s.to_string()))
    }
}

/// The agent of each phase; a phase without an entry uses the task's agent.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PhaseAgents {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<AgentKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub implement: Option<AgentKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub review: Option<AgentKind>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kind_serializes_kebab_case() {
        assert_eq!(
            serde_json::to_string(&AgentKind::Claude).unwrap(),
            "\"claude\""
        );
        assert_eq!(
            serde_json::to_string(&AgentKind::Antigravity).unwrap(),
            "\"antigravity\""
        );
        let k: AgentKind = serde_json::from_str("\"antigravity\"").unwrap();
        assert_eq!(k, AgentKind::Antigravity);
        assert!(serde_json::from_str::<AgentKind>("\"codex\"").is_err());
    }

    #[test]
    fn kind_from_str_rejects_unknown() {
        assert_eq!("claude".parse(), Ok(AgentKind::Claude));
        assert_eq!("antigravity".parse(), Ok(AgentKind::Antigravity));
        assert!("Claude".parse::<AgentKind>().is_err());
        assert!("".parse::<AgentKind>().is_err());
        assert_eq!(AgentKind::Antigravity.to_string(), "antigravity");
        assert_eq!(AgentKind::default(), AgentKind::Claude);
    }

    #[test]
    fn phase_agents_roundtrip_and_partial() {
        let p: PhaseAgents = serde_json::from_str(r#"{"plan":"antigravity"}"#).unwrap();
        assert_eq!(p.plan, Some(AgentKind::Antigravity));
        assert_eq!(p.implement, None);
        assert_eq!(
            serde_json::to_string(&p).unwrap(),
            r#"{"plan":"antigravity"}"#
        );
        assert_eq!(PhaseAgents::default(), serde_json::from_str("{}").unwrap());
        assert!(serde_json::from_str::<PhaseAgents>(r#"{"ship":"claude"}"#).is_err());
    }
}
