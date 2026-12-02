## Spec compliance — Phase 6 (T040–T050, WP-11F..WP-14), diff b3299e1..HEAD

### CRITICAL / HIGH
- HIGH T046: CLI lacks `--agent`/`--agent-model` on `new`/`run` and `delilah agents [--refresh]` (contracts/cli.md). Only `delilah task agent` exists (crates/delilah-cli/src/main.rs:399,1474). No tests in e2e/tests/tasks.rs as the task says (tests are unit tests in main.rs). Task marked [X].
- HIGH T045 / D9: `change_agent` (crates/delilah-daemon/src/sessions.rs:468) skips the handoff: it does not type the save-notes command, does not wait for the turn to end, and does not start the new session with the neutral "continue from your notes at <path>" prompt (launch_session called with prompt None, step None; nothing in lang.rs). It kills the old process and starts an empty session. Only refusals are tested (5 tests); no success-path test, none on autopilot.
- MEDIUM T045: handler lives in sessions.rs, not agent_api.rs (does not exist). Availability/opt-in checks duplicate `providers::check_agent` inline (same errors/codes, matches http-api.md) rather than calling it; missing Claude CLI is never checked. Busy refusals (working, ask, background, Saving/Starting handoff), 400 same-agent, 409 codes match contract. `model` reset: set_agents with req.model None clears it (OK).
- MEDIUM T039(b) (1fa370c): the autopilot e2e now exists (antigravity.rs:242) and covers plan -> implement handoff only; implement -> review -> draft PR is still not covered (stated in module doc). The phase-5 HIGH is only partly fixed. save-notes is disabled in that test, so FR-019 "save-notes unchanged" is not exercised.
- `from` field fix (1fa370c): FIXED. conversation_stored.rs:57 writes `"from":"view"` plus test at :248.

### Covered
T040-T044, T047-T050 present with tests (UI: NewTaskDialog, SettingsView, TaskHeader, SessionChain; daemon: preferences, detect/GET /agents, NewTask/PATCH 409s, models for_session). Not run by me.

VERDICT: ⚠️ GAPS (2 HIGH)
