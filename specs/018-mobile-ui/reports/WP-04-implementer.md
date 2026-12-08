## WP-04 — done
Tasks:    T019 ✓, T020 ✓ (vendored encoder, no dependency), T021 ✓
Files:
  app/src/api.ts — Device, Pairing, api.startPairing/listDevices/revokeDevice
  app/src/settings/qr.ts — offline QR encoder (byte mode, level M, v1-10, 213 bytes max) + qrPath
  app/src/settings/Devices.tsx — list, revoke with ConfirmDialog, pairing dialog (QR, code, 5:00 countdown, expiry + new code)
  app/src/settings/Devices.test.tsx — 8 tests (UI + QR/Reed-Solomon)
  app/src/i18n/en/devices.ts — English strings (auto-registered by glob)
  app/src/components/SettingsView.tsx — mounts <Devices/> as a "Dispositivos" field in the General section
Tests:    cd app && npx tsc --noEmit; npx vitest related --run (64 files, 854 tests) pass; i18n coverage pass
Notes:    No package.json/lock change. Settings screen is src/components/SettingsView.tsx; no new nav entry because SettingsView.test asserts exactly seven sections (not editable). QR is checked structurally and via the standard's RS vector, not decoded by a real scanner: try a real phone scan. ConversationView test failed once under load (unrelated, passed on rerun).
