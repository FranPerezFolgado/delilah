## WP-07 — partly done (T020, T022 done; T021 blocked)
Tasks:    T020 ✓, T021 ✗ (e2e seed fails here, no screenshots), T022 ✓
Files:
- docs/usage.md — theme selector sentence (Settings "Theme": Auto/Light/Dark); bold "in your checkout" -> "in my folder" (l.~632).
- docs/architecture.md — theme.ts (data-theme, mirror delilah.theme, daemon pref `theme` wins), breakpoint table (4 constants), token values (--ctl, --tx3, --wait, --neutral, --wait-on #140c00, white = 4.20:1), tray webview shares origin (platform.ts, inferred, not run natively).
- docs/decisions.md — new decision 111 (override + mirror, --ctl, tray, prose "tu checkout" left as is).
- docs/status.md — one additive entry under "## Built"; the user's uncommitted edit (mobile line) untouched.
Tests:    cd app && rm -rf node_modules/.vitest-cache && npx tsc --noEmit: clean. npx vitest run: 121 files, 1463 tests passed.
Screenshots (T021): NOT produced. `DELILAH_SCREENS=despues DELILAH_SCREENS_ONLY=Ajustes,NuevaTarea-libre,Tarea-pr,ProyectoVista npx playwright test screens` (output to a scratch dir) builds fine but the seed test fails twice at screens.spec.ts:328 (permission card in the inbox never contains "ls -la" with claude-fake; 30 s timeout), so the 5 screen tests did not run. Nothing saved in docs/redesign/despues/. Not checked whether this fails on main too. Project settings has no own screen name in the spec (ProyectoVista is the project view), so that one would need a spec change anyway.
Notes:    No commit, no version bump, no source changes. src-tauri untouched so no cargo test. Differences beyond colours/labels: none observed (no images).
