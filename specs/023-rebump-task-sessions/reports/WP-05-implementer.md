## WP-05 — done
Tasks:    T023 ✓ (two-row TaskHeader), T024 ✓ (ContextPanel), T025 ✓ (TaskScreen rewire), T026 ✓ (App floor click, Office view), T027 ✓ (e2e selector; not run), T028 ✓ (tsc + vitest run: 136 files, 1640 tests pass)
Files:    app/src/components/{TaskHeader,TaskScreen,TaskTabs}.tsx/.css/.test.tsx; app/src/components/ContextPanel.{tsx,css,test.tsx} (new); app/src/App.tsx; app/src/i18n/en/{ContextPanel,TaskHeader,TaskScreen}.ts; app/e2e/screens.spec.ts (Oficina tab selector -> "Volver a la tarea" button)
Tests:    ContextPanel (7), TaskHeader, TaskScreen (82) updated/added; `cd app && npx tsc --noEmit && npx vitest run` pass.
Notes:    - Removed the manual "Cambiar de fase" menu and PhaseBars (PhaseIndicator replaces them); parent-task menu glyph now "⑂".
          - Ver logs on TerminalPane is not wired (TaskScreen has no logs view access); AutopilotChip `times` not passed (no data).
          - Office attention dot (old tab) is gone. Split applies to tasks only, UI-only.
          - Office opens via `openOffice`/`onOfficeShown` props from App (keeps lazy TaskScreen import).
          - i18n coverage test failed spuriously until node_modules/.vitest-cache was deleted (stale import.meta.glob cache); delete it if it reappears.
          - Other e2e specs (task-screen, chat, widths) used only tab names that still exist; unchanged. e2e not run (no servers).
          - app/src/playground untouched.
