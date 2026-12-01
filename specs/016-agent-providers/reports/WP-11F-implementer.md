## WP-11F — done

Tasks:    Finding 1 (contract) ✓, Finding 2 (spec T039 b) ✓
Files:    crates/delilah-daemon/src/conversation_stored.rs — added `"from": "view"` to `record_user`'s json! literal; added test `record_user_stores_from_view`
          crates/delilah-e2e/src/bin/fake-agy.rs — added `write_spec` and `check_tasks` scenarios + `pick_key` helper; expanded doc comment
          crates/delilah-e2e/tests/antigravity.rs — updated module doc comment for (b); added test `agy_saving_mode_autopilot_plan_to_implement_phase_transition`; fixed pre-existing compile error (`wait_for` → `wait_until` on line 185)

Tests:
  - `delilah_daemon::conversation_stored::tests::record_user_stores_from_view` — asserts `body["from"] == "view"` on a stored user entry. PASS (`cargo test -p delilah-daemon`: 1216 passed).
  - `agy_saving_mode_autopilot_plan_to_implement_phase_transition` (#[cfg(feature = "e2e")]) — saves `write_spec` to `agy-scenario`, starts a saving-mode autopilot run on a phased workflow, waits for ≥2 agy records (plan + implement), asserts the second record's prompt contains `/orchestrate` and that a session with `step=implement` exists. Compiles clean with `--features e2e`; not run in the unit-test suite (requires the daemon binary and fixture repos). PASS compile (`cargo test -p delilah-e2e --features e2e --no-run`).

Notes:
  - Finding 1: only one site in `conversation_stored.rs` builds user entries (`record_user`); the other sites (`record_agent_text`, `record_tool`) build `claude` and `marker` entries which don't require `from`. No other sites needed fixing.
  - Finding 2 coverage: plan turn → `autopilot::shape(Offer→Start)` → implement session starts (second agy invocation). Not covered: implement→review (would require `check_tasks` scenario and second scenario-switch) and review→draft-PR (requires fake-gh PR creation; too brittle with fake-agy's fixed-output model). The hook-level unit tests in `autopilot::finish` cover the PR-opening path. The module doc comment in `antigravity.rs` documents this explicitly.
  - Pre-existing compile error fixed: `wait_for` (takes `Result` closure) used instead of `wait_until` (takes `Option` closure) in `agy_session_resumed_after_restart_carries_conversation_id`. The file was modified by a previous WP and left with this error.
  - The phased workflow plan command uses `[key:{task}]` so fake-agy can derive the spec dir name from the prompt without any extra env plumbing.
  - save-notes preference is set to `false` in the test to avoid timing-dependent behaviour: the agy process exits before `on_turn_end` fires, so there is no live session to type `/save-session` into, but disabling the preference also removes any flakiness from the save path being attempted.
