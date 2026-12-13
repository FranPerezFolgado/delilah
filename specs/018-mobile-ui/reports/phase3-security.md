# Phase 3 security review (f0ee9f6..HEAD)

Verdict: no CRITICAL or HIGH findings. 0 MEDIUM, 2 LOW.

Checked and found sound:
- Path traversal (mobile.rs:156-200): the wildcard path is percent-decoded by axum, rebuilt into a URI and handed to tower-http ServeDir, which accepts only Normal path components, so `..`, encoded `..` and absolute paths cannot leave the dist dir. A URI that fails to parse yields None, and the response is the index fallback or a 404. The removed test row `/m/../api/v1/tasks` in api.rs is not a coverage loss: the route no longer needs it, because `/m/{*path}` is registered.
- Exposure when off (mobile.rs:157): `serve` returns 404 before any filesystem access, and the 503 "not built" message appears only when enabled. It leaks no path.
- Switch endpoints: GET/PUT /api/v1/mobile are class Dest (class.rs), so a paired device cannot flip the switch or change the tailnet name. Input validation is strict (only *.ts.net labels, no scheme, port or path). A bad saved value is ignored on load, so mobile stays off (fail closed).
- Exempt rows (/m, /m/, /m/{*path}) are limited to GET and serve only static files. The route/class walk test keeps the table complete.
- Cache headers: assets/ is immutable and everything else, including the index and sw.js, is no-cache. This is correct, and a stale service worker cannot be pinned.
- Tauri plist (daemon.rs): the env value is XML-escaped, and the dir comes from the app bundle path, not from user input. DELILAH_MOBILE_DIR is read from the daemon's own environment, which is trusted.

[LOW] crates/delilah-daemon/src/mobile.rs:189
Problem: static responses carry no hardening headers (X-Content-Type-Options: nosniff, Content-Security-Policy, X-Frame-Options/frame-ancestors, Referrer-Policy). The app is served unauthenticated on the tailnet origin, which also hosts the API.
Fix: insert nosniff, a CSP (default-src 'self'), frame-ancestors 'none' and Referrer-Policy: no-referrer on every /m response.

[LOW] crates/delilah-daemon/src/mobile.rs:160
Problem: `mobile_dir` is not canonicalised, and ServeDir follows symlinks inside it. A symlink planted in the dist dir would be served unauthenticated. The dir is the app bundle or an operator-set env var, so exploitation needs prior local write access.
Fix: optional. Document the trust assumption, or canonicalise the dir at load.
