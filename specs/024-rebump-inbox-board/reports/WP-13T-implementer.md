## WP-13T — done
Tasks:    T026 a/b/c ✓, T023 ✓ (written, type-checked, listed; NOT executed)
Files:
- crates/delilah-daemon/src/inbox.rs — tests module only: `sc005_an_expired_notice_is_gone_and_blocking_items_survive_30_days`
- app/src/needsYou.matrix.test.tsx — SC-003 matrix (4 item sets x tray model, Dock badge via useDesktopAlerts, InboxView pill, StatusBar, Sidebar badge + noun check)
- app/src/components/InboxView.flow.test.tsx — SC-001 keyboard walk: J/K, A + ⌘↵ (answer after 5 s window), Enter on a notice's ✕
- app/e2e/inbox-board.spec.ts — Inbox + Board at 1280 and 860 px
Tests:    cargo test -p delilah-daemon inbox: 56 passed. npx vitest run (both new files): pass. npx tsc --noEmit and tsc -p e2e: clean. npx playwright test --list e2e/inbox-board.spec.ts: 2 tests listed.
Notes:
- e2e not executed (needs daemon + Vite harness); its selectors (".ib-pill", "footer.statusbar", "Settings" button at 860) are untested and may need adjusting on first run.
- Sidebar badge is tested with `waiting={needsYou(items)}` as App.tsx:421 passes it; App itself is not rendered.
- SC-001's "an item for every blocking task state" comparison needs the daemon; only the keyboard walk is automated.
- The SC-005 Rust test did not get an Error item from a Failed task in the fixture, so it asserts on the Question blocking item.
- No source bugs found.
