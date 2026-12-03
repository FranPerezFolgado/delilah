## Spec compliance — US4 (⌘K palette), 5e62362..bd879fb
Covered: FR-012, FR-015, FR-014 (registry; commands live only while palette open for builtins), story scenarios 1-6 (Palette.tsx, CommandPalette.tsx, App.tsx:291; tests Palette.test, CommandPalette.test, App.test, shortcuts.test), cap 9 / "Sin resultados", accent-insensitive fuzzy (fuzzy.ts:3), modal guard (App.tsx:292-293). T019-T029 all implemented.
Missing (MEDIUM): FR-013 / US4 independent test — no "Ajustes" and no "Logs" commands. Both exist today (setSettingsOf App.tsx:477/590, setShowLogs :545) and the mock lists them; typing "ajus" + Enter does not open Settings. Implementer admitted this (WP-06b notes). Needs commands (or a run() case) for Logs and Settings.
Deviates (LOW): empty-query list shows 5 commands out of 8 builtins, in ACTIONS order, so Jira/Proyectos/Playground/Quick-open/toggle-sidebar are hidden until typed; mock's Bandeja/Tablero/Nueva tarea order is kept. Matches task T022 text, so fine.
Deviates (LOW): 2 ≠ spec "focus returns where it was" — closes via onClose() then runs the entry (CommandPalette.tsx:83-86); if a command opens another dialog, focus restore competes. Not tested.
Extra: none significant (i18n EN files are required by the repo's coverage test).
Untested: Esc focus-return for Palette (story 1) and Ctrl+K off macOS; ⌘P unchanged has no explicit test; task "KEY · title" filtering by key is tested only via ties.

VERDICT: ⚠️ GAPS (no CRITICAL/HIGH; 1 MEDIUM, 2 LOW)
