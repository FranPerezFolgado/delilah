# Progress — 023-rebump-task-sessions

Branch: 023-rebump-task-sessions · Base: 5077a25 · Started: 2026-12-03
Mode: format=html commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 2 | 2A | verified | 0 | | phases + live-only tabs |
| WP-02 | 3 | 2A | verified | 0 | | menu + autopilot chip |
| WP-03 | 4 | 2A | verified | 0 | | file icons + preview |
| WP-04 | 5 | 2A | verified | 0 | | dividir, terminal, chat |
| WP-05 | 6 | 6A | done | 0 | | integration |
| WP-06 | 7 | 7A | pending | 0 | | docs + screens |

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|

## WP-01 notes (T001 baseline)

- worktree had no `app/node_modules`; symlinked to the main checkout's (git-ignored).
- Baseline `tsc`/`vitest run` (taken while WP-02..04 were mid-flight): failures only from other packages' new tests (FileIcon missing, PreviewControl `layout`, TerminalPane `onRetry`/`onOpenLogs`); 127/130 files passed.
- Users of OFFICE / viewOf / chooseView / AutopilotControls / PreviewControl: App.tsx, TaskScreen(.test).tsx, TaskHeader.tsx, BacklogTaskView.tsx, NewTaskDialog.tsx, AutopilotControls(.test).tsx, PreviewControl(.test).tsx, SessionViewSwitch(.test).tsx, editor/session.ts, playground/{FloorScene,Floor.test,art/office}.

## Open findings (MEDIUM/LOW left)

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 2A | spec-compliance | LOW | No separator before "Eliminar tarea…" (ui/Menu has no separator support) | TaskMenu.tsx |
| 2A | spec-compliance | LOW | Dividir disabled reason wording differs from US3 AC2 | SessionViewSwitch.tsx |
| 2A | spec-compliance | LOW | `.pane-term` is now a wrapper around `.pane-term-host` (e2e selectors checked: none broken) | TerminalPane.tsx |
| P5 | spec-compliance | MEDIUM | No e2e for 8 sessions / Dividir at 360 px (needs real sessions) | app/e2e |
| P5 | architecture | MEDIUM | ContextPanel mixes roles (hosts usePreviewRunning/PreviewPane); TaskScreen is ~1080 lines | ContextPanel.tsx, TaskScreen.tsx |
| P5 | spec-compliance | LOW | Autopilot chip gets no step times; "Ver logs" not wired in TerminalPane | TaskScreen.tsx |
| P5 | ui-verifier | LOW | Scenarios 3-5 (live sessions, Dividir, context panel, 800 px) not checked in browser: need a real agent | — |
| P5 | WP-05F | LOW | Legacy (parent/subtask) tasks show Autopilot/Ahorro in header and panel | TaskHeader.tsx |

## P6 ui-verifier (preview slot 4)

Scenarios 1, 5 pass; 2, 4, 7 partly; 3, 6, 8 not checked (need real agent sessions or workspace). No HIGH/CRITICAL.
LOW: body "Mark as done" button shows no Undo toast (only ⋯ does); Reopen/Autopilot 409 show no visible error; quickstart strings are Spanish, UI labels English.
Report: reports/phase-P6-ui-verifier.md
