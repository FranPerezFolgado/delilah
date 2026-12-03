## WP-09 — done
Tasks:    T019 ✓, T020 ✓, T021 ✓, T022 ✓, T023 ✓
Files:
- pr_api/armed.rs — PUT/DELETE handlers, `evaluate` (boxed future, see Notes), CAS use, stale-merging (120 s), drop reasons, 17 tests
- pr_api/merge.rs — `merge_now` split into `guard_live_subtasks`, `guard_account`, `pick_method` (pub(crate), reused by arm); manual merge success clears the arm; response uses `PrView::of`
- pr_api/mod.rs — removed the 501 stub test and the now-unused `not_implemented` helper
- pr_loop/mod.rs — `armed::evaluate` spawned after `drop(guard)` right after `autofix::evaluate`; two SC-005 tests (source scan of pr_loop/autopilot/autofix code for the arm; arm survives check_task + autofix::evaluate)
- store_prs.rs — removed the two remaining `#[allow(dead_code)]`
Tests:    cargo test -p delilah-daemon: 1210 + 8 pass; cargo clippy -p delilah-daemon --all-targets clean.
Notes:
- Tests were written together with the implementation, not strictly red first (the 501 stubs were replaced before running them).
- `evaluate` returns a boxed future: check_task spawns it and it calls check_task, which made the future type recursive (not Send).
- The evaluate runs in the same spawned task as autofix (after it). After an auto-merge it calls check_task(force) and emits Prs+Tasks, so archive-on-merge happens in that tick (tested).
- merge-failed: the reason is stored (`dropped.reason`) and logged with the gh/guard message, but no inbox/PR-problem notice is raised and the message is not stored (ArmDropped has only reason/at; adding a message field needs store_prs.rs struct + dto.rs changes). If wanted, a follow-up: `ArmDropped.message` + MergeWhenGreenView.
- If merge fails, the PR is re-read; a PR found merged drops with `merged` instead of `merge-failed`.
- DELETE stores the arm as dropped `cancelled` (kept until the next arm); the UI should show or ignore it. DELETE and PUT are refused with reason `merging` (409) while a fresh merging is in flight; a stale merging can be cancelled.
- Arm refusal order: live-subtasks, account, not-read, not-open, draft, no-checks, merge methods/method-not-allowed. A green PR is merged at once via merge_now (arm not stored).
- Test helper `ready` sleeps 100 ms so the follow-ups spawned by check_task end before a test arms (otherwise they race the test's own evaluate).
