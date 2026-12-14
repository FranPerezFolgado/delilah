## WP-04 — done
Tasks:    T012 ✓, T013 ✓, T014 ✓
Files:
- app/src/components/SettingsView.tsx — "Tema" Segmented radio under "Idioma" (Automático/Claro/Oscuro) + help text; props theme/onTheme
- app/src/components/SettingsView.test.tsx — setup passes theme/onTheme; 3 new tests
- app/src/i18n/en/SettingsView.ts — Tema, Claro, Oscuro, help text (Automático already in legacy.ts)
- app/src/App.tsx — theme state, loads preference "theme" (daemon wins, applyTheme -> setTheme + state; null leaves the mirror untouched), saves on change with toast on error
Tests:    "SettingsView theme" (shows group under Idioma, click + ArrowRight call onTheme, English labels). RED seen first (3 fail). tsc ok; full npx vitest run: 121 files, 1460 pass.
Notes:    api.ts untouched (preference keys are untyped strings). theme.ts untouched. No App-level test for preferences exists, so T014 is covered by tsc only. A "no space left on device" error on /tmp came from the shell wrapper after the run, not the tests.
