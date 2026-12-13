## WP-17 — done (one real defect found, out of scope)
Tasks:    T075 ✓ (written and run, passes), T076 ✓ (run with curl; one failure found, not fixable in the allowed files), T077 ✓
Files:    app/e2e/mobile.spec.ts — new Playwright smoke: pair via UI code, fake ask, answer, card leaves Waiting (Waiting (1) -> (0))
          docs/usage.md — "The phone app (/m/)": Inbox, Tasks/Task, New, More, Notices, Face ID, pairing, devices panel, mobile switch, what a phone can/cannot do
          docs/status.md — mobile built paragraph (voice pending) + "Mobile, known gaps" list
          docs/architecture.md — module rows (mobile.rs, push/, passkey.rs, history/attachments/actions) + section "The phone app"
          docs/decisions.md — 113 (second Vite entry served from disk), 114 (push host allowlist), 115 (Face ID is a UI lock)
          README.md — one feature bullet
Tests:    `npx playwright test e2e/mobile.spec.ts`: 1 passed. `cd app && npx tsc --noEmit && npx tsc --noEmit -p e2e && npx vitest run`: pass (141 files, 1593 tests).
Notes:
- e2e design: e2e-env starts the daemon with env_clear, so it never gets DELILAH_MOBILE_DIR and cannot serve /m. The spec loads /mobile.html from Vite and forwards same-origin /api (page.route) and the event socket (routeWebSocket, node WebSocket) to the daemon. Requests are local, so it covers pairing, inbox, answer; not the remote/Tailscale rules.
- Decision numbers: 112 is mine already; new ones are 113-115. 112 may still clash with spec 016 at merge (note added at the end of 115).

### T076 quickstart results (preview slot 4, mobile on, tailnet host mac.example.ts.net via `Host:`)
Stopped afterwards by PID (preview.sh 84275, delilahd 84701, vite 84765); 7420 untouched.
- §1 PUT /mobile enable: pass (serve_command shown, last_remote_at null).
- §2 pair: bad code 401 pass; good code 200 with `device_id` + token pass; no token 401, token 200, token PUT /mobile 403, local no token 200, proxy marker (X-Forwarded-For) 403, foreign Host 403: all pass. Revoke by DELETE /devices/{device_id} 204, then token 401: pass. (Quickstart uses `.id`; the pair response key is `device_id`.)
- Extra API: inbox 200, stop-all {"stopped":0}, digest ok, digest/seen 204, push/vapid returns key, PUT push subscription with https://localhost endpoint 422 (allowlist), push/test without subscription 409, passkey/verify/start without passkey 409, branches (registered project) {"default":"main",...}, POST /runs by device launched LIBRE-1, DELETE project / GET devices / POST devices/pairing as device 403: pass.
- §3 mobile off: remote 403, /m/ 404: pass.
- §4 /m/ served: FAIL as built. `/m/` answers 503 "the mobile app is not built". Cause: `npm run build:mobile` emits `dist-mobile/mobile.html`; `mobile.rs:160` requires `index.html` (also the SPA fallback, line 175). With `cp mobile.html index.html` (removed again afterwards) /m/, /m/sw.js, /m/manifest.webmanifest and /m/inbox return 200, and path traversal returns the SPA page, not the file. Response has only content-type and cache-control (no CSP/nosniff, known finding).
  OUT OF SCOPE fix: either vite.mobile.config.ts renames the emitted `mobile.html` to `index.html` (small plugin in generateBundle, and scripts/check-mobile-size.mjs reads `index.html`), or mobile.rs falls back to `mobile.html`. The mobile.rs unit tests write index.html, which is why nothing caught it. Needs a follow-up WP before WP-18; documented in status.md (known gap) and decisions.md 113.
- §4 in a browser with a hosts entry, §5 Tailscale serve, real iPhone, real push, Face ID success path, service worker over HTTPS: NOT POSSIBLE here, need manual check.
- Not run: the quickstart's `cargo test -p delilah-daemon` (no daemon change in this WP).
