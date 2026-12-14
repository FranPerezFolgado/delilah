## WP-05 — done
Tasks:    T015 ✓, T016 ✓, T017 ✓, T018 ✓
Files:
- app/src/components/Sidebar.test.tsx — 4 tests ("Sidebar task list focus")
- app/src/components/InboxView.test.tsx — 4 tests ("InboxView list focus")
- app/src/components/TaskScreen.test.tsx — 1 test (tree hides with resizer focused -> focus on toggle)
- app/src/components/Sidebar.tsx — useKeptFocus hook (~30 lines) + data-key on task rows + ref/handlers on nav
- app/src/components/InboxView.tsx — same hook (copy) + data-key on rows + ref/handlers on list
- app/src/components/TaskScreen.tsx — aria-controls={treeId} on the project-header tree toggle (1 line)
Per area (test / RED or GREEN / change):
- Sidebar: reorder keeps focus: GREEN (keyed rows, no change). Focused row disappears -> next / previous / container: RED (3 tests); fixed with useKeptFocus.
- Inbox: reorder keeps focus: GREEN. Disappear -> next / previous / empty: RED (3 tests); fixed with the same hook. When the last row goes the list unmounts (empty state), so fallback is `main` (the "container" no longer exists).
- TaskScreen: hiding tree with resizer focused: RED (toggle lacked aria-controls, so Resizer's fallback went to body/main); fixed by aria-controls={treeId}. The task-header (TaskHeader) toggle, if any, is not covered (not in allowed files / test).
Tests: cd app && npx tsc --noEmit && npx vitest run Sidebar/InboxView/TaskScreen tests: tsc clean, 165 passed.
Notes: Scroll position across reorder not tested (jsdom has no layout; keyed React rows keep DOM nodes, so scroll is preserved by the browser). useKeptFocus is duplicated in Sidebar.tsx and InboxView.tsx (not-allowed files prevented putting it in ui/focus.ts); suggest extracting later. Focus is tracked via onFocus/onBlur; a removed row fires no blur in jsdom.
