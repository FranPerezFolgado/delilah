# T065 Architecture review: 016-agent-providers

Verdict: no CRITICAL, no HIGH. Shape is sound; findings are structural debt, not blockers.

Checked: delilah-core (AgentKind), delilah-agents (antigravity, turns, events, provider, Runtime::Turns),
daemon (providers, agent_events, conversation_stored, sessions, run, api, store, preferences, models,
runtime_api, conversation), the Claude golden tests.

## Good
- Dependency direction is clean: core <- agents <- daemon. delilah-agents has no daemon dependency and
  adds no new deps. `AgentEvent` / `Capabilities` live in agents and the daemon only maps them.
- Agent-specific daemon code is concentrated in `providers.rs` (detect, check, resolve, launch) and
  `agent_events.rs` (pump). `Runtime` gains one variant and every match is exhaustive.
- The Claude path is pinned before the refactor: `claude_command_lines_per_session_kind`,
  `each_claude_hook_keeps_its_effect`, `golden_limit_resume_prompt`. `session_agent` returns Claude for
  unset/NULL, project, idea and shell sessions, so existing rows behave as before. Migration 0028 is additive.
- `provider.rs` says "no shared trait yet": a match on `AgentKind` is the right size for two agents (YAGNI respected).

## MEDIUM
[MEDIUM] crates/delilah-daemon/src/run.rs:1752 (also sessions.rs:645, :673)
Problem: raw `sqlx::query` on `app.store.pool` in run.rs and sessions.rs (UPDATE sessions SET agent / is_primary /
closed) bypasses the Store layer, which owns SQL. `Store.pool` is `pub(crate)` just for this, so session persistence
now lives in three modules.
Fix: add `Store::set_session_agent(id, agent)`, `demote_primary(task)` and `reopen_primary(id, task)` in
store_sessions.rs and call those. Then `pool` can go back to private.

[MEDIUM] crates/delilah-daemon/src/run.rs (5652 lines, +449 here; was 5210) and sessions.rs (1324; was 542)
Problem: run.rs keeps growing, and sessions.rs went from a live-state registry to registry + `change_agent`
HTTP handler + `recover_interrupted_agy` + ~600 lines of tests. `change_agent` (spawn rollback, DB edits, prompt
building) is orchestration, not session state. store.rs is 2354 (+137), api.rs 2980 (+315).
Fix: move `change_agent`, `ChangeAgentRequest` and `recover_interrupted_agy` into `providers.rs` or a new
`agent_switch.rs`. Split the new `spawn_session` per-agent branch (launch-building, `agy_events` pump wiring) out of
run.rs into providers.rs. The Claude command-line goldens already protect that move.

[MEDIUM] crates/delilah-daemon/src/agent_events.rs:63 (`hook_for`)
Problem: Antigravity events are converted to Claude-shaped hook JSON and pushed through `hooks::apply_signal`. That
reuses the state machine but ties the shared state machine to Claude's hook vocabulary. Any change to a hook
payload shape now breaks the agy path silently (there is no type check).
Fix: acceptable for now (decision D-?); say so in docs/decisions.md. If a third agent appears, make `apply_signal`
take a neutral `Signal + fields` struct, with the Claude hook JSON as one producer.

## LOW
[LOW] daemon: scattered `== AgentKind::Antigravity` checks (runtime_api.rs:103, models.rs:84, conversation.rs:305,
sessions.rs:440, run.rs session kind) instead of asking `capabilities(kind)`.
Problem: capability flags exist (`terminal`, etc.) but call sites test the agent name, so the seam is half-used.
Fix: use `provider::capabilities(agent).terminal` in runtime_api.rs and run.rs. Keep name checks only for
model/transcript, which are not capabilities.

[LOW] preferences.rs:13 and sessions.rs:493: the list of valid agents is hardcoded as strings
("claude" | "antigravity", error text "use \"claude\" or \"antigravity\"").
Fix: parse with `AgentKind::from_str` and build the message from `AgentKind::ALL`.

[LOW] run.rs `spawn_session`: `first: Option<(String, Option<StreamStart>)>` encodes "no first word" as None, and
`resume` is rebound by `match agent` (`claude_resume` vs `resume`). Both work but are implicit.
Fix: a small enum `FirstWord { Await(StreamStart), Fire }`, and name the Claude-only resume check
`claude_transcript_exists`.

[LOW] run.rs: the tests `spawn_session` rollback expectation was changed (`agent: Some(Claude)` instead of None).
Fix: none needed; this is a deliberate effect of storing the resolved agent once. Mention in docs/status.md that
old rows get their agent filled on first spawn.

## Contracts
HTTP/CLI contracts (`agent`, `agent_model` on task start, `/tasks/{key}/agent`, preferences) belong to
contract-reviewer; not assessed here beyond noting `Option<Option<AgentKind>>` in the start request (api shape:
absent / null / value), which needs an api.ts test.
