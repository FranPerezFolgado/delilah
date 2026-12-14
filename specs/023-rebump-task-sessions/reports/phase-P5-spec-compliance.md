## Spec compliance — P5 (T023-T028), diff 5077a25..HEAD

Checks run: `npx tsc --noEmit` clean; `npx vitest run` 136 files / 1640 tests pass. `app/src/playground` untouched (empty diff stat).

Covered (reachable from the screen):
- US1/FR-001/002/003: TaskHeader r1 (key, one-line title with tooltip, status, PhaseIndicator, AutopilotChip, TaskMenu) and r2 (`th-tabs` + fixed `th-end` with SessionViewSwitch and toggle) — TaskHeader.tsx. Switch is outside the tab strip, so overflow cannot push it out.
- US2/FR-006..008: PhaseIndicator wired with onOpenSession/onViewSession; live-only tabs (`tabSessions`, TaskScreen.tsx `liveOnly`); ended tabs + ReadOnlyBanner + `reopenSession`.
- US3/FR-011..014: SessionViewSwitch `split` prop, SplitPane, `splitOn` hides ContextPanel (`treeVisible`), disabled with reason when fewer than 2 sessions or < 900 px.
- US4/FR-017..020: Office removed from `tabItems`/`order()`; reachable from ⋯ (`showOffice`) and floor click (App.tsx `officeFor` -> `openOffice`); persisted `office` falls back to Tarea (module `officeAsked` set); "Volver a la tarea" bar; character click -> `showSession`.
- US5/FR-021/022: AutopilotChip in r1; Autopilot/Ahorro are checked items in ⋯ and in ContextPanel; none in the header.
- US6: FileIcon in the tree (FileTree.tsx).
- US7/FR-024: Preview tab only when `usePreviewRunning`; PreviewPane has Abrir/Detener; panel PreviewControl; ⌘K "Iniciar vista previa".
- US8/FR-025..027: TaskMenu items, Undo toast ("Deshacer"), TaskDoneBanner with both Reabrir actions.
- US9/FR-028: AskCard `variant="chat"` in ConversationView; `onAskAnswered` bus refreshes both places.
- FR-015: DetailSwitch in ContextPanel; ConversationView defaults to summary.

## Findings

MEDIUM
1. ⌘K "Iniciar vista previa" only exists while ContextPanel is mounted (ContextPanel.tsx `usePreviewCommand`). The panel is unmounted in Dividir, on the Changes tab, when the tree is toggled off, and in a task with no workspace. FR-024 and US7 say the command must always be available. Fix: move the hook to TaskScreen (or a component that is always mounted).
2. Parent tasks: spec Edge Cases say a parent task's header and tabs "stay as today until spec I". `liveOnly = !!task && !project` (TaskScreen.tsx) and the new two-row TaskHeader apply to parent tasks and subtasks too (Office tab gone, ended tabs hidden, ⋯ replaces the buttons). Confirm this is accepted or gate on `taskKind`.
3. T027 is only partly done: only `app/e2e/screens.spec.ts` changed. `task-screen.spec.ts`, `chat.spec.ts` and `widths.spec.ts` are unchanged. A grep finds no remaining "Oficina" selectors, so they may need no edit. This is unverified: e2e was not run, and no e2e covers the 8-session / Dividir 360 px cases (SC-001, SC-002).

LOW
4. Preview tab label is `t("Preview")`; spec says "Vista previa" (TaskScreen.tsx tabItems). The es label comes out as "Preview".
5. Error disclosure summary is "Detalle" (TaskHeader.tsx); spec says "Detalles". FR-004 also asks for a one-sentence summary of the technical error: the header shows StatusBadge plus the raw reason behind the disclosure. I did not check whether StatusBadge already summarises it.
6. The Autopilot chip trail gets no `times` from the header (`<AutopilotChip task onChanged />`), so US5 scenario 1 ("steps checked with their times") shows no times. This is allowed by the Assumptions (no contract change), but should be noted.
7. "Detalle" of the chat exists only in ContextPanel, so it cannot be changed in Dividir, on the Changes tab or in a task with no workspace (consistent with FR-015, but a reachability limit).

Extra: none that is blocking (`PREVIEW` view id, "Volver a la tarea" bar are implied by T026).
Missing: none of FR-001..028 is missing in code. WP-06 (T029-T031, FR-030 screenshots) ignored as instructed.

VERDICT: ⚠️ GAPS (0 CRITICAL, 0 HIGH, 3 MEDIUM, 4 LOW)
