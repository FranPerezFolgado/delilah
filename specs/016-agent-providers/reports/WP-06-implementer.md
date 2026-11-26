## WP-06 — blocked (partly out of scope)
Tasks:    T015 ✓ (but see Notes 1), T016 partial: task payload + api.ts + contract test ✓; session payload ✗ (out of scope)
Files:
- crates/delilah-daemon/src/config.rs — `agy_bin` (DELILAH_AGY_BIN, default `agy`), `agy_bin_from`, test_defaults, test
- crates/delilah-daemon/src/api.rs — `TaskDto` now has a manual Serialize: `agent` always present ("claude" for NULL), `phase_agents`/`agent_model` when set, no duplicate keys; test `task_payload_always_carries_agent`
- app/src/api.ts — `AgentKind`, `PhaseAgents`; `Task` and `Session` get `agent?`, `phase_agents?`, `agent_model?` (`agent` optional in TS so ~15 other test files with literal Tasks/Sessions still compile)
- app/src/fixtures/agent-payloads.json — new fixture (task, task_default, session)
- app/src/api.test.ts — test "agent payloads" casting the fixture to Task/Session
Tests:    `cargo test -p delilah-daemon --lib`: 1184 pass. `cd app && npx tsc --noEmit` clean; `npx vitest related --run src/api.test.ts`: 34 pass. `cargo test -p delilah-daemon` (full) FAILS to compile, see Notes 1.
Notes:
1. OUT OF SCOPE: crates/delilah-daemon/tests/parent_tasks.rs:117 builds `Config { .. }` literally; needs `agy_bin: "agy".into(),` after `claude_bin`. Without it the integration test target does not compile.
2. OUT OF SCOPE: session payload. `SessionView` (crates/delilah-daemon/src/session_api.rs) flattens `SessionRecord` (store_sessions.rs), whose `agent: Option<AgentKind>` serializes as `null` for Claude. Needed: add `agent: AgentKind` to `SessionView` (set in `view()` as `record.agent.unwrap_or(Claude)`) and `#[serde(skip)]` on `SessionRecord.agent` (or serialize_with), plus a test like the task one. The fixture's `session` already shows the target shape.
3. Task endpoints other than GET (`Json<Task>` returns of create/start/etc.) still omit `agent` for NULL; only `TaskDto` (list and get) was changed. Contract says "GET payloads".
4. The Rust test checks the daemon side; the fixture is hand-written and not compared to Rust output.

## Update (approved extra files)
- tests/parent_tasks.rs: `agy_bin` added. store_sessions.rs: `#[serde(skip)]` on SessionRecord.agent. session_api.rs: `SessionView.agent: AgentKind` (Claude when NULL) + test `session_payload_agent_is_never_null`.
- Notes 1 and 2 are resolved. `cargo test -p delilah-daemon` (full): all pass (1185 lib, 8 integration).
