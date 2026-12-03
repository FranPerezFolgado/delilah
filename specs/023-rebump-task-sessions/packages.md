# Work packages — 023 Task screen: sessions and terminal (Spec B)

Source: specs/023-rebump-task-sessions/tasks.md · 31 pending tasks · 6 packages

Notes: frontend only (`app/src`, `app/e2e`, `docs`); no daemon/API change, no version bump. P1–P4 only add optional props or exports (tsc green per package). P5 is the only writer of `TaskScreen.tsx`, `TaskHeader.tsx`, `App.tsx`. `app/src/playground/*` is never edited. Check "web-ui" = `cd app && npx tsc --noEmit && npx vitest related --run <touched files>`; "web-ui-all" = `cd app && npx tsc --noEmit && npx vitest run`.

## WP-01 Phases and live-only tabs (P1)
- Phase: 2 Foundational (P1; includes T001 baseline from phase 1 Setup)
- Tasks: T001, T002, T003, T004, T005, T006
- Files: specs/023-rebump-task-sessions/progress.md, app/src/components/PhaseIndicator.tsx, app/src/components/PhaseIndicator.css, app/src/components/PhaseIndicator.test.tsx, app/src/components/ReadOnlyBanner.tsx, app/src/components/ReadOnlyBanner.test.tsx, app/src/components/TaskTabs.tsx, app/src/components/TaskTabs.test.tsx, app/src/components/SessionChain.tsx, app/src/editor/session.ts, app/src/i18n/en/ (guess: file per area)
- Depends on: —
- Parallel group: 2A
- Acceptance: US2 — an ended session has no tab but is listed in the phase popover; opening it shows a read-only tab with "Reabrir fase"; `TaskTabItem` gains `ended?: boolean`; `OFFICE` constant kept in `session.ts`.
- Checks: web-ui
- Reviewers: spec-compliance

## WP-02 Menu, Undo and Autopilot chip (P2)
- Phase: 3 (P2)
- Tasks: T007, T008, T009, T010, T011
- Files: app/src/components/TaskMenu.tsx, app/src/components/TaskMenu.css, app/src/components/TaskMenu.test.tsx, app/src/components/AutopilotChip.tsx, app/src/components/AutopilotChip.css, app/src/components/AutopilotChip.test.tsx, app/src/components/AutopilotControls.tsx (unchanged, reused), app/src/i18n/en/ (guess)
- Depends on: —
- Parallel group: 2A
- Acceptance: US8, US5 — ⋯ is keyboard-operable; Mark as done shows Undo that reopens into the previous phase; chip popover shows trail and "Pausar autopiloto"; chip hidden when off.
- Checks: web-ui
- Reviewers: spec-compliance

## WP-03 File icons and Preview control (P3)
- Phase: 4 (P3)
- Tasks: T012, T013, T014, T015
- Files: app/src/components/FileIcon.tsx, app/src/components/FileIcon.css, app/src/components/FileIcon.test.tsx, app/src/components/FileTree.tsx, app/src/components/FileTree.test.tsx, app/src/components/PreviewControl.tsx, app/src/components/PreviewControl.test.tsx, app/src/i18n/en/ (guess)
- Depends on: —
- Parallel group: 2A
- Acceptance: US6, US7 — tree rows show badges (neutral for unknown extensions, aria-hidden); `PreviewControl` has an optional panel `layout` and its old render is unchanged.
- Checks: web-ui
- Reviewers: spec-compliance

## WP-04 Dividir, terminal states, chat detail and question card (P4)
- Phase: 5 (P4)
- Tasks: T016, T017, T018, T019, T020, T021, T022
- Files: app/src/components/SessionViewSwitch.tsx, app/src/components/SessionViewSwitch.test.tsx, app/src/components/SplitPane.tsx, app/src/components/SplitPane.css, app/src/components/SplitPane.test.tsx, app/src/components/TerminalPane.tsx, app/src/components/TerminalPane.css (guess), app/src/components/TerminalPane.test.tsx, app/src/components/ConversationView.tsx, app/src/components/ConversationView.test.tsx, app/src/components/AskCard.tsx, app/src/components/AskCard.test.tsx, app/src/i18n/en/ (guess)
- Depends on: —
- Parallel group: 2A
- Acceptance: US3, US9 — Dividir offered for eligible pairs only (disabled with reason otherwise or under 900 px); TerminalPane shows connecting/error with Reintentar; chat hides tool/thinking rows at "resumen"; one shared ask state.
- Checks: web-ui
- Reviewers: spec-compliance

## WP-05 Integration (P5)
- Phase: 6 (P5)
- Tasks: T023, T024, T025, T026, T027, T028
- Files: app/src/components/TaskHeader.tsx, app/src/components/TaskHeader.test.tsx, app/src/components/TaskScreen.tsx, app/src/components/TaskScreen.test.tsx, app/src/components/ContextPanel.tsx, app/src/components/ContextPanel.css, app/src/components/ContextPanel.test.tsx, app/src/App.tsx, app/e2e/screens.spec.ts, app/e2e/task-screen.spec.ts, app/e2e/chat.spec.ts, app/e2e/widths.spec.ts
- Depends on: WP-01, WP-02, WP-03, WP-04
- Parallel group: 6A
- Acceptance: US1, US4 (+ wiring US2, US3, US5–US9) — two-row header, no Oficina tab, live-only session tabs, ended tab read-only, persisted `office` tab falls back to Tarea, Office opens as a full view with "Volver a la tarea", `app/src/playground` untouched (`git diff --stat -- app/src/playground` empty).
- Checks: web-ui-all
- Reviewers: spec-compliance, architecture, ui-verifier

## WP-06 Docs and screens (P6)
- Phase: 7 Polish (P6)
- Tasks: T029, T030, T031
- Files: docs/status.md, docs/usage.md, docs/decisions.md, docs/redesign/objetivo/B-<state>.png (guess names), specs/023-rebump-task-sessions/spec.md (screenshot table)
- Depends on: WP-05
- Parallel group: 7A
- Acceptance: docs describe the new task screen and the new decision (Office out of tabs, supersedes 95); Target and Result captures linked; ui-verifier run against quickstart scenarios 1–8, one fix round.
- Checks: web-ui-all
- Reviewers: spec-compliance, ui-verifier
