## WP-16F — done
Tasks:    T1 head pin ✓, T2 cancel race ✓, T3 account ✓, T4 file quoting ✓, T5 UI ✓
Files:
- store_prs.rs — `MergeWhenGreen.head` and `.armed_by` (`#[serde(default)]`); waiting->merging CAS also requires `dropped IS NULL`; new `cas_merge_when_green_reset_stale`
- gh/mod.rs — `pr_merge(url, method, head: Option<&str>)` adds `--match-head-commit` (hex, max 64 chars, else a Parse error)
- pr_api/merge.rs — `merge_now(.., pin)`; pins to `pin` or the snapshot head, so manual merge is pinned too; `REASON_HEAD_CHANGED`
- pr_api/armed.rs — arm stores head and login; evaluate drops with `head-changed` / `account-changed` (login compared with `user_fresh`, not the cache); stale reset is a CAS; a rejected merge on a moved head is `head-changed`
- pr_api/review.rs — `file_label`: odd paths are Debug-quoted in the header; ordinary paths unchanged
- pr_loop/mod.rs, pr_api/mod.rs, pr_api/ready.rs, pr_api/dto.rs — test literals only
- MergeWhenGreen.tsx, en/MergeWhenGreen.ts, MergeWhenGreen.test.tsx — `head-changed` text ("Se detuvo: llegó un commit nuevo" / "Stopped: a new commit arrived"); unknown reasons still fall back
- specs/025-rebump-review/contracts/pr-review.md, data-model.md — reason list, new fields
Tests:    armed.rs: arming_stores_the_head_and_the_account_and_the_merge_is_pinned, a_new_head_drops_the_arm_and_never_merges, a_rejected_pinned_merge_on_a_moved_head_is_head_changed, the_account_that_armed_must_still_be_signed_in_whatever_the_cache_says, a_cancelled_arm_never_moves_to_merging_even_for_a_stale_evaluation, resetting_a_stale_merging_never_resurrects_a_cancelled_arm. gh/mod.rs: pr_merge_can_pin_the_head_commit. review.rs: an_odd_file_name_is_quoted_in_the_header. UI: droppedText test extended.
          Checks: cargo fmt --check ok; clippy -D warnings ok; cargo test -p delilah-daemon 1221 passed; tsc ok; vitest related 149 passed. I did not run a RED step first (tests and code were written together).
Notes:    Existing merge test now expects `--match-head-commit abc`. Old arms (empty head or armed_by) skip the head and account checks. They still merge pinned to the snapshot head. api.ts unchanged (reason is a string). `account-unknown` is not given its own drop reason (left as merge-failed).
