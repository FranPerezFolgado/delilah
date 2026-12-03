# Data model: Remote control from the phone (018)

All migrations are additive (new tables, nullable columns). **Numbers are taken when each step
lands** (the next free one on `main` at that moment): 016-agent-providers already uses `0028`, and
each table is created only in the step that uses it. Names below are without number. Mobile off
leaves every new table empty and unread.

## `devices` (step 0a)

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | uuid v4 |
| name | TEXT NOT NULL | 1–60 chars, given at pairing |
| token_hash | TEXT NOT NULL UNIQUE | hex SHA-256 of the token |
| lang | TEXT NOT NULL DEFAULT 'es' | push text language |
| created_at | TEXT NOT NULL | RFC 3339 |
| last_seen_at | TEXT | throttled to 1/min |
| expires_at | TEXT NOT NULL | created/last use + 30 days (sliding) |
| revoked_at | TEXT | set by revoke; non-null → 401 |
| digest_seen_at | TEXT | "Mientras no estabas" mark |

Valid token ⇔ `revoked_at IS NULL AND expires_at > now`. Revoke is a soft delete so the
desktop can show history; revoked rows are hidden from the default list.

## Pairing (in memory, not persisted)

`{code: 6 digits, secret: 32 bytes b64url, expires_at: now+5 min, wrong_tries: 0..5}`; at most
one open. States: `issued → redeemed` (creates a Device) | `issued → expired` (time or 5 wrong
tries) | `issued → replaced` (a new pairing started). A daemon restart drops it (acceptable: the
user starts a new one).

## Mobile settings (`settings` table, existing)

Key `mobile` → `{"enabled": bool, "tailnet_host": "<mac>.<tailnet>.ts.net" | null}`.
Validation: `tailnet_host` must end in `.ts.net`, no scheme, no port; `enabled` requires a host.
Exposed to the daemon as a `watch::Receiver<MobileConfig>` snapshot.

## Caller (request extension, not stored)

`Caller::Local | Caller::Device { id, name }`, set by the guard; read by the class layer, the
terminal handler, the launch log (FR-021) and device-scoped routes (digest, push, passkey).

## Permission class (code, not stored)

`enum Class { Read, Answer, Launch, DestructiveConfig }`, one per `(method, matched path)` in a
data table in `auth/class.rs` (one row per method). Unclassified or no matched path → refused
to devices.

## `push_subscriptions` (step 6)

| Column | Type | Notes |
|---|---|---|
| device_id | TEXT PK FK devices(id) ON DELETE CASCADE | one subscription per device |
| endpoint | TEXT NOT NULL | Web Push endpoint URL |
| p256dh, auth | TEXT NOT NULL | subscription keys |
| kinds | TEXT NOT NULL | JSON `{"permission":true,"question":true,"plan":true,"done":true,"failed":true}` |
| quiet_from, quiet_to | TEXT | `HH:MM` local time; both null = no quiet hours |
| updated_at | TEXT NOT NULL | |

A 404/410 from the push service deletes the row. Revoking the device stops pushes (the sender
joins on valid devices).

## `device_passkeys` (step 7)

| Column | Type | Notes |
|---|---|---|
| device_id | TEXT FK devices(id) ON DELETE CASCADE | |
| credential | TEXT NOT NULL | serialized `webauthn-rs` Passkey |
| created_at | TEXT NOT NULL | |

## Project templates (project settings JSON, existing)

`templates: [{ "name": string(1–40), "text": string(≤ 4000) }]`, max 20 per project.

## Task additions

- `NewTask.base_branch: Option<String>` (request only; validated against the project's branch
  list; absent = today's base).
- `NewTask.agent` comes from 016.
- Attachments: files under `<workspace>/.delilah/attachments/`, no table.

## History and digest (derived, no table)

From `task_events (task_key, id, …)`: history = that task's events, newest first, paged by id;
digest = events of all tasks after `devices.digest_seen_at`, grouped per task.
