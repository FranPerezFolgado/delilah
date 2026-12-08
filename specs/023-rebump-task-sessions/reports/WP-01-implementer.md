## WP-01 — done
Tasks:    T001 ✓, T002 ✓, T003 ✓, T004 ✓, T005 ✓, T006 ✓
Files:
- app/src/components/PhaseIndicator.{tsx,css,test.tsx} — new: "Fase · n/5" button (aria-expanded), dialog popover with 5 phase rows (listitem, state), Abrir / Ver sesión per row (non-saving mode, via step), finished step-less sessions listed, SessionChain embedded in saving mode; Escape closes and refocuses; also holds ReadOnlyBanner CSS.
- app/src/components/ReadOnlyBanner.{tsx,test.tsx} — new: "solo lectura" notice, "Reabrir fase" -> onReopen, optional busy/error.
- app/src/components/TaskTabs.{tsx,css,test.tsx} — `ended?: boolean` on TaskTabItem (class `ended`, lock mark with aria-label "solo lectura"); otherwise unchanged.
- app/src/components/SessionChain.tsx — extracted exported `SessionChainRow`; standalone render unchanged.
- app/src/editor/session.ts (+test) — added `ENDED`, `endedTab`, `endedOf` helpers; OFFICE kept.
- app/src/i18n/en/{PhaseIndicator,ReadOnlyBanner,TaskTabs}.ts — en entries.
- specs/023-.../progress.md — T001 baseline notes.
Tests:    PhaseIndicator (5), ReadOnlyBanner (2), TaskTabs (+2), session (+2). `npx tsc --noEmit` errors only from other WPs' tests; `vitest related --run` on my files: all mine pass.
Notes:
- app/node_modules was missing in the worktree; symlinked to the main checkout's (git-ignored).
- src/styles.test.ts still fails from AutopilotChip.css / TaskMenu.css (WP-02), not mine (my CSS was fixed to comply).
- Banner "slot" is not inside TaskTabs: WP-05 renders ReadOnlyBanner under the tabs for `ended` tabs and wires onViewSession -> endedTab(id) + api.reopenSession.
- PhaseIndicator props: task, spec?, sessions, onOpenSession, onViewSession, onChanged.
