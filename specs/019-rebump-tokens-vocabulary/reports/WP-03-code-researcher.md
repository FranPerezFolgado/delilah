## Map for WP-03 (T009, T010, T011, T015, T016)

Files:
- app/src/theme.ts:4-23 — QUERY, cssVar(), isDark() (matchMedia only, no attribute/mirror yet), onSchemeChange(cb: (dark)=>void): () => void. Only this file's exports are consumed; no ThemeSetting/parseTheme/setTheme exists yet.
- app/src/main.tsx:18-22 — createRoot(...).render(...) picks PlaygroundWindow / TrayWindow / App by location.hash. applyStoredTheme() goes before line 18 so it runs for all three windows.
- app/src/editor/codemirror.ts:10 (import isDark, onSchemeChange); :15-33 baseTheme(dark); :38-46 themeFor(dark) (cached Map); :49 themeSlot; :52-62 followScheme ViewPlugin calls onSchemeChange -> themeSlot.reconfigure(themeFor(dark)) at :56; :73 themeSlot.of(themeFor(isDark())) is the only isDark() call site. CodeMirror needs no code change for T015, only tests.
- app/src/components/TerminalPane.tsx:10 import; :14-19 xtermTheme() reads cssVar(); :66-68 onSchemeChange(() => t.options.theme = xtermTheme()) ignores the argument, so setTheme must set data-theme BEFORE notifying subscribers. offScheme is the unsubscribe (cleanup in the effect).
- Tray: app/src/platform.ts:54 TRAY_WINDOW = "tray"; :103-113 getByLabel then new WebviewWindow(TRAY_WINDOW, { url: "index.html#tray", ... }) created from the frontend at runtime. Main window is the config window (label "main", used at platform.ts:199 and :373; Rust side references only label "main", app/src-tauri/src/main.rs:93). app/src-tauri/tauri.conf.json:12-27 has one window, no url (frontendDist ../dist), CSP has no inline-script allowance. Inference, not verified at runtime: the tray and main webviews load the same bundled origin, so localStorage "delilah.theme" is shared; T016 can close with this note plus a preview check. No Rust tray window code exists.

Patterns:
- Tests: app/src/theme.test.ts exists (3 tests, `// @vitest-environment jsdom`), extend it. Helper mockMatchMedia(matches) at :7-15 stubs matchMedia with a listener Set and returns {listeners, fire}; afterEach unstubs globals and clears documentElement.style (:17-20).
- Same listener mock: app/src/editor/codemirror.test.ts:8-30 (asserts themeSlot.get(view.state) toBe themeFor(true|false) after fire). Natural home for the T015 editor test.
- Other matchMedia fakes: InboxView.test.tsx:23-33 and JiraView.test.tsx:27-43 (window.matchMedia assigned, query parsed for max-width, deleted in afterEach); useWidth.test.ts:12-20; TaskScreen.test.tsx:814 (fixed-object stub); playground/Floor.test.tsx:123,193 (`() => ({ matches: true })`, no addEventListener).
- No TerminalPane test file exists (Glob app/src/components/TerminalPane* gives .tsx and .css only). T015 needs a new TerminalPane.test.tsx; xterm, WebglAddon, WebSocket and terminalUrl (../api) would need mocking (not checked whether an existing test mocks them).
- Tray tests: app/src/platform.tray.test.ts:42-65 mocks webviewWindow and asserts url "index.html#tray" (:163).

Tests:
- Unit: app/src/theme.test.ts (extend for T009). Editor: app/src/editor/codemirror.test.ts. Terminal: none yet (new file for T015). Token/CSS guards: app/src/tokens.test.ts:13 and app/src/styles.test.ts:22 already match the `:root:not([data-theme="dark"])` light block.
- Check commands: `cd app && npx tsc --noEmit && npx vitest related --run src/theme.test.ts src/editor/codemirror.test.ts src/main.tsx`.

Watch out:
- Consumers of theme.ts: codemirror.ts, TerminalPane.tsx, theme.test.ts, codemirror.test.ts (via codemirror). Keep onSchemeChange's (dark)=>void signature and the unsubscribe return.
- Subscribe to matchMedia only inside onSchemeChange (called by mounted editors and terminals). Floor.test.tsx and TaskScreen.test.tsx stubs lack addEventListener, so module-level subscription would throw there.
- isDark() and the storage listener must not break jsdom tests that never stub matchMedia (typeof guard already exists).
- Files outside a WP-03 list may be involved: app/src/App.tsx (T014, not WP-03), app/src/components/SettingsView.tsx (T012/T013), app/src-tauri/ only if T016 finds a difference (then T022 runs cargo test).
