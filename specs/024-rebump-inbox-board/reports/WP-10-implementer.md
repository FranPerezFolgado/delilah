## WP-10 — done
Tasks:    T019 ✓, T020 ✓
Files:    app/src/components/BoardView.tsx (article card, title button + sibling Responder, "N esperan" header toggle, left/right edge buttons in header with hidden waiting counts, edge shadows, one banner, new optional prop onOpenInbox); BoardView.css (min col 164, stretched title button, banner, edges); BoardView.test.tsx (existing link queries -> article/button; 7 new tests); i18n/en/BoardView.ts (2 keys)
Tests:    RED first (12 failed before impl). tsc --noEmit + vitest run: 1621 pass.
Notes:    OUT OF SCOPE: App.tsx must pass onOpenInbox={() => setView("inbox")} to BoardView; without it the banner shows the count with no action. Edge buttons keep class .board-more button (styles.test.ts depends on it). Card is article (no role/tabindex); Enter/Space native via title button.
