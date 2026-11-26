//! What each agent can do. The daemon branches on `AgentKind`; there is no shared trait yet.

use delilah_core::AgentKind;

use crate::events::Capabilities;

pub fn capabilities(kind: AgentKind) -> Capabilities {
    match kind {
        AgentKind::Claude => Capabilities {
            terminal: true,
            hooks: true,
            questions: true,
            permission_answers: true,
            usage_windows: true,
        },
        AgentKind::Antigravity => Capabilities {
            terminal: false,
            hooks: false,
            questions: false,
            permission_answers: false,
            usage_windows: false,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_has_everything() {
        let c = capabilities(AgentKind::Claude);
        assert!(c.terminal && c.hooks && c.questions && c.permission_answers && c.usage_windows);
    }

    #[test]
    fn antigravity_has_nothing() {
        let c = capabilities(AgentKind::Antigravity);
        assert!(!(c.terminal || c.hooks || c.questions || c.permission_answers || c.usage_windows));
    }
}
