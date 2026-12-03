## WP-03 — done
Tasks:    T009 ✓, T010 ✓, T011 ✓, T015 ✓ (tests; browser check skipped), T016 ✓ (no change needed)
Files:
- app/src/theme.ts — ThemeSetting, parseTheme, getTheme, setTheme, applyStoredTheme, storage listener, isDark honours data-theme, onSchemeChange also gets setTheme/storage notifications (same signature, unsubscribe)
- app/src/theme.test.ts — 9 new tests (T009)
- app/src/main.tsx — applyStoredTheme() before createRoot
- app/src/editor/codemirror.test.ts — test that the editor follows setTheme (codemirror.ts unchanged)
- app/src/components/TerminalPane.test.tsx — new; xterm/addons/api mocked, theme re-read on setTheme, stops after unmount (TerminalPane.tsx unchanged)
Tests:    npx tsc --noEmit ok; vitest theme.test.ts src/editor TerminalPane.test.tsx: 29 pass; full npx vitest run: 121 files, 1449 pass.
Tray (T016): tray is created from the frontend (platform.ts:111-113) as new WebviewWindow("tray", { url: "index.html#tray" }), a relative URL resolved against the app's bundled origin; tauri.conf.json has one window, no remote url; no Rust tray window code. Same origin as "main", so localStorage "delilah.theme" is shared and the `storage` event reaches the tray (handled in theme.ts). src-tauri untouched. Not verified at runtime (needs the native app).
Notes:    Tests and implementation were written together, no separate RED run. Subscribers live in a module Set; matchMedia is touched only inside onSchemeChange, so stubs without addEventListener still work.
