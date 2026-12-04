# Test review: spec 025 rebump-review (range 35c630f..HEAD)

Scope: Rust daemon tests (pr_api/armed.rs, review.rs, checks.rs, merge.rs, store_prs.rs, pr_loop), vitest (reviewDrafts, ReviewBar, ChangesView, ChecksBlock, MergeWhenGreen, PrView, DiffRows), and app/e2e/pr.spec.ts. No suites were run; this is a static review.

Verdict: changes needed. 3 HIGH, 4 MEDIUM, 4 LOW.

Overall: coverage of the new daemon paths is broad (concurrent evaluate via `tokio::join!` at armed.rs:590, stale merging at armed.rs:710 and :858, head change at :766 and :783, account change at :463, :636, :814, 413 and 409 at review.rs:270 and :283, rerun account check at checks.rs:204). The gaps are that the e2e specs stub the two endpoints whose behaviour they claim to verify, and one fail-open path has no test.

## HIGH

[HIGH] crates/delilah-daemon/src/pr_api/armed.rs:249-256 (evaluate_one, account check)
Problem: `let Ok(now) = app.gh.user_fresh(..)` falls through to the merge when `gh api user` errors, so an armed PR merges while the signed-in account is unknown. The rerun path refuses the same case with `account-unknown` (checks.rs test `rerun_checks_the_gh_account_like_merge`), and no armed test covers the error branch.
Fix: Add `armed_merge_is_refused_when_the_account_cannot_be_read`: arm with `armed_by = "me"`, make `api user` return `Err`, evaluate, assert `merges(&gh) == 0` and the arm is dropped (or kept waiting) with a reason. Then change the implementation to refuse on `Err`, matching checks.rs.

[HIGH] app/e2e/pr.spec.ts:231-243 (rerun test, `page.route("**/checks/rerun")`)
Problem: The POST is fulfilled by the test, and the "refresh" is simulated by `setChecks` on the fake PR file, so the spec passes even if the daemon never calls `gh run rerun --job 77 -R ...`. The only thing asserted is the body the UI sent. The success path of the real endpoint is never exercised end to end.
Fix: Remove the route stub for the success case and have the fake gh record calls (or have the fake return success for `run rerun`). Assert that the recorded gh call contains `run rerun --job 77`, and that the card moves to `en curso` from the daemon's own refresh. Keep a separate stubbed test only for the UI's error rendering of a 409/502 reply.

[HIGH] app/e2e/pr.spec.ts:182-203 (review comments test, `page.route("**/review-comments")` for both the 409 and the 204)
Problem: Both replies are invented by the test. The e2e therefore never checks that the daemon's real 409 body carries `reason: "no-session"`, that the real 204 types the prompt into the session, or the 413 path. Contract drift between `review.rs` and `ReviewBar` is invisible here. `posted[0]` only proves what the UI sent.
Fix: Keep the 409 case as a real no-session e2e (no agent session in the preview) instead of a stub, and assert the daemon's reply. For the success case, let the request reach the daemon and assert on the agent terminal output (`> comment 1` ...), or at least on the daemon's stored/forwarded result. Add one stubbed 413 test asserting the UI shows the "too-large" copy.

## MEDIUM

[MEDIUM] crates/delilah-daemon/src/pr_api/armed.rs:814-833 (`the_account_that_armed_must_still_be_signed_in_whatever_the_cache_says`)
Problem: The test calls `app.gh.user_fresh(&host)` itself before `evaluate`, which seeds the cache to "other". The cache and the live account now agree, so an implementation that read the cached account would still pass. The name claims the cache is ignored, but nothing tests that.
Fix: Seed the cache with "me" (a first `api user` answer of "me"), leave `gh` answering "other" for the evaluation call, and assert the cache is "me" before `evaluate`. The arm must still drop with `account-changed`.

