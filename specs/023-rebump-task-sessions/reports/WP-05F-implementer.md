## WP-05F — done
Tasks: 1 ✓ (right terminal added to `mounted`), 2 ✓ (⌘K preview command in TaskScreen), 3 ✓ (officeAsked is now state), 4 ✓ (legacy layout), 5 ✓, 6 ✓, 7 ✓ (sessionById; focusPane, default chat)
Files:
- app/src/components/TaskScreen.tsx: mounted/split, registerCommand("preview-start") from `projects` prop, officeAsked state reset on owner, `legacy` for parent/subtask (Oficina tab, SessionChain, tab strip in main column, no liveOnly/Preview tab), label "Vista previa", sessionById0 removed, focusPane.
- app/src/components/TaskHeader.tsx/.css: `legacy` variant (old one-row header with PhaseBars, AutopilotControls, PreviewControl); "Detalles".
- app/src/components/ContextPanel.tsx: usePreviewCommand removed.
- app/src/components/PhaseIndicator.tsx: n = at+1 when no spec (queued stays "–").
- app/src/i18n/en/TaskHeader.ts: "Detalles", "Cambiar de fase".
- Tests: TaskScreen.test.tsx (legacy parent/subtask, command in Dividir, terminal stays mounted), PhaseIndicator.test.tsx (specify = 1/5), ContextPanel.test.tsx (command tests removed), TaskHeader.test.tsx ("Detalles").
Tests: cd app && npx tsc --noEmit && npx vitest run: 136 files, 1643 tests pass.
Notes: legacy tasks still get ContextPanel (it also carries Autopilot/Ahorro switches), so those controls appear twice there. App.tsx needed no change. Tests were written alongside the fix, not strictly RED first. Preview tab and Preview hook run for normal tasks only in the tab; the command works for any task with a workspace.
