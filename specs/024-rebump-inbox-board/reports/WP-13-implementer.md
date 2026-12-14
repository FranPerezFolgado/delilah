## WP-13 — done
Tasks: 1 ✓ (status+bars to bottom row `.kcard-foot`, edge waiting counts unfiltered), 2 ✓ (armed live region), 3 ✓ (tn), 4 ✓ (clearable = not in NEEDS_YOU), 5 ✓ (Resuelto only for non-notice, non-lapsed items)
Files: BoardView.tsx/.css/.test.tsx; AskCard.tsx/.test.tsx; Sidebar.tsx/.test.tsx; InboxView.tsx/.test.tsx; vocab.ts/.test.ts; i18n/en/{AskCard,Sidebar}.ts
Tests (RED first, 8 failed, then green): foot/title order, 2-line clamp (CSS regex), unfiltered edge count + right edge indicator, armed announcement (polite), "Ver la tarea…", clearable matrix, base-stale/failed no ✕ and Limpiar disabled, Resuelto not for notices/lapsed (and shown for answered).
Check: cd app && npx tsc --noEmit && npx vitest run -> 130 files, 1638 tests pass.
Notes: armed text is `{label} · pulsa ⌘↵ para confirmar` (covers Denegar too). Daemon-side clear (Rust) not touched: confirm clear_inbox also skips NEEDS_YOU kinds. app/node_modules symlink left in place.
