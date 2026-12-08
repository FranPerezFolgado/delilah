## Spec compliance — phase 2A (WP-01..WP-04, T001-T022), range 5077a25..HEAD

Checks run: `npx tsc --noEmit` clean; `npx vitest run`: 135 files, 1628 tests passed. Wiring into TaskScreen/TaskHeader/App is WP-05 and not flagged. No daemon, API, playground or e2e file touched; TaskScreen/TaskHeader/App untouched.

Covered: 20 of 22 tasks fully; FR-005..009, 010 (SessionChainRow exported, standalone render kept), 011..014, 016, 021 (chip), 023 (FileIcon/FileTree), 024 (PreviewControl panel layout), 025-027 (TaskMenu, TaskDoneBanner), 028 (AskCard shared slot + onAskAnswered).
- US2/FR-006..008: PhaseIndicator.tsx (5 rows, Abrir/Ver sesión, Escape returns focus, SessionChain in saving mode); ReadOnlyBanner.tsx; `ended?` in TaskTabs.tsx:24; `endedTab/endedOf` in editor/session.ts; OFFICE kept.
- US8/FR-025/026: TaskMenu.tsx (reopenInto = api.reopen + api.setPhase, Undo skipped when prMerged, Autopilot/Ahorro check items).
- US3/FR-011..014: SessionViewSwitch.tsx (Dividir, 900 px rule, eligibility = chat current + other live pty), SplitPane.tsx (25-75, default 50, `delilah.split-ratio`, 360 px clamp).
- FR-016: TerminalPane.tsx connecting/error/Reintentar/Ver logs (only with onOpenLogs), theme bg in CSS.
- FR-015/028: ConversationView.tsx detail pref `delilah.chat-detail` (default summary), DetailSwitch exported.

Missing:
- MEDIUM  US5 AC2 / FR-021: AutopilotChip "Pausar autopiloto" only calls `api.setAutopilot(key,"off")` and closes (AutopilotChip.tsx:48-58). The spec asks for a toast saying the user decides the next step; no toast in the chip or its test. Add it in the chip (or confirm WP-05 does it via onChanged).
- LOW  T007: no separator before "Eliminar tarea…"; only `danger` styling (TaskMenu.tsx comment admits the Menu has no separator). Spec Q5 says "under a separator".

Deviates:
- LOW  US3 AC2: Dividir disabled reason reads "Necesita una sesión de terminal y otra de chat" (SessionViewSwitch.tsx, splitReason) instead of "Necesitas dos sesiones". Defensible (eligibility is stricter, per T016), but the spec text differs.
- LOW  Additive-only claim (tasks.md header): TerminalPane DOM changed. The xterm host ref moved from `.pane-term` to a nested `.pane-term-host`, and `.pane-term` became a flex wrapper (TerminalPane.tsx:~183, TerminalPane.css). Tests pass, but anything that queries `.pane-term` directly (e2e, WP-05) should be checked.
- LOW  AutopilotChip derives n/4 from `task.phase` index and shows times only if the caller passes `times`; done/current/pending mapping follows the phase, not the daemon trail. Acceptable per the Assumptions (no contract change), but the "Abrirá el PR al terminar" line of US5 is replaced by a stop-conditions sentence only.

Extra: none beyond the tasks. `reopenInto`, `reopenTargets`, `TaskDoneBanner`, `SessionChainRow`, `onAskAnswered`, `readChatDetail/setChatDetail` are exports the tasks imply. The "Reanudar" action for a paused chip is asked by T008.

Untested: no gaps found in new behaviour. Each new component has a test file. Not covered by a test: the toast (see Missing) and a `ViewSwitch` split on a "view"-mode switch (implemented, only runtime mode likely exercised).

Deferred to WP-05 (not flagged): FileIcon in file tabs (T014 note), "Detalle" placement in the context panel, Preview tab gating, ⌘K command, Office removal (FR-017..020, FR-022 header toggles).

VERDICT: ⚠️ GAPS (no CRITICAL or HIGH; 1 MEDIUM, 4 LOW)
