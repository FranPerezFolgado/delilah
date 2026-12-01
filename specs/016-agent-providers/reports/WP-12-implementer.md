## WP-12 — done

Tasks:    T041 ✓, T042 ✓, T043 ✓, T044 ✓

Files:
- `crates/delilah-daemon/src/preferences.rs` — Added `validate_default_agent` and `validate_antigravity` helpers; wired them into `put` for the `default-agent` and `antigravity` keys; added 2 test cases (`default_agent_accepts_claude_and_antigravity_only`, `antigravity_pref_validates_its_fields`)
- `crates/delilah-daemon/src/providers.rs` — Added `AgentStatus` struct, `probe_version` async helper, `detect()` function (caches result in state), `check_agent()` validator (409 `antigravity_not_allowed` / `agent_unavailable`), `list_agents` axum handler; added `deny_unknown_fields` to `AgyPrefs`; added 5 tests for detect/probe/API
- `crates/delilah-daemon/src/state.rs` — Added `agents: Arc<RwLock<Option<Arc<Vec<AgentStatus>>>>>` field; added `store_agents()` and `cached_agents()` methods; switched `Mutex` import to include `RwLock`
- `crates/delilah-daemon/src/api.rs` — Added `GET /api/v1/agents` route; added `agent` and `agent_model` fields to `NewTask` and `Defaults`; called `check_agent` in `create_task`; added `agent`, `agent_model`, `phase_agents` to `UpdateTask`; applied agent/model/phase_agents in `update_task`; added `new_task` to set agent/agent_model; added 6 T043 tests
- `crates/delilah-daemon/src/run.rs` — Added `agent` and `agent_model` fields to `RunRequest`; computed `effective_agent`, called `check_agent`, applied to both existing-task and new-task paths in `start_run_with`; fixed 2 test initializers
- `crates/delilah-daemon/src/models.rs` — `for_session` skips model for Antigravity sessions (returns `None` early); added 3 T044 tests
- `crates/delilah-daemon/src/jira_import.rs` — Added `agent: None, agent_model: None` to `new_input` initializer (struct field completion)
- `crates/delilah-daemon/src/proposals.rs` — Added `agent: None, agent_model: None` to `NewTask` initializer in `create_from_proposal`

Tests (new, all pass):
- `preferences::tests::default_agent_accepts_claude_and_antigravity_only`
- `preferences::tests::antigravity_pref_validates_its_fields`
- `providers::tests::detect_reports_claude_always_available_and_agy_when_found`
- `providers::tests::detect_probes_a_real_binary`
- `providers::tests::get_agents_returns_all_agents_and_refresh_re_probes`
- `api::tests::post_tasks_stores_agent_and_model`
- `api::tests::post_tasks_gives_409_antigravity_not_allowed_when_opt_in_is_off`
- `api::tests::post_tasks_gives_409_agent_unavailable_when_bin_missing`
- `api::tests::patch_task_sets_agent_and_model_in_backlog`
- `api::tests::patch_task_gives_409_when_agent_unavailable`
- `models::tests::antigravity_session_always_gets_no_model`
- `models::tests::claude_session_still_gets_a_model`

Check result: `cargo test -p delilah-daemon` — 1233 passed (was 1216, +17 new)

Notes:
- `check_agent` returns 409 `antigravity_not_allowed` (opt-in off) or `agent_unavailable` (bin missing), both as 409 Conflict with a `reason` field, matching the contract in http-api.md.
- `detect()` treats Claude as always available (no probing); only Antigravity is probed. This matches the spec's intent since the daemon requires Claude to be installed.
- `agy_available` is called first in `detect()`: if the bin is not on PATH/filesystem the probe is skipped and `reason` names the binary.
- The `antigravity` preference validation uses `deny_unknown_fields` on `AgyPrefs` so unknown fields are rejected with 400.
- `run.rs::RunRequest.agent` is `Option<Option<AgentKind>>`: `None` = inherit, `Some(None)` = clear to Claude, `Some(Some(agy))` = set Antigravity. This matches the same pattern used for `model`.
- `jira_import.rs` and `proposals.rs` create tasks with `agent: None` (they create parent/idea tasks, never with an agent override).
- The `GET /agents?refresh=1` endpoint re-runs `detect()` unconditionally; without `refresh=1`, the cached `Arc<Vec<AgentStatus>>` is returned on subsequent calls.
- WP-13 (sessions.rs, run.rs CLI flow) and WP-14 (app/) have no overlap with the files edited here.
