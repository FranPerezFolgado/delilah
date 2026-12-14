# Architecture review, daemon (spec 025, range 35c630f..HEAD, crates)

Verdict: sound shape overall; 0 HIGH, 3 MEDIUM, 4 LOW.

[MEDIUM] crates/delilah-daemon/src/pr_loop/mod.rs:275 (and pr_api/armed.rs)
Problem: A module cycle pr_loop -> pr_api::armed -> pr_loop::check_task. A background watcher now lives in the HTTP layer (pr_api), and the loop reaches into it. The existing precedent, autofix::evaluate, is a top-level module that the loop calls one way.
Fix: Move the watcher (evaluate, evaluate_one, drop_arm, stale) to a top-level module, e.g. `merge_when_green/` or `armed_merge`. pr_api keeps only the arm/disarm routes. merge_now and the guards go to a shared module (`pr_api::merge` is fine) that both import. This removes the boxed-future workaround if the call stays spawned.

[MEDIUM] pr_api/armed.rs:~60-100 vs pr_api/merge.rs:89 (merge_now)
Problem: The guard sequence (live subtasks, account, snapshot read, open, draft, method) is written twice, in `arm` and in `merge_now`, "in the same order" by comment only. The split into guard_* helpers covers only two of the guards; the snapshot, open and draft guards are inlined in both places and can drift.
Fix: Extract `guard_mergeable(app, key, row) -> Result<&Snapshot, ApiError>` (the snapshot, open and draft checks). Call it from merge_now and from arm. `arm` then adds only the no-checks and merging refusals.

[MEDIUM] pr_api/armed.rs:~255 (evaluate_one error arm)
Problem: The watcher branches on the stringly `ApiError.reason` ("account-changed", "method-not-allowed") produced by `refuse(...)` in another module. A rename in merge.rs silently turns these into "merge-failed". Business logic depends on HTTP-error text.
Fix: Have merge_now return a small typed error (enum MergeRefusal/MergeError) and map it to ApiError at the route. The watcher then matches on the enum. Keep the enum local to merge.rs.

[LOW] pr_api/checks.rs:~50-75
Problem: The account guard is copied inline from merge.rs `guard_account`, which is already pub(crate). That is a third caller of identical logic.
Fix: Call `super::merge::guard_account(&app, &row).await?`. If more non-merge callers appear, move it to pr_api/mod.rs or gh.

[LOW] pr_api/checks.rs, merge.rs:50, armed.rs, review.rs
Problem: The "load PR row, filter by task key, 404" snippet is repeated by hand in merge, rerun and others, while armed.rs has its own `pr_of`.
Fix: Share `pr_of` from pr_api/mod.rs.

[LOW] pr_api/dto.rs:286-296 (PrView::of async vs with sync)
Problem: The duality is reasonable (`with` stays pure, `of` adds the column read). The risk is that open.rs, ready.rs and one merge test still use `with`, so those responses silently omit merge_when_green. This is an inconsistent contract for the same DTO.
Fix: Use `of` in open.rs and ready.rs, or document on `with` that it omits the arm. Keep `with` only where the arm is known to be absent (a just-created PR).

[LOW] store_prs.rs:362 and pr_api/armed.rs (merging_at)
Problem: The arm state machine (waiting/merging, stale after MERGING_STALE_SECS) is split. The CAS in SQL stamps the time with json_set, the stale check lives in armed.rs, and the reset to Waiting is a read-modify-write (set_merge_when_green) that is not a CAS. Two evaluators could both reclaim a stale arm. The window is small, because the later cas_..._waiting_to_merging still serializes the merge, but the reclaim itself is unguarded.
Fix: Add a store CAS `reclaim_stale_merging(pr_id, older_than)` that does the merging -> waiting reset in one UPDATE. Keep the timeout policy in one place.

Notes that are fine:
- spawning `evaluate` after drop(guard) matches the autofix pattern. Running it in the same spawned task, after autofix, serializes the two. The Box::pin is acceptable; its comment says the cycle comes from re-reading the PR. This would not be needed if the watcher were moved out (see the first finding).
- The source-grep test for SC-005 (the loop, autopilot and autofix never touch the arm) is brittle but cheap; it will fail loudly if the watcher moves into pr_loop.
- The store helpers follow existing store_prs conventions (pub(crate), tolerant JSON reading).
- docs/architecture.md should list the new watcher and its module once placed; I did not check whether the docs were updated in this range (no docs files in the crates diff).
