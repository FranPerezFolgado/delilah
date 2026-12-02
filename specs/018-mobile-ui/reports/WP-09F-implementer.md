## WP-09F — done
Tasks:    1 HIGH raw-DAEMON_URL sites ✓, 2 initAuth to main.tsx + resetApi ✓, 3 no 401 hook for /devices/pair ✓, 4 check:mobile-size in build:mobile (and build now calls build:mobile) ✓, extension: Pair QR fallback to code input ✓
Files:    app/src/api.ts — apiUrl/apiFetch/wsUrl/wsProtocols/openSocket/resetApi; setupLogUrl, saveFile, image, diff, specFile, terminalUrl, liveSocket go through them
          app/src/api.test.ts — new tests (pair 401, raw fetch sites, ws url + subprotocol)
          app/src/mobile/main.tsx, MobileApp.tsx — initAuth() moved to main.tsx
          app/src/mobile/screens/Pair.tsx, Pair.test.tsx — after a failed secret redeem the code input shows
          app/package.json — build:mobile runs check:mobile-size; build uses build:mobile
Tests:    tsc --noEmit ok; vitest run 1490 passed; npm run build:mobile ok (93.8 KB gzip)
Notes:    terminalUrl stays a string (TerminalPane.tsx not in scope): on the phone it is base-aware but cannot carry the token; TerminalPane should use `wsProtocols()` as 2nd WebSocket arg when the terminal is added to mobile. Desktop: no protocols arg, fetch now gets `{headers: undefined}` as 2nd arg instead of none. i18n catalog unchanged (no new strings).
