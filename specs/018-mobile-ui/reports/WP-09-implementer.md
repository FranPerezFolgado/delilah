## WP-09 — done
Tasks:    T031 ✓, T032 ✓, T033 ✓, T034 ✓, T035 ✓, T036 ✓, T037 ✓, T038 ✓
Files:    app/src/api.ts — `configureApi({baseUrl, authHeaders, onUnauthorized})` (defaults = desktop), `api.pair`, `PairResult`; 401 hook in `request()`
          app/src/api.test.ts — configureApi tests (defaults unchanged, base+bearer, 401 hook)
          app/src/mobile/{router,auth,live}.ts (+ tests), screens/Pair.tsx (+test), Shell.tsx (+test), MobileApp.tsx, main.tsx, mobile.css (imports ../styles.css)
          app/src/i18n/en/mobile.ts — English strings (Spanish keys, as the repo does)
          app/scripts/check-mobile-size.mjs (new dir), app/package.json — `check:mobile-size` script
Tests:    `cd app && npx tsc --noEmit && npx vitest run` pass (all); `npm run build:mobile && node scripts/check-mobile-size.mjs`: initial 93.8 KB gzip, no xterm/CodeMirror.
Notes:    - Only `request()` honours the base/auth config; the raw `fetch` helpers (file, image, diff, specFile, terminalUrl, liveSocket) still use DAEMON_URL — later WPs (terminal, changes) must route them through the config.
          - The mobile events socket is its own (live.ts), as src/live.ts has no subprotocol; the 401 on `/devices/pair` also fires onUnauthorized (clears a token, goes to #/pair: harmless there).
          - Token falls back to in-memory if localStorage is blocked.
          - Non-Bandeja tabs show "Próximamente" placeholders; Bandeja is the empty state.
          - vitest cache hid the new i18n file until node_modules/.vitest-cache was cleared.
          - Not done: manifest/service worker (FR-003) belong to a later WP.
