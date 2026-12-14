## Spec compliance — phases 7 and 8 (US5 board, US6 sidebar + status bar)
Diff: 40820a2, 25d9fef, ecd606a. Static review only; tests were not run.

Covered: FR-018, FR-020, FR-021, FR-022, and US5 scenarios 1-3, 5, 6 (BoardView.tsx, BoardView.css, BoardView.test.tsx).
- US5.1 / FR-018: .board .col has min-width 164px (BoardView.css, col rule).
- US5.2-3 / FR-018: left and right edge shadows (.board-edge), plus header controls "‹ N columnas más · N esperan" and "N columnas más · N esperan ›". The controls sit in the board header. Tests: "left edge indicator appears once scrolled", "shows a hint…".
- US5.5 / FR-019: card is an <article> with a title <button> and a separate Responder <button>. Test: "no nested interactive controls".
- US5.6 / FR-020: a single role=status banner with tasksUnit(waiting) and "Ir a la Bandeja" (App.tsx wires onOpenInbox). Test: "one attention banner…".
- US6.1 / FR-021: Sidebar.tsx urgency() orders wait, then run, then the rest. Row "Ver las {n} tareas…" calls onView("board"). Tests in Sidebar.test.tsx. The sidebar diff touches only the sort and the row.
- US6.2 / FR-022: .sb-pinned (Logs, Settings, update pill) has flex:none. At ≤860px the counters and usage shrink and clip. The test asserts on the CSS text because jsdom has no media queries.

Missing: none.

Deviates:
- MEDIUM. US5.4 / FR-019 says "phase and status stay on the bottom row". StatusBadge is still in the top row (BoardView.tsx Card, .kcard-top, next to the key and autopilot icon). The phase bars are in the lower part. The 2-line clamp (.kcard-title, -webkit-line-clamp: 2) and the title hover (title attribute) are done. No test covers where the status sits. T019 lists "2-line titles", but no test asserts the clamp either.
- LOW. US5.3 says the hidden-waiting count must be visible without scrolling. The "N esperan" part of an edge control is computed from data-waiting, which counts the cards currently shown. With the "N esperan" filter on, or a project/status filter active, the edge counts reflect the filtered set, not all waiting tasks. This is defensible but not specified.
- LOW. The banner count (waitingTasks(tasks)) ignores the project and status filters. The header "N esperan" chip uses the same unfiltered count, while the board below is filtered. This matches FR-017's "agree with the task list" only for the unfiltered board.

Extra (no task or requirement asked for):
- "N esperan" header toggle chip that filters the board to waiting tasks (BoardView.tsx, waitingOnly state, .board-waiting CSS). T019 names it a "header control", but the spec says nothing about a filter toggle. It is new behaviour; the spec only asks for a count.
- Settings button ("Ajustes") in the status bar (StatusBar.tsx, onSettings; App.tsx setView("settings")). No task adds it. T022 and FR-022 say "keeps Logs and Settings", which assumes Settings is already there, but this diff adds it. It is optional and absent without the prop. Judgement: spec-implied (FR-022 cannot be met otherwise), but note it for the user and in docs/usage.md.
- Card focus changed from a focusable card (role=link, tabIndex 0) to a focusable title button, with .kcard:focus-within and an ::after overlay so the whole card stays clickable. This is needed for US5.5 but changes the click target, so mouse clicks on the whole card now go through the ::after pseudo-element. No test covers it.
- onOpenInbox is optional on BoardView; without it the banner has no action.

Untested:
- Two-line title clamp and bottom-row layout (CSS only).
- Right edge indicator (.board-edge.right) has no test of its own; only the left one has.
- Whole-card click through the ::after overlay.

VERDICT: ⚠️ GAPS (no CRITICAL or HIGH findings; 1 MEDIUM deviation, 2 LOW, 2 unrequested additions)
