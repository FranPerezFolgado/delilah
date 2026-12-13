## WP-08 — done
Tasks:    T028 ✓, T029 ✓, T030 ✓
Files:
  app/src-tauri/tauri.conf.json — bundle resource `../dist-mobile/` -> `dist-mobile/`
  app/src-tauri/src/daemon.rs — LaunchAgent plist gets DELILAH_MOBILE_DIR (Contents/Resources/dist-mobile) when it exists; test
  scripts/preview.sh — passes DELILAH_MOBILE_DIR=<root>/app/dist-mobile when the folder exists
  app/src/settings/Mobile.tsx (+ .test.tsx) — switch, tailnet name, serve command + Copy, last remote request, daemon error shown
  app/src/api.ts — MobileSettings, api.mobile / api.setMobile
  app/src/i18n/en/mobile-settings.ts — English strings
  app/src/components/SettingsView.tsx — mounted as "Acceso móvil" field in General (no new nav entry)
  docs/usage.md (new "Phone access (Tailscale)"), docs/status.md
Tests:    Mobile.test (5), daemon::the_mobile_dir_is_the_bundled_resource_next_to_macos. tsc ok; vitest related 859 pass; i18n coverage pass; cargo test (app/src-tauri) 7 pass.
Notes:    - The sidecar is a LaunchAgent (plist), not a spawned child, so the env goes in the plist's EnvironmentVariables; a changed plist reloads the agent (existing logic).
          - cargo test needed app/src-tauri/binaries/delilahd-* (gitignored); I ran `npm run sidecar:dev` to create it.
          - Stale vitest cache (node_modules/.vitest-cache) hid the new en/ file; clearing it fixed it (local only).
          - Typing the tailnet name while on saves on blur; while off, it is sent with the switch.
          - Not verified against a real Tailscale or a built .app bundle.
