# Phase 9b review: migration 0030 + passkey storage + contract (commit 7f5c7d0)

Scope: crates/delilah-daemon/migrations/0030_device_passkeys.sql, crates/delilah-daemon/src/passkey.rs,
specs/018-mobile-ui/data-model.md and contracts/api.md, the 4 routes in api.rs, app/src/api.ts. SQLite/sqlx.

## Migration

Ordering OK (0030 follows 0029; no shipped migration edited). New table, no existing data, no rewrite or
lock risk. FK to devices(id) with CASCADE matches 0029 style. NOT NULLs are all written by the only INSERT.
Down migration: none; the repo has none for any migration (forward-only), acceptable. Old code on the new
schema is fine (additive table). Not verified: whether a fresh-DB/with-rows migration test exists beyond
the in-memory store used by passkey tests (those do run all migrations).

[LOW] specs/018-mobile-ui/data-model.md:63-69
Problem: the doc table lists `device_id TEXT FK` without PRIMARY KEY, while the SQL has it as PK (needed
by `ON CONFLICT(device_id)` in passkey.rs:103).
Fix: mark device_id as PK ("one passkey per device") in data-model.md.

[LOW] migrations/0030_device_passkeys.sql:5
Problem: revoke is a soft delete (devices.revoked_at, see 0028), so ON DELETE CASCADE never fires and a
revoked device keeps its passkey row. Routes are behind the device guard so no access results.
Fix: acceptable; optionally purge on revoke or document it.

## Storage code (passkey.rs)

[MEDIUM] crates/delilah-daemon/src/passkey.rs:130-133
Problem: register_start passes the existing credential id as excludeCredentials. On the same authenticator
(the phone's platform Face ID), the browser then refuses to create a new credential, so "a new
registration replaces it" (migration comment, FR-051) cannot happen on the device that holds it; the user
is stuck unless the old credential is deleted on the phone.
Fix: pass `None` for exclude (the upsert already replaces the row), or add a way to delete the passkey.

[LOW] crates/delilah-daemon/src/passkey.rs:89
Problem: `serde_json::from_str(&c).ok()` turns an unreadable stored credential (e.g. after a webauthn-rs
upgrade changes the format) into "no passkey" with no log; verify_start then answers 409 forever.
Fix: log a warning when parsing fails.

[LOW] crates/delilah-daemon/src/passkey.rs:186-190
Problem: read-then-UPDATE of the counter after verify_finish can overwrite a passkey registered in between
(old credential written back over the new one). Window is tiny, single user.
Fix: `UPDATE ... WHERE device_id = ? AND credential = <old json>` or do both in one transaction.

[LOW] crates/delilah-daemon/src/passkey.rs:34-43
Problem: ceremony state is in memory and keyed by device only, so a daemon restart between start and
finish returns 409 (acceptable, documented as short-lived); a second start replaces the first (fine).
Fix: none needed.

## Contract (contracts/api.md:57-58 vs api.rs:173-188, api.ts:1093-1113)

Routes, methods and paths match in all three places; class table (auth/class.rs:98-101) lists all four as
Answer. api.ts types match handlers: start returns the creation/request options object (`publicKey`),
finish takes the credential JSON and returns `{ok: true}`; the 409 on verify/start with no passkey is noted
in api.ts and the handler.

[LOW] specs/018-mobile-ui/contracts/api.md:57-58
Problem: the contract does not list the error statuses the handlers return (409 mobile off / no open
ceremony / no passkey, 400 refused attestation or assertion) nor that register/finish also returns `{ok}`.
Fix: add "→ `{ok}`; 409 mobile access off, no open ceremony or (verify) no passkey; 400 refused" to both rows.

[LOW] app/src/api.ts:1094
Problem: `PasskeyOptions` types only `publicKey`; fine for the client, but the 409 for "mobile access off"
and "no passkey" share a status, so the UI cannot tell them apart without parsing the message.
Fix: optional; only matters if the UI needs different copy.

## Findings count
CRITICAL 0, HIGH 0, MEDIUM 1, LOW 6

VERDICT: ⚠️ NEEDS CARE
