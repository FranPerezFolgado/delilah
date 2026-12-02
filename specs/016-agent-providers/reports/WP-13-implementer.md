## WP-13 — done

Tasks:    T045 ✓, T046 ✓

Files:
- `crates/delilah-daemon/src/sessions.rs` — added `change_agent` axum handler, `ChangeAgentRequest` struct, and 5 tests covering each 409 path and the 400 path; added `tower::ServiceExt` import in test module
- `crates/delilah-daemon/src/api.rs` — added `.route("/api/v1/tasks/{key}/agent", post(crate::sessions::change_agent))` route
- `crates/delilah-cli/src/main.rs` — added `TaskCommand` enum with `Agent` variant, `Command::Task(TaskCommand)` to the top-level `Command` enum, handler in `run()`, and 3 tests (parse, happy-path, error-forwarding)

Tests added:
- `sessions::tests::change_agent_400_when_already_the_tasks_agent`
- `sessions::tests::change_agent_409_busy_when_working`
- `sessions::tests::change_agent_409_antigravity_not_allowed`
- `sessions::tests::change_agent_409_agent_unavailable`
- `sessions::tests::change_agent_409_busy_when_handoff_mid_stage`
- `task_agent_parses_key_agent_and_optional_model`
- `task_agent_calls_the_right_endpoint_and_prints_the_session`
- `task_agent_forwards_daemon_errors`

Check results:
- `cargo test -p delilah-daemon` — 1226 passed (37 s)
- `cargo test -p delilah-cli` — 52 passed (0.02 s)

Notes:
- The `change_agent` handler is placed in `sessions.rs` per the brief; it uses `axum::extract::State/Path/Json` directly (not `crate::state::AppState` extractors) to avoid extra imports, matching the pattern of `recover_interrupted_agy`.
- The busy check on `has_background()` is evaluated before `Working` / ask checks so background work (which forces `Working`) is surfaced with the specific "busy" reason.
- The 400 (agent already the task's) uses `providers::agent_for` to resolve the effective agent (considering the default-agent preference), not just `task.agent`, which may be `None` for a Claude task.
- The `model` field on `ChangeAgentRequest` updates `task.agent_model` via `store.set_agents`; it replaces any previous model override.
- The handoff-mid-stage check covers `Saving` and `Starting` (the two states where the session cannot be interrupted safely). `Offered` and `Failed` are not blocked.
- The CLI command is `delilah task agent <KEY> <AGENT> [--model M]` as per `contracts/cli.md`.
- Background-work check uses `live.progress().has_background()`; `progress()` holds the snapshot under the same lock as the session state, so this is race-safe.
- No model is included in the request body when `--model` is not given (the daemon keeps its current value when `model` is `None` in the JSON — but actually `store.set_agents` sets it to `None`; this is intentional: changing agent resets the model to the new value or leaves it unset so the preference applies).
- OUT OF SCOPE: none.
