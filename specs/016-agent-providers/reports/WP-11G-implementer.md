## WP-11G — done
Tasks:    (1) restart-resume test ✓, (2) stop test ✓
Files:    crates/delilah-e2e/tests/antigravity.rs — test-only changes
Tests:    cargo test -p delilah-e2e --features e2e --test antigravity: 7/7 pass (twice); fmt --check, clippy clean
Notes:    No daemon change. (1) After restart the session is closed, so a reply gives 409 "not running; reopen it": the test now does set_scenario ok, reopen_session, reply "go on", then asserts the 2nd agy call has --conversation. Reopen+reply does relaunch with the saved id (providers.rs:264), so no daemon gap. Also fixed a race: the test restarted before the pump saved the id from the init line; it now waits for the first agy record plus 500ms. (2) Stop test waits for the session state "waiting" (task stays running).