[MEDIUM] crates/delilah-daemon/src/pr_api/checks.rs:53-68 (rerun gh failure)
Problem: A failing `gh run rerun` returns 502 with `reason = classify(..).kind()`, and no test covers it (checks.rs tests cover only success, non-rerunnable, and account). The PR refresh is also skipped on that path and is not asserted.
Fix: Add `rerun_gh_failure_is_502_with_its_reason_and_does_not_refresh`: `.on(&["run","rerun"], Err(GhError::Failed{..}))`, assert 502, the `reason` value, and that no extra graphql call was made.

[MEDIUM] crates/delilah-daemon/src/pr_api/review.rs:238-257 (`invalid_requests_are_400`) and :270 (413)
Problem: Only the rejecting side of the limits is tested. Nothing checks that the exact limits are accepted (50 comments, 300-byte file, 2000-byte text), and whitespace-only text (`"   "`, the `trim()` branch) is not in the 400 table. Off-by-one regressions in `MAX_COMMENTS`, `MAX_FILE` or `MAX_TEXT` would pass.
Fix: Add a boundary test: 50 comments and a 300-byte file and 2000-byte text return 204, and 51/301/2001 return 400. Add `"   "` to the 400 cases. Optionally add one multi-byte text case near 2000 bytes, since the limit is in bytes.

[MEDIUM] app/src/components/ChangesView.tsx:54-66 (stale marking as wired in ChangesView)
Problem: The `present` callback decides stale-ness from the loaded file list and the seen diff lines (`o`/`n` keys, `repos === null` while loading, unopened files given the benefit of the doubt). None of that is tested. `reviewDrafts.test.ts:46` only checks the hook with an injected predicate, and ChangesView.test covers adding a comment but not a draft turning stale.
Fix: In ChangesView.test, add a case: add a draft on a file, reload the file list without it, and assert the DraftCard shows the stale flag. Add a case for a `del` draft on a line of the old side (`o` key), and one for an unopened file that must not be flagged.

## LOW

[LOW] crates/delilah-daemon/src/pr_api/armed.rs:222 (`!arm.head.is_empty()` guard)
Problem: An arm with an empty head skips the head-changed check entirely and falls through to a merge without the `--match-head-commit` pin. No test covers this legacy/empty-head arm.
Fix: Add a test that an arm with `head = ""` still merges and reports the expected behaviour, or decide it cannot occur and assert it is refused at arm time.

[LOW] app/src/components/ReviewBar.test.tsx:43-51
Problem: The failure test uses a generic `Error("agent is not running")`. The copy for the `no-session` (409) and `too-large` (413) reasons is never asserted in the UI test.
Fix: Add two cases rejecting with an `ApiError` carrying `reason: "no-session"` and `"too-large"`, asserting each message.

[LOW] app/e2e/pr.spec.ts:146-208 (test title "five drafts survive a reload")
Problem: After the reload the test checks only the count text ("5 comentarios sin enviar"), not that the drafts' content and lines are the same. A regression that kept a count but lost the text would pass.
Fix: After the reload, assert the five comment texts are visible in the drafts (or the bar's list), not just the count.

[LOW] crates/delilah-daemon/src/pr_api/armed.rs:735-763 (`arming_stores_the_head_and_the_account_and_the_merge_is_pinned`)
Problem: The first half binds `gh` and never uses it; `let _ = gh;` at the end hides that, and the test name promises the account is pinned, but the merge assertion checks only `--match-head-commit`. Account pinning is not asserted on this path.
Fix: Split into two tests, one for storing head and armed_by and one for the pinned merge command. Drop the dead bindings.

## Notes (not findings)

- The concurrent evaluate case (armed.rs:590) asserts exactly one merge, which is adequate.
- The `the_pr_loop_runs_the_evaluation_after_a_check` test polls for up to 5 s and asserts the merge count, so it is not vacuous.
- The e2e "nothing typed" check in review.rs:278 uses a 300 ms window to show a negative. This can pass if the PTY is slow, but it is a timing-based negative and not a bug.
- Spec wording (tasks.md T009) defines stale marking as file or line absent from the diff. Drafts are not marked stale on a head change. That matches the spec, so it is not a gap, but confirm it is intended.
