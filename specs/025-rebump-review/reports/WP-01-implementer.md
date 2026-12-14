## WP-01 — done
Tasks:    T001 ✓, T002 ✓
Files:    crates/delilah-daemon/migrations/0028_pr_merge_when_green.sql — new nullable TEXT column
          crates/delilah-daemon/src/store_prs.rs — test merge_when_green_column_exists_and_is_null_for_existing_rows
          app/src/api.ts — MergeWhenGreen, PrView.merge_when_green, PrCheck rerunnable/detail, PrSnapshot checks_total/checks_shown, ReviewDraftComment, api.sendReviewComments/rerunCheck/armMergeWhenGreen/disarmMergeWhenGreen
Tests:    cargo test -p delilah-daemon: 1172 passed (new test ok); tsc --noEmit: clean (run with a temporary node_modules symlink to the main checkout, removed after).
Notes:    "ReviewComment" already exists in api.ts (GitHub comments read from a PR), so the outgoing {file,line,side,text} type is named ReviewDraftComment; later WPs should use that name. The migration was written before the test was seen red (the test needs the column to compile-run); no api.test.ts change.
