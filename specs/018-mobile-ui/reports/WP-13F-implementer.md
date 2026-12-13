## WP-13F — done
Tasks:    1 ✓ (FR-021 log of /runs launches), 2 ✓ (templates skip_serializing_if)
Files:
- crates/delilah-daemon/src/run.rs — new `log_device_launch` + `start_run_http` handler (logs device name, then calls unchanged `start_run`); test with a captured tracing writer (device logs once with name, Local/None log nothing)
- crates/delilah-daemon/src/api.rs — `/api/v1/runs` routes to `run::start_run_http`
- crates/delilah-core/src/project.rs — `skip_serializing_if = "Vec::is_empty"` on `templates`; new round-trip test; two existing exact-JSON tests updated to drop `"templates":[]`
Tests:    a_run_from_a_device_is_logged_with_its_name_and_a_local_one_is_not; empty_templates_are_not_written_and_non_empty_round_trip. cargo test -p delilah-core: 91 pass; cargo test -p delilah-daemon: all pass.
Notes:    `start_run` signature kept (proposals.rs and tests call it; proposals.rs is out of scope), so the caller extraction lives in the new wrapper.
