## WP-13F — done (two caveats below)
Tasks:    T046 ✓ (CLI flags + `agents` + e2e), T045 ✓ (D9 flow, atomic, check helper, tests), api.ts/contract fix ✓, 400 for unknown agent + arg validation ✓
Files:
- crates/delilah-cli/src/main.rs — `AgentFlags` (`--agent`, `--agent-model`) on `new`/`run`, `delilah agents [--refresh]` table, `task agent` agent value_parser; 2 unit tests
- crates/delilah-daemon/src/sessions.rs — `change_agent` rewritten: type `/save-session` (pref `save-notes`), wait for turn end (poll, 300 s then 409 busy, nothing changed), set agent/model, kill old, close old record, new primary on the same step with the neutral prompt (+ `autopilot::prepare_step` note on autopilot), rollback on launch failure (forget new, reopen old as primary, restore agent/model). Body takes `agent` as String -> 400 `unknown_agent`. Tests: success path, rollback, autopilot keeps step, unknown agent/flag-like model 400, claude CLI missing 409, prompt neutrality
- crates/delilah-daemon/src/providers.rs — `check_switch_target` (reuses `check_agent`; adds Claude CLI check), `validate_arg`, also enforced in `checked_agy_launch` (covers /runs); unit test
- crates/delilah-daemon/src/{api.rs,preferences.rs,lang.rs} — `ApiError::bad_request_reason`; `agent_model` validated on POST /tasks and PATCH; antigravity pref model/effort validated (test cases added); `lang::continue_from_notes` + `NOTES_DIR` ("docs/sessions")
- crates/delilah-e2e/tests/tasks.rs — `the_agents_command_lists_both_agents`, `new_with_agent_flags_saves_the_choice_or_explains_the_refusal`
- app/src/api.ts — `setTaskAgent` returns `{ session: string }`
- specs/016-agent-providers/contracts/{http-api,cli}.md — response shape, 400 cases, rollback, CLI value restriction
Tests:    cargo test -p delilah-daemon (1232 pass), -p delilah-cli (54 pass), e2e tasks (6 pass), cargo clippy --workspace --all-targets clean, cargo fmt --check ok, app `npx tsc --noEmit` ok
Notes:
- FAILING, NOT MINE: crates/delilah-e2e/tests/antigravity.rs (4 tests) calls `set_preference("pref:antigravity"/"pref:default-agent", ...)`; the API rejects the `pref:` prefix (400). Fix is `"antigravity"` / `"default-agent"` in `enable_agy` (file outside my allowed list). Verified the failure is that request, not my change.
- Not moved to daemon/agent_api.rs (file does not exist; list_agents lives in providers.rs too); handler stays in sessions.rs.
- `handoff::save_notes_preference` is private (handoff.rs not allowed), so the pref is read inline in change_agent.
- `POST /runs` (run.rs, not allowed) is not validated at the API; `checked_agy_launch` rejects flag-like model/effort at launch instead. Unknown `agent` on /tasks, /runs, PATCH is still axum's 422 (only the new endpoint returns 400 `unknown_agent`).
- Notes path in the prompt is `<workspace>/docs/sessions` (assumption: where /save-session writes; no convention found in the repo).
- On autopilot phased tasks the real save-turn end also goes through the normal turn-end hook (`autopilot::stall` may nudge); not covered by tests since turn end is simulated via live state.
- If rollback happens the old session's process is already killed (record reopened as primary, resumable), not relaunched.
