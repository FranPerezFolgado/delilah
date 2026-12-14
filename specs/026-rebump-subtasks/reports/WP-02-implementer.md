## WP-02 — done (one OUT OF SCOPE item)

Tasks:    T005 ✓, T006 ✓, T007 ✓, T008 ✓ (except the "+ Session" menu item, see Notes), T009 ✓

Files (all under app/src):
- components/BacklogTaskView.tsx — "Detach from KEY" button on a subtask (api.detach)
- components/TaskMenu.tsx — menu by task kind; kind-aware reopenInto(task, phase); parent variant of TaskDoneBanner
- components/TaskHeader.tsx, .css — legacy one-row header and the ⑂ menu removed; "↳ PARENT" crumb; "Parent task · N/M" badge; no agent controls on a parent
- components/TaskScreen.tsx — `legacy` removed; parent has "Subtasks" tab, workspace from its branch, ended sessions as read-only tabs, new Claude session refused, TaskView only when failed/setup-failed
- components/ContextPanel.tsx — no Agent section on a parent
- components/SubtaskList.tsx, .css — summary card with progress bar, Open PR (draft), Mark PR as ready (disabled with reason), Open changes
- components/TaskView.tsx — no review actions on a parent
- i18n/en/{TaskMenu,TaskHeader,SubtaskList,TaskScreen,BacklogTaskView}.ts — new strings; orphan header keys removed

Tests:    added to TaskMenu, TaskHeader, SubtaskList, ContextPanel, BacklogTaskView, TaskView and TaskScreen test files
(parent/subtask menu items and refusals, header badge and crumb, summary card and PR actions, parent tabs and sessions,
failed parent recovery, detach). RED before implementing (29 failing). Now:
`cd app && npx tsc --noEmit && npx vitest run` — pass (145 files, 1835 tests), with the other packages' changes in the tree.

Notes:
- OUT OF SCOPE: app/src/components/TaskTabs.tsx — its "+ Session" menu still lists "Claude" on a parent (spec US1.2
  says none is offered). Needed: a prop such as `claude?: boolean` (default true) that drops that item, passed as
  `claude={!parent}` from TaskScreen. Today choosing it shows "The parent task has no agent: it only integrates."
- A parent's ended session keeps the existing read-only banner (ReadOnlyBanner.tsx, not editable here), whose
  "Reopen phase" button calls api.reopenSession. Decide whether the daemon refuses it or the banner should hide it.
- App.tsx only dispatches ⌘T (new session) when the task already has sessions; not changed.
- Menu.tsx has no field for a disabled reason, so disabled attach/detach show "already started" in the shortcut slot
  and the full sentence as the title.
- "Open changes" was added to the parent summary actions (not in the spec's list): TaskView no longer renders for a
  healthy parent, and it was the way to open Changes.
- TaskScreen no longer uses SessionChain directly; PhaseIndicator still does, so nothing is left dead.
- Not verified in a preview (no server started here; that is the visual check task).

## Follow-up (scope extended to TaskTabs and ReadOnlyBanner)

Resolves the OUT OF SCOPE item and the "Reopen phase" decision above.
- components/TaskTabs.tsx: `claude?: boolean` (default true); TaskScreen passes `claude={!parent}`.
- components/ReadOnlyBanner.tsx: `onReopen` optional, no button without it; TaskScreen omits it for a parent.
- Tests: TaskTabs "+ Sesión offers only Terminal when there is no agent", ReadOnlyBanner "has no reopen action
  without a handler", two TaskScreen parent tests extended. RED first, then `npx tsc --noEmit && npx vitest run` (result in the reply).
