## WP-02F — done

Tasks (findings): 1 ✓, 2 ✓, 3 ✓, 4 ✓, 5 ✓, 6 ✓ (new strings only, see Notes). Nothing committed.

Files (under app/src):
- components/ConversationView.tsx — `onReopen` is optional; no "Reabrir" without it.
- components/TaskScreen.tsx — no `onReopen` for a parent; ended `shell` sessions of a parent get no permanent tab (one on screen has a closable tab, as on a normal task); ended Claude and setup sessions stay as before.
- components/PrView.tsx — a parent has no "Fix CI" toggle, autofix line or "Retry autofix"; after closing the ready notice, "Mark ready" moves to the card's action row.
- components/DeleteTaskDialog.tsx, components/TaskView.tsx — a parent's delete confirmation does not mention an agent (new string in i18n/en/TaskView.ts).
- components/BoardView.tsx, PrView.tsx, SubtaskList.tsx and i18n/en/{BoardView,PrView,SubtaskList}.ts — "integrada(s)" for merged subtasks, "Marcar PR como lista".

Tests added: ConversationView (no Reabrir without a handler); TaskScreen (no reopen on a parent's chat view, still offered on a normal task, no permanent tab for ended terminals, on-screen ended terminal closes); PrView (nothing agent-related on a parent, Mark ready survives closing the notice); DeleteTaskDialog and TaskView (no agent in a parent's confirmation). Updated strings in BoardView.test.tsx and SubtaskList.test.tsx.
New tests were run before the implementation and failed. Check: `cd app && npx tsc --noEmit && npx vitest run` passes (145 files, 1847 tests).

Notes:
- Sidebar and BacklogTaskView delete dialogs already say nothing about an agent: unchanged.
- Wording older than this branch was left alone: PrView "Todas las subtareas están fusionadas…" and "commits de subtareas fusionados…" still use "fusionar", and SubtaskList "PR integrado / cerrado / abierto" is still masculine. Aligning them is a few-line follow-up if wanted.
- docs/usage.md:886 quotes the English "Mark PR as ready", which did not change.
- crates/ shows modifications from the other implementer; not touched here.
