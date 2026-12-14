## WP-04 — done
Tasks:    T010 ✓, T011 ✓ (written, not run), T012 ✓, T013 ✓
Files:
- app/src/components/SidebarShell.tsx — state gets a setter; renders Resizer (wide only), onChange = setWidth + writeWidth.
- app/src/components/SidebarShell.test.tsx — 6 resizer tests (separator attrs, arrows/shift/Home/End + storage, dblclick reset, no separator in rail + restore on unfold, room clamp 900/700, focus on separator then fold -> `.sb-top button` focused).
- app/e2e/sidebar.spec.ts — new FR-006 test (width 380 stored, 900 px: startup, after ⌘\ forcing wide, after resize).
- app/src/components/Sidebar.css — one rule `.side-shell > .resizer.resizer-grows-right { right: -3px; }` (shell already has no overflow hidden; the strip is a sibling of the scrolling nav, so it is not clipped).
Tests:    (final: tsc clean; vitest related 82/82 pass incl. i18n coverage after adding en/SidebarShell.ts; first runs were stale-cache failures)
          SidebarShell.test.tsx: 6 new failed before T012, 14/14 pass after. `npx tsc --noEmit` clean.
          `vitest related` (SidebarShell.tsx, Sidebar.test.tsx): 81 pass, 1 FAIL = i18n coverage (below).
          e2e NOT run: `target/debug/e2e-env` is missing (needs `cargo build -p delilah-daemon -p delilah-e2e -p delilah-cli`); the spec is type-checked only.
Notes:
- Added app/src/i18n/en/SidebarShell.ts (coordinator-approved); coverage test now passes. Originally flagged: app/src/i18n/en/SidebarShell.ts (new) — needed so src/i18n/coverage.test.ts passes. Content:
  `export const EN: Record<string, string> = { "Cambiar el ancho de la barra lateral": "Resize the sidebar" };`
  (the title string already exists in legacy.ts). Until added, the coverage test fails; the e2e's separator name (/sidebar/i) relies on that English text.
- Jsdom has no layout, so tests give `.body` a fake clientWidth; with clientWidth 0 the room is negative and min wins.
- Rail->wide focus handoff is Sidebar.tsx's job (not covered here); the wide->rail one is tested via Resizer's fallbackFocus.
