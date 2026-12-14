## WP-01F — done
Tasks:    close the detach/attach vs start race (review-security MEDIUM), both halves.
Files:
- crates/delilah-daemon/src/api_hierarchy.rs — attach and detach read and check task, parent and workspace inside the `BEGIN IMMEDIATE` transaction.
- crates/delilah-daemon/src/store.rs — `task_tx` and `has_workspace_tx` (pool or transaction).
- crates/delilah-daemon/src/run.rs — `ensure_same_hierarchy` after `transition(Start)`: if kind or parent differ from what the start was planned on, the task goes back to the backlog and the start answers 409.
Tests:
- api_hierarchy::tests::detach_and_attach_check_the_task_inside_their_transaction
- run::tests::a_start_that_raced_a_detach_goes_back_to_the_backlog
- run::tests::a_start_that_raced_an_attach_goes_back_to_the_backlog
- All three failed before the fix. `cargo test -p delilah-core -p delilah-daemon`: pass. `cargo clippy --all-targets -p delilah-daemon`: pass.
Notes:
- The raced 409 has no machine-readable reason code, only a message.
- A task created by the raced start itself also stays in the backlog (not errored).
- After a raced attach, the stored `in_checkout` may keep the value the start wrote when it was unset before; a subtask start ignores it.
- Not changed (outside this finding): `make-parent-task` still checks outside a transaction. A start that has not yet left the backlog is caught by the new kind comparison; a conversion landing just after `transition(Start)`, from reads taken before it, is not.
