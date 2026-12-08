# Phase 4 (mobile shell) security review, d4cc718..HEAD

Verdict: no CRITICAL or HIGH findings.

Checked and fine:
- Token never appears in a URL, log or history entry. Only console-free code; the HTTP header is `Authorization: Bearer`.
- Pair secret: read from the fragment once, then removed with `history.replaceState` (the entry is replaced, not added). Fragments are not sent in Referer or to the server. The secret is held only in a module variable.
- XSS: no dangerouslySetInnerHTML or innerHTML. Route params are decoded and rendered by React as text.
- 401 clears the token and routes to pairing. The default desktop config is unchanged (no auth headers, DAEMON_URL).

[MEDIUM] app/src/mobile/auth.ts:12 / app/mobile.html
Problem: the token sits in localStorage, so any XSS on the /m origin would take it. No CSP or Referrer-Policy is set on mobile.html or in the daemon's serving of /m.
Fix: serve /m with `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.

[LOW] app/src/mobile/live.ts:50
Problem: the token travels in Sec-WebSocket-Protocol. Proxies or daemon request logging that record that header would store it, and plain `ws://` over a non-TLS tailnet host sends it unencrypted at the app layer (WireGuard still encrypts the tailnet).
Fix: make sure the daemon never logs that header and echoes only `delilah.v1`. Prefer wss when available.

[LOW] app/src/mobile/auth.ts:44
Problem: if the pair secret has no token yet and the `#pair=` link is opened in a browser that is not the phone (for example link previews), the secret is consumed there. It is one-time and server-side expiry is the control.
Fix: confirm the daemon expires the secret quickly and invalidates it after use (server side).

[LOW] app/src/api.ts:912
Problem: any 401 (including a failed pairing attempt) triggers onUnauthorized, which clears a valid stored token if one exists.
Fix: skip onUnauthorized for the /devices/pair path.
