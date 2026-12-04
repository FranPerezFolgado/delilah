## WP-13F — done
Tasks:    clear and single dismiss now use needs_you() ✓; 409 message says it waits on the user ✓; tests ✓; decision 120 updated ✓
Files:    crates/delilah-daemon/src/inbox.rs — dismiss/clear use `needs_you()`; doc comments updated; docs/decisions.md — decision 120 says resolved
Tests:    added clear_leaves_needs_you_items_that_are_not_blocking; adjusted clear_dismisses_only_non_blocking... (expects !needs_you) and dismissing_a_blocking_item_is_409... (failed item now 409, stays listed). `cargo test -p delilah-daemon inbox`: 57 passed. RED confirmed first (3 failures).
Notes:    the two adjusted tests encoded the old behaviour (Failed was dismissable). Decision 120 had no "status" cross-reference edited; docs/status.md may still mention the open limit (not in allowed files).
