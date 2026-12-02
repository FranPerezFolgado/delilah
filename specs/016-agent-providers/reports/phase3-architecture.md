# Phase 3 architecture review (815a8d0..b1a6b37)

Verdict: no CRITICAL or HIGH findings. Shape matches plan.md and contracts/provider.md (no shared trait, branch on AgentKind, capabilities flags, Runtime::Turns as a third variant).

Checked and fine
- Signal moved to delilah-agents/src/events.rs, re-exported from claude.rs (`pub use crate::events::Signal`), so existing callers keep compiling. No cycle: events.rs does not depend on claude.rs.
- AgentKind/PhaseAgents live in delilah-core (pure, no I/O); delilah-agents re-exports them. Dependency direction stays core <- agents <- daemon.
- Runtime::Turns: every match arm in runtime.rs was extended; as_pty/as_stream return None. Stub returns Unsupported from send_prompt, so no silent success.
- SessionRecord.agent is #[serde(skip)] and SessionView.agent is never null, so the flatten does not produce a duplicate key.
- Missing agent = Claude is applied in one place per layer (NULL column, Option fields, `unwrap_or`).

[MEDIUM] crates/delilah-daemon/src/store.rs (2332 lines), api.rs (2713 lines)
Problem: Both already-large files grew again (store +129, api +46); agent/provider persistence adds to a module past a reasonable size.
Fix: Put the agent/phase_agents/agent_model persistence in store_sessions.rs or a new store_agents.rs, as was done for sessions; do not split in this phase.

[LOW] crates/delilah-agents/src/events.rs:70 vs provider.rs
Problem: `Capabilities` is defined in events.rs but `capabilities()` in provider.rs; the type and its only constructor are in different modules.
Fix: Move `Capabilities` into provider.rs (keep the re-export in lib.rs).

[LOW] crates/delilah-agents/src/events.rs
Problem: `Capabilities` has five public bool fields and no consumer yet; the flow's "check a flag" rule is not enforced anywhere and the struct is construct-by-literal, so adding a field breaks every constructor (only provider.rs today).
Fix: Acceptable now; keep construction confined to provider.rs and add consumers in the WP that needs each flag (YAGNI on unused flags such as usage_windows).

[LOW] crates/delilah-core/src/task.rs
Problem: Task gains three parallel Option fields (agent, phase_agents, agent_model) with the "None means Claude" rule duplicated at each reader (`unwrap_or(AgentKind::Claude)`).
Fix: Add `Task::agent_kind()` and `SessionRecord::agent_kind()` helpers so the default lives in one place; relevant before more callers appear in WP-08+.

[LOW] crates/delilah-agents/src/turns.rs
Problem: `wait()` resolves only after `kill()`; once WP-08 lets a turn process end by itself, has_exited semantics (killed vs process finished) must change or callers will hang.
Fix: Track process exit, not only kill, when WP-08 fills it in; note this in WP-08.
