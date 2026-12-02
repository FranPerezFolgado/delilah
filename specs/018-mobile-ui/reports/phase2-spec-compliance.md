## Spec compliance — Phases 1-2 (Setup + US0a, T001-T022), diff 3f1da41..HEAD

Checks run: `cargo test -p delilah-daemon --lib` 1213 passed; `vitest run src/settings/Devices.test.tsx` 8 passed.

Covered: T001-T022 all present. US0a scenarios 1-6 covered:
- Pair/redeem single use, 5 wrong tries, 5 min TTL, rate limit 5/min per source and 20/min global -> 429 (auth/pairing.rs:11-15, 113-150; tests in pairing.rs).
- 401 without/invalid/revoked token on HTTP and sockets (api.rs guard; events.rs, live.rs and terminal.rs subprotocol tests).
- 403 for destructive/unmatched routes (auth/class.rs enforce, fail closed, router-walk test).
- Terminal read-only for devices (terminal.rs read_only; test a_device_watches_but_cannot_type_or_resize).
- Revoke soft-deletes, list hides revoked (auth/devices.rs:143-157).
- SC-002 golden test mobile_off_keeps_every_refusal_case (api.rs tests); proxy-marker test.
- Migration 0028_devices.sql matches data-model columns. Sliding 30-day expiry and 1/min touch throttle (devices.rs:121-139).
- Desktop: Devices.tsx list, revoke with confirm, QR + 6-digit code + 5 min countdown, mounted in SettingsView.tsx:313; api.ts types; qr.ts with Reed-Solomon test.
- Docs: decision 112, architecture.md, status.md updated.

Missing: none.

Extra: none significant (is_token_exempt already allows GET /m, /m/*, ahead of US0b; harmless, no route exists yet).

Deviates (all LOW):
- LOW: device name limit is 80 chars (auth/api.rs `chars().count() > 80`); data-model.md says 1-60.
- LOW: `lang` is limited to en|es and defaults to "en", while the column default is 'es' and data-model says "push text language". Other i18n languages would be rejected.
- LOW: the pairing rate-limit source key comes from client-controllable headers (X-Forwarded-For), so a per-source bucket can be dodged; the 20/min global limit and 5 wrong-tries cap still bound brute force.
- INFO: the mobile config can only be set via AppState::set_mobile_config; nothing reads the `mobile` setting yet. That is US0b (T026+), out of scope.

Untested: no gaps found for FR in scope. The "redeem body never logged" claim in T010 has no explicit test (code review: the body is not logged).

VERDICT: COMPLIANT (0 CRITICAL, 0 HIGH, 3 LOW)
