## WP-16 — done
Tasks:    T072 ✓, T073 ✓, T074 ✓
Files:    crates/delilah-daemon/Cargo.toml, Cargo.lock — `webauthn-rs` 0.6.2 (default features; openssl-sys was already in the tree via web-push; network and build worked). Cargo.lock: +1050/-34 (the 34 removals are re-resolved existing entries)
          migrations/0030_device_passkeys.sql — `device_passkeys(device_id PK FK ON DELETE CASCADE, credential, created_at)`; one per device, re-register replaces
          src/passkey.rs (new) — 4 handlers (register/verify start/finish), in-memory ceremonies (5 min TTL, cap 64, spent on finish), RP id = tailnet host, origin https://<tailnet>; 409 while mobile is off or has no tailnet name
          src/api.rs, src/auth/class.rs (4 rows, Answer), src/lib.rs (`mod passkey;`), src/state.rs (`passkeys` field) 
          app/src/api.ts (+4 calls, types), api.test.ts; app/src/mobile/screens/Lock.tsx (+test) — `FaceId` screen (#/face-id) and `LockGate`; router.ts (+test) route `face-id`; MobileApp.tsx — gate wraps Paired; mobile.css; i18n/en/mobile.ts (7 strings)
Tests:    Rust passkey (7): options carry rp id = tailnet, no RP while off/unnamed, verify start 409 without passkey, junk/unstarted finish refused and ceremony spent, local caller 404, cascade delete, ceremony TTL/cap. Router-walk tests pass. Lock.test (13): base64url, register flow and wire format, failed register stays off, turning off needs an assertion, no-passkey browser, gate off/on-open/relock on hidden/refused/409/token untouched. `CARGO_INCREMENTAL=0 cargo test -p delilah-daemon`: 1275+8 pass. `npx tsc --noEmit && npx vitest run`: 1592 pass (141 files); `npm run build:mobile`: 153.0 KB gzip (limit 250).
Notes:
- A real attestation/assertion cannot be produced in tests (no software authenticator dependency added), so the success path of finish is not covered in Rust; only the refusal paths. Needs a manual check on an iPhone over HTTPS.
- Token never gated: the gate only hides the mounted app (`hidden`, live feed stays up) and reads/writes only `delilah.faceid`; UI copy says it does not protect the token. Test asserts the token key is untouched.
- The switch lives on the `#/face-id` screen (More.tsx already links it, so More.tsx is unchanged). Turning it off requires a valid assertion. State is a localStorage flag `delilah.faceid`; no GET route for "has passkey". If verify/start answers 409 (no passkey on the Mac), the lock is dropped rather than leaving the phone stuck.
- Stored passkey signature counter is updated after each successful assertion.
- T074: the coverage test was green with no missing push/Avisos strings. Gotcha: vitest's fs module cache made coverage.test.ts stale after adding a file; `npx vitest --clearCache` fixed it.
- Pre-existing warning run.rs:2582, not mine.
