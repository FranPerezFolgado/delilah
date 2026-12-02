## WP-03 — done
Tasks:    T009 ✓, T010 ✓, T011 ✓
Files:    agents/events.rs (new: Signal moved, AgentEvent, FailureKind, Capabilities + tests); agents/claude.rs (Signal replaced by `pub use crate::events::Signal`); agents/provider.rs (new: capabilities(kind) + tests); agents/lib.rs (mods + re-exports); core/agent.rs (new: AgentKind, UnknownAgent, PhaseAgents + tests); core/lib.rs (mod + re-export)
Tests:    events (2), provider (2), core agent (3); cargo test --workspace: all pass
Notes:    AgentKind serde kebab-case, FromStr (Err=UnknownAgent), Display, Default=Claude. PhaseAgents skips None on serialize, deny_unknown_fields. AgentEvent shapes inferred from research D2 (Usage{tokens:u64}, Background split into BackgroundStarted/Ended, TextDelta(String)).
