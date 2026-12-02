## WP-17 — done
Tasks:    T056 ✓, T057 ✓, T059 ✓
Files:
- crates/delilah-daemon/src/store.rs — `set_saving_mode(off)` also clears `phase_agents`; test extended (`saving_mode_and_handoff_persist`)
- crates/delilah-daemon/src/handoff.rs — tests `each_step_session_runs_on_the_agent_of_its_phase`, `turning_saving_mode_off_clears_the_phase_agents`
- crates/delilah-e2e/tests/antigravity.rs — e2e `per_phase_agents_run_plan_on_claude_and_implement_and_review_on_agy`
Tests:    cargo test -p delilah-daemon (1239 pass), cargo test -p delilah-e2e --features e2e (pass), cargo fmt --check clean, clippy clean.
Notes:    Resolution per step already existed (`spawn_session` -> `session_agent` -> `providers::agent_for(task, session.step)`; handoff and the first plan session set `step`), so T057 needed only the clearing in store.rs; run.rs and the handoff start path are unchanged. The two new daemon tests passed/failed as expected (clearing tests were RED before the SQL change).
