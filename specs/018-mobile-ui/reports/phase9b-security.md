# Phase 9b security review: WP-16 Face ID passkey (7f5c7d0)

Verdict: no CRITICAL or HIGH. 2 MEDIUM, 3 LOW. The server side is sound. The weaknesses are in how the UI reacts to server state.

## Checked and fine
- RP id and origin: built in `relying_party` (passkey.rs:55-66) from `mobile_config().tailnet_host`, lowercased, with `https://` prepended. No request header is used. It refuses while mobile access is off or the host is unnamed.
- Challenge: the ceremony is removed with `take` (passkey.rs:46) on any finish, successful or not, so it is single use. TTL is 300 s, enforced on `put` and on `take`. The map is capped at 64 entries with oldest-first eviction.
- Ownership: ceremonies and the DB row are keyed by `DeviceCaller.id`, which comes from the token. A device cannot start or finish for another device. `verify_start` offers only that device's own credential, and webauthn-rs checks the credential id against the stored authentication state. The table has an FK with `ON DELETE CASCADE`, so revoking a device removes its passkey. Local callers get 404 (tested).
- Replay and counter: `finish_passkey_authentication` checks the counter. `update_credential` is persisted when it returns `Some(true)`. UV is required by default for passkeys.
- Dependencies (`git diff HEAD~1 HEAD -- Cargo.lock`, compared by package name and version): no existing crate version was replaced or removed. 65 new crates and 17 extra versions of existing crates were added (RustCrypto 0.14 line, base64 0.21.7, indexmap 1.9.3, hashbrown 0.12.3, rand_chacha 0.10, sha1 0.11, synstructure 0.13). `openssl` 0.10.81 was already locked. webauthn-rs-core adds x509-parser and der-parser. Manual check needed: a `cargo audit` pass over the new crates. I could not run it offline.
- Routes: class.rs gives all four routes the `Answer` class. Each is a POST under the device auth layer.

## Findings

[MEDIUM] app/src/mobile/screens/Lock.tsx:164
Problem: any 409 from `verify()` removes the lock for good (`setFaceId(false)`, `setLocked(false)`). 409 is also returned when mobile access is off or has no tailnet host (passkey.rs:59), when the daemon restarted or the ceremony expired between start and finish (passkey.rs:181), and when a stored credential fails to deserialize (passkey.rs:89 `.ok()`). It is also returned when a holder of the same device token spends the open ceremony with a junk `verify/finish`, because `take` consumes it. So a token holder who can race the user's Face ID prompt can drop the lock without an assertion. The UI says only "no passkey".
Fix: treat 409 as "no passkey" only if the server says so, for example `{code:"no_passkey"}` from `verify_start` alone. Give "mobile off" and "no ceremony open" other statuses (503, 410) or a code. On those, keep the lock and show an error or let the user retry.

[MEDIUM] crates/delilah-daemon/src/passkey.rs:141
Problem: `register_finish` replaces the device's passkey without an assertion from the existing one. Anyone with the device token can enroll their own authenticator. The legitimate phone then gets a 400 on every unlock and a 400 when turning it off, so the lock cannot be cleared from the UI. This is a denial of the lock UI, not an access bypass, since the token is never gated.
Fix: when a passkey already exists, require a fresh assertion (a `verify/finish` valid within the last minute) before `register/finish`. Or accept the risk and document it. Offer a way to recover from a stuck lock, such as a "reset lock" action that needs the Mac.

[LOW] app/src/mobile/screens/Lock.tsx:106-110, 155
Problem: "turn off needs assertion" and "locked" are enforced only in client JS and localStorage (`delilah.faceid`). Clearing the key or using devtools removes the lock. This is by design and the copy states it (mobile.ts "No protege el token de acceso..."). The copy says the lock is "asked on coming back", but the lock only triggers on `visibilitychange` to hidden. A cold open is locked only if the flag is still stored.
Fix: none required. Optionally add "an attacker with access to the browser's storage can remove it" to the copy.

[LOW] passkey.rs:68-77 and 133
Problem: `user_id` falls back to an XOR fold for non-UUID ids. Collisions are possible but only for stray ids. `start_passkey_registration` also passes `device.name` as the user name and display name. It is user-set, shown only in the OS prompt, and harmless.
Fix: none needed.

[LOW] passkey.rs:186-190
Problem: the read-modify-write of the counter is not atomic. Two concurrent verify finishes for the same device could store a stale counter. A cloned authenticator would then be detected later or not at all. Because ceremonies are per device and single use, the window is small.
Fix: optional. Update with `WHERE device_id=?` inside a transaction, or serialize per device.

Functional note, not security: turning Face ID off does not delete the server passkey. Re-enabling then sends `excludeCredentials`, so the same authenticator may refuse with InvalidStateError. Consider deleting the row on a successful off, or not sending exclude when the user re-enables.
