## WP-09F — done
Tasks: 1 ✓ (pending strip on list rows, keyboard Cancel), 2 ✓ (App passes onOpenBoard)
Files: InboxView.tsx (PendingStrip in row trailing), InboxView.css, InboxView.test.tsx, i18n/en/InboxView.ts, App.tsx (onOpenBoard prop only)
Tests: new "a pending send shows on its list row, with a keyboard Cancel that stops it" — RED first. tsc + vitest run: 1614 pass.
Notes: strip text "Enviando en N s" + "Cancelar envío" (role=button, tabIndex 0, Enter/Space), shown on every pending row, stopPropagation so the row is not selected. useDelayedAction.ts untouched. No separate App test; the existing InboxView empty-state test covers the link.
