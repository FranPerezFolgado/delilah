## WP-02 — done (one item partial, see Notes)
Tasks:    T003 ✓, T004 ✓ (checks_total/checks_shown both = checks.len() for now), T005 ✓, T006 partial (job_rerun ✓; checks_total parsed but not persisted: needs pr_types.rs)
Files:
- crates/delilah-daemon/src/pr_api/merge.rs — `merge_now(app,key,&row,requested_method,confirm_live_subtasks) -> Result<Merged,ApiError>` (guards + gh pr merge, no refresh); handler calls it, then refresh/emit as before. `Merged { method }`.
- crates/delilah-daemon/src/pr_api/dto.rs — `CheckView` (flattened Check + rerunnable=false, detail=None), `MergeWhenGreenView`, `PrView.merge_when_green` (None; `PrView::armed(arm)` sets it), `SnapshotView.checks_total/checks_shown`; serialization test.
- crates/delilah-daemon/src/store_prs.rs — `MergeWhenGreen/ArmState/ArmDropped`; `set_merge_when_green`, `get_merge_when_green`, `cas_merge_when_green_waiting_to_merging` (json_set state+merging_at, trusts rows_affected); 4 tests (round trip, save_check keeps arm, unlink removes arm, CAS).
- crates/delilah-daemon/src/gh/mod.rs — `GhClient::job_rerun(host, owner_repo, job_id: u64)` -> `gh run rerun --job <id> -R host/owner/repo`, validates host/repo chars; test.
- crates/delilah-daemon/src/gh/graphql.rs — query asks `totalCount`; `parse_snapshot_with_total` -> (Snapshot, Option<usize>); `parse_snapshot` delegates; test with total 137 and 109 nodes.
- crates/delilah-daemon/src/pr_api/{review.rs,checks.rs,armed.rs} — stubs returning 501; request structs: `ReviewRequest{comments:[{file,line:u32,side:add|del|ctx,text}]}` (handler `review::send`), `RerunRequest{name}` (`checks::rerun`), `ArmRequest{method?}` (`armed::arm` takes raw Bytes so an empty body works; `armed::disarm`).
- crates/delilah-daemon/src/pr_api/mod.rs — modules registered, `not_implemented()` helper, test that the four routes answer 501 with an error body.
- crates/delilah-daemon/src/api.rs — four routes (`put` import added) and the four (method,path) pairs in the route table test.
Tests:    cargo test -p delilah-daemon: 1180 + 8 integration pass; cargo clippy -p delilah-daemon --all-targets clean. Existing merge tests unchanged.
Notes:
- OUT OF SCOPE: persisting checks_total needs a `checks_total: Option<usize>` (serde default) on `Snapshot` in crates/delilah-daemon/src/pr_types.rs, plus the struct literals in prs.rs (tests, ~l.347), autofix/mod.rs (tests, ~l.1034) and graphql.rs's construction. I did not touch pr_types.rs; WP-06 (or a tiny follow-up) should add it, set it from `parse_snapshot_with_total`, and make SnapshotView.checks_total use it. Until then checks_total == checks_shown.
- PrRow was not extended (it is built literally in pr_loop/merge.rs and prs.rs tests, outside my list): the arm is read with `get_merge_when_green(id)` and attached with `PrView::armed(..)`; WP-07 handlers/list must do that.
- `MergeWhenGreen.merging_at` added (skip when none) for the 120 s stale-merging rule in D3b; not in data-model.md. The view hides it.
- FakeGh needed no code change: `.on(&["run","rerun"], Ok(""))` matches by prefix.
- merge handler builds TaskContext after the merge now (same result as before).
- `#[allow(dead_code)]` on the three store helpers and `PrView::armed` until WP-07/08 use them; remove then.
