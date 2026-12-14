## Spec compliance — phase 3 (US2 theme selector, T009-T016) + 0b74812 (T019/FR-011)
Diff: 4ade7d9..64ea189 -- app/

Covered:
- FR-001 ✓ SettingsView.tsx (Segmented radio Auto/Claro/Oscuro, default auto via parseTheme); SettingsView.test.tsx "shows the Tema radio group...", "calls onTheme on click and with the arrow keys", "translates the labels to English" (EN pairs in i18n/en/SettingsView.ts).
- FR-002 ✓ App.tsx: preference "theme" read on load (daemon wins, reconciles mirror via setTheme) and saved on change (setPreference, toast on error). Daemon key "theme" passes setting_key validation (preferences.rs:11), so FR-013 holds (no API change).
- FR-003 ✓ theme.ts isDark/onSchemeChange honour data-theme and notify on setTheme; tests: codemirror.test.ts and TerminalPane.test.tsx ("re-reads the terminal colours when the theme changes, and stops after unmount"), theme.test.ts "attribute before notifying".
- FR-004 ✓ matchMedia handler still fires under auto; theme.test.ts "ignores matchMedia changes while a theme is forced".
- FR-011 ✓ useWidth.ts: FILTERS_COLLAPSE_BELOW=1024, BREAKPOINTS with a doc comment per entry, legacy exports kept, query() exported; JiraView.tsx uses it (values unchanged: 1300/1200/1024/960). useWidth.test.ts has boundaries 1299/1300, 1199/1200, 1023/1024, and main 960 inclusive / 961.
- US2 scenario 4 (no flash) ✓ main.tsx calls applyStoredTheme() before createRoot, for app, #tray and #playground.
- T009-T013, T015 (tests), T016 ✓. Tray is created from JS (platform.ts:113, url "index.html#tray"), so it shares the main window's origin. The shared localStorage and the `storage` listener are enough. No src-tauri change is needed; the tauri.conf CSP is untouched.
- CSS: styles.css has :root:not([data-theme="dark"]) and :root[data-theme="light"] (from the earlier phase), so the attribute has a visual effect.

Missing: none.

Extra: none. getTheme() derives from the DOM attribute, which is consistent with the tasks.

Deviates: none.

Untested:
- T014 (App.tsx): no App-level test for load, save, or "daemon value wins". Known and accepted. The logic is simple, but a rejected preference fetch and a null value (mirror kept) are unexercised.
- Tray live-update: the storage event is unit-tested in theme.test.ts, but nothing checks that the tray window gets the attribute. This is inferred, as noted.
- T015 browser check in preview not done here (outside this review).

Observations (LOW):
- First launch with a daemon value but an empty mirror (new origin or cleared storage) paints the OS theme once, then switches. The spec allows "no flash beyond first paint", so this is acceptable.
- The storage listener is registered at module load, so it is active in every window, which is the intended design.

Findings: CRITICAL 0, HIGH 0, MEDIUM 0, LOW 2 (above).

VERDICT: ✅ COMPLIANT (with the known untested T014 and the unverified T015 browser check)
