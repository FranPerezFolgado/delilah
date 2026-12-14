## WP-17F — done (one wiring item OUT OF SCOPE)
Tasks:    1 ✓, 2 ✓ (component; wiring needs PrView), 3 ✓, 4 ✓, 5 ✓, 6 ✓
Files:
- crates/delilah-daemon/src/pr_api/armed.rs — account check fails closed (Err: warn, return false, arm stays waiting); tests: unreadable account, empty head merges pinned to snapshot head, cache-seeded "me" vs live "other", pinned-test split in two (dead bindings gone, account asked live asserted)
- crates/delilah-daemon/src/pr_api/checks.rs — test: failing `run rerun` is 502 with classify reason, no extra graphql
- crates/delilah-daemon/src/pr_api/review.rs — boundary test via validate() (50/51, 300/301, 2000/2001, byte-based, whitespace-only) + "   " in the 400 table
- app/src/components/MergeWhenGreen.tsx + i18n/en — ArmedBanner takes optional `ci`; pending/failure shows "Esperando checks · {method}" / "Waiting for checks · {method}"
- app/src/components/ReviewBar.tsx + i18n/en — send errors: no-session, too-large/413, 400 with >50 drafts ("envíalos en dos tandas"); other errors keep the daemon text
- app/src/components/ChangesView.tsx — stale drafts whose line left the diff had no row to render under (invisible); now rendered above the diff with the stale flag
- tests: MergeWhenGreen.test.tsx, ReviewBar.test.tsx, ChangesView.test.tsx
- specs/025-rebump-review/spec.md + spec.html — FR-012 drop list and Assumption (no survival of a new push)
Tests/checks: fmt, clippy -D warnings, cargo test -p delilah-daemon (1226 pass), tsc, vitest on the 3 component files + PrView: pass.
Notes:
- OUT OF SCOPE: app/src/components/PrView.tsx:487 must pass `ci={pr.snapshot?.ci}` to ArmedBanner, else the waiting text never shows in the app.
- Did not run the fail-closed test against the old impl to see it RED (written alongside the fix).
- ChangesView test #7 only covers a line absent from a loaded diff; a draft on a file missing from the file list is still not rendered anywhere (only counted in the bar). Stale-label wording left as is.
- Mutating to Err in evaluate: arm stays waiting forever while the account is unreadable (retries each tick), by design.
