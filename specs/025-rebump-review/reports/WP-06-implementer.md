## WP-06 — done
Tasks:    T014 ✓ (tests first; the 3 route tests failed on 501 before the handler), T015 ✓, added scope (checks_total persisted, merge_when_green in the view) ✓
Files:
- pr_api/checks.rs — `rerun` handler (not-rerunnable, account-unknown/changed/gh problem kinds, job_rerun, forced check_task, Topic::Prs, returns PrView) + 4 tests
- pr_api/dto.rs — `job_of` (failure + https://host/owner/repo/actions/runs/N/job/M, numeric ids), `duration_text` ("42s", "1m 30s", "1h 5m"), CheckView uses them; `SnapshotView.checks_total = stored.max(len)`; new async `PrView::of(app,row,ctx)` = `with` + arm from store; removed dead_code on `armed`; 3 tests
- pr_api/mod.rs — task_prs list uses `PrView::of`; dropped the rerun case from the 501 stub test
- pr_types.rs — `Snapshot.checks_total: Option<usize>` (serde default)
- gh/graphql.rs — sets it from parse_snapshot_with_total; prs.rs, autofix/mod.rs test literals updated
- store_prs.rs — removed dead_code on `get_merge_when_green` only (set_/cas_ still unused; WP-07/08)
Tests:    cargo test -p delilah-daemon: 1192 pass, 1 fail; clippy --all-targets clean.
Notes:
- The 1 failure, pr_api::tests::the_spec_025_routes_answer_501_until_their_handlers_land, is from another package: review.rs now answers 400 (WP-03 landed) for review-comments. Whoever owns mod.rs's stub test should drop that case (and the arm cases when WP-07 lands).
- PrView::of (arm included) is used only by the list and rerun. merge.rs, open.rs, ready.rs, link still call sync `PrView::with` (arm = null in their responses); switch them to `PrView::of` when touched (merge.rs/open.rs/ready.rs/mod.rs link are outside my list). WP-07's arm routes should use `PrView::of` too.
- Account guard in checks.rs duplicates merge_now's inline block (merge.rs off-limits); could be extracted later.
- Existing snapshots in the DB have checks_total None, so view shows total = shown until the next read.
