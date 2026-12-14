## WP-06a — done
Tasks:    T019 ✓, T020 ✓, T023 ✓, T024 ✓, T025 ✓, T028 ✓
Files:    app/src/commands.ts (new), commands.test.ts (new), fuzzy.ts (new), fuzzy.test.ts (new), shortcuts.ts (ActionId + ACTIONS row), shortcuts.test.ts (command-palette tests)
Tests:    commands (4), fuzzy (7), shortcuts (+2). `cd app && npx tsc --noEmit && npx vitest run src/commands.test.ts src/fuzzy.test.ts src/shortcuts.test.ts src/i18n`: pass (80 tests).
API commands.ts:
  interface Command { id: string; label: string; hint?: string; run: () => void; keywords?: string[] }
  registerCommand(cmd: Command): () => void   // duplicate id replaces; stale unregister does not remove the replacement
  useCommands(): Command[]                    // useSyncExternalStore, stable snapshot
  resetCommands(): void                       // test-only
API fuzzy.ts:
  fuzzyScore(query: string, text: string): number | null   // null = no match; empty query = 0
  fuzzyFilter<T>(query: string, items: T[], label: (i: T) => string): T[]  // best first; empty query keeps order
Notes:    The EN translation of «Abrir la paleta de comandos» is missing in app/src/i18n/en/shortcuts.ts (outside allowed files). The i18n coverage test still passes, but the English UI will show Spanish for that label. Needed: "Abrir la paleta de comandos": "Open the command palette". Keywords are not scored by fuzzyScore; the palette can pass label plus keywords joined.
