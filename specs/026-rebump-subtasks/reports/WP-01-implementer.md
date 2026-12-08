## WP-01 — done
Tasks:    T002 ✓, T003 ✓, T004 ✓

Files (under crates/):
- delilah-core/src/hierarchy.rs — `check_detach`, `Refusal::NotASubtask`, `TaskKind` doc comment, test
- delilah-daemon/src/api_hierarchy.rs — `detach` handler; `attach` now writes in one transaction and clears the Jira skip; tests
- delilah-daemon/src/api.rs — route `POST /api/v1/tasks/{key}/detach`
- delilah-daemon/src/integration.rs — `parent_ready` and `notice_for` moved here from the PR loop
- delilah-daemon/src/pr_loop/merge.rs — re-exports `integration::parent_ready`
- delilah-daemon/src/lang.rs — `not-a-subtask` reason and messages (es/en); `already-started` message now covers detach
- delilah-cli/src/main.rs — `delilah detach <KEY>`, parse test

Tests:
- core: `detach_refusals`
- daemon: `detach_makes_a_never_started_subtask_a_normal_task_and_attach_clears_the_skip`,
  `detach_records_no_skip_without_a_jira_ticket_on_both_sides`, `detach_is_refused_with_the_contract_reason`,
  `detach_writes_nothing_when_the_skip_cannot_be_recorded`, `attach_writes_nothing_when_the_skip_cannot_be_cleared`,
  `detaching_the_last_unmerged_subtask_makes_the_parent_ready_once`,
  `detaching_the_only_subtask_does_not_make_the_parent_ready`; `ALL_REFUSALS` extended
- cli: `detach_takes_a_task_key`
- The 7 new daemon tests failed first (404 on the route, attach ignoring the skip).
- `cargo test -p delilah-core -p delilah-daemon -p delilah-cli`: pass
- `cargo clippy` on the same crates, `--all-targets`: no issues

Notes:
- `parent_ready` moved to integration.rs because `pr_loop::merge` is private and pr_loop/mod.rs was not an
  allowed file. Behaviour and the merge-loop tests are unchanged.
- lang.rs changed because it matches exhaustively on `Refusal`.
- "Jira-linked" means neither the parent nor the subtask key is a free `LIBRE-` key (`branching::is_free`).
- As `attach` already did, the "never started" check reads before the write transaction, so a start racing
  the request is not excluded. Not changed.
- `docs/` not touched (T014).
