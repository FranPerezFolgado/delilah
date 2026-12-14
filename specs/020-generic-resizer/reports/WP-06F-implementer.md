## WP-06F — done
Tasks:    T1 ✓ (Ajustes/Logs commands), T2 ✓ (command runs after close), T3 ✓ (fuzzyFilter deleted)
Files:
- app/src/components/CommandPalette.tsx — optional props onOpenSettings/onOpenLogs; registers "Ajustes" and "Logs" commands (keywords in ES and EN so they match in either UI language); the chosen command now runs in a microtask after onClose().
- app/src/components/CommandPalette.test.tsx — tests: "ajus"/"logs" + Enter call the openers; a command that opens a Dialog leaves focus on the pre-palette element after the Dialog closes; existing run tests made async (command runs in a microtask).
- app/src/App.tsx — one line: passes onOpenSettings={() => setView("settings")} and onOpenLogs={() => setShowLogs(true)}. "Settings" here is the Settings view, not ProjectSettings/setSettingsOf (that one is per project).
- app/src/App.test.tsx — test: ⌘K, "ajus" Enter goes to the Settings view; "logs" Enter opens LogsView.
- app/src/fuzzy.ts, fuzzy.test.ts — removed unused fuzzyFilter and its tests; CommandPalette keeps using fuzzyScore.
Tests:    cd app && npx tsc --noEmit && npx vitest run → 127 files, 1527 tests pass.
Notes:
- The focus test passes both with and without the microtask in jsdom (I checked by reverting), so it is a regression guard, not a RED test. The microtask is kept because it makes the Dialog opener deterministic.
- No i18n/en change needed: "Ajustes" and "Logs" are already translated (legacy.ts, SettingsView.ts).
- No app/src/node_modules created.
