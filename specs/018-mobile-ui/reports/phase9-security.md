# Phase 9 security review: WP-14 Web Push (d66f79e)

Verdict: one HIGH (SSRF host filter is bypassable), two MEDIUM, two LOW. No secrets issue.

## Findings

[HIGH] crates/delilah-daemon/src/push/subscriptions.rs:123-140
Problem: `validate` blocks private targets by hostname text only, so an authenticated device can store an endpoint the daemon then POSTs to on an internal host. Bypasses: `https://127.1/` or `https://0x7f.1/` (not parsed by `IpAddr`, contain a dot, resolved by getaddrinfo to loopback); `https://localhost./` (trailing dot defeats the `localhost` match); any public DNS name pointing at 127.0.0.1/10.x/169.254.169.254 (e.g. `127.0.0.1.nip.io`, or an attacker domain, which also allows DNS rebinding since the check happens once at PUT and the connection resolves again at send time). Any port is accepted. Result: blind POST (encrypted body, VAPID Authorization header) to internal HTTPS services, plus an error oracle via finding 2.
Fix: (a) allowlist push-service hosts (fcm.googleapis.com, updates.push.services.mozilla.com, *.notify.windows.com, web.push.apple.com, *.push.apple.com) and require port 443 and no userinfo; or (b) if a generic host must work, use a custom hyper connector that resolves and rejects loopback/private/link-local/CGNAT/ULA/mapped addresses at connect time (this also fixes rebinding), and strip a trailing dot before the checks. Re-validate stored endpoints in `Real::deliver` too (rows already in the DB).

[MEDIUM] crates/delilah-daemon/src/push/send.rs:249-252
Problem: `POST /api/v1/push/test` returns `the push service refused it: {e}` to the caller. The web-push error text (EndpointNotFound/NotValid, ServerError, timeout vs refused) lets a device probe internal hosts and ports through finding 1.
Fix: return a generic 502 message and log the detail; keep Gone vs Failed only.

[MEDIUM] crates/delilah-daemon/src/push/send.rs:221 and src/push/mod.rs:60,97
Problem: no rate limit on `/push/test` (class Answer) and sends are sequential. Each call makes an outbound request of up to 15 s (SEND_TIMEOUT). In `notify_new` (send.rs:144) one slow or hanging endpoint stalls delivery to every other device, and the scan loop is serial too. A device pointed at a tarpit can delay everyone's pushes. The `scan` loop has no cap on subscriptions either (one per device, so bounded by paired devices).
Fix: per-device cooldown on test (e.g. 1 per 10 s, 429), send concurrently with a shorter timeout (5 s) via `join_all`/`JoinSet`.

[LOW] crates/delilah-daemon/src/push/mod.rs:58
Problem: VAPID subject is the placeholder `mailto:delilah@example.com`; push services may rate-limit or block on it, and it is not configurable. Not exploitable.
Fix: make it a config value.

[LOW] crates/delilah-daemon/src/push/subscriptions.rs:60-70 (Keys), validate
Problem: p256dh/auth are only length-checked (<=512), not decoded. Garbage is rejected later at send (`build_message` error, logged as warn on each event, never removed).
Fix: base64url-decode and check p256dh is 65 bytes starting with 0x04 and auth is 16 bytes at PUT time.

## Checked and fine

- VAPID private key: stored via `Secrets` (macOS Keychain; Memory only in tests) under `vapid-private-key`, cached in `PushState` mutex. Never logged (no tracing of key/vapid; failures log `e` from Keychain only) and the only route that touches it, `GET /push/vapid`, returns just the public key. The Keychain write only happens when the key is missing or unparsable. Non-macOS builds return an error rather than writing a file. Note: an unparsable stored key is silently replaced, which invalidates every subscription (they then fail until re-subscribed); not a security issue.
- Redirects: the hyper-based web-push client does not follow redirects; a 3xx is reported as a failure. Timeout is 15 s on the whole send.
- Content-free payload: title is `{task key} needs a permission` etc., tag is the inbox item id, url is `/m/#/inbox/{id}`, badge is a count. No agent text, no file paths, no failure reason (a test asserts this). Body is aes128gcm-encrypted to the device keys.
- Ownership: PUT/DELETE/test/digest take `DeviceCaller` and key every query on `device.id` from the authenticated token, never from the body or path, so a device can only write, delete or test its own subscription (one row per device, ON CONFLICT upsert). Revoking a device removes pushes (join on `revoked_at IS NULL`, plus ON DELETE CASCADE) and expired devices are filtered.
- SQL: all queries are parameterised.
- Route classes (auth/class.rs): digest GET Read, digest/seen POST Answer, push subscription PUT/DELETE Answer, vapid GET Read, test POST Answer. Reasonable: they change only the caller's own notification settings; Answer is the lowest class that fits a write for a paired phone. Routes are present in both the router and the CLASSES table.
- Size limits: endpoint <=2048, keys <=512, strict time format, JSON body bounded by axum's default 2 MB limit.
