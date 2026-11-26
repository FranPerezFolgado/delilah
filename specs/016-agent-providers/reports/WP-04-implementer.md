## WP-04 — done
Tasks:    T012 ✓, T013 ✓
Files:
- crates/delilah-daemon/migrations/0028_agent_provider.sql — new; 4 nullable columns
- crates/delilah-core/src/task.rs — Task.agent, phase_agents, agent_model (serde default, skipped when None)
- crates/delilah-daemon/src/store.rs — select/insert/read of the 3 task columns; new Store::set_agents (update); tests
- crates/delilah-daemon/src/store_sessions.rs — SessionRecord.agent (struct is here, core/store_sessions.rs does not exist), insert/select/read; test
- Mechanical `agent: None,` added to ~36 SessionRecord literals in asks, autopilot/testkit, conversation, handoff, hooks, inbox, permissions, phases, proposals, run, runtime_api, scheduler, session_api, setup, stream_events
Tests:    store::agent_fields_default_to_claude_and_round_trip, store::migration_0028_leaves_existing_rows_as_claude, store_sessions::session_agent_round_trips_and_null_reads_as_claude. cargo test -p delilah-core: pass (92). cargo test -p delilah-daemon: pass (1182 + 8).
Notes:    Unknown agent names in the DB read as Claude (None). No Task literals needed fixing (Task::new). WP-05 files were touched only by the one-line mechanical field.
