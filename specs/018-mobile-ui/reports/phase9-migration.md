# Phase 9 migration review: 0029_push_subscriptions.sql (commit d66f79e)

Engine: SQLite via sqlx, foreign_keys(true) in store.rs:67.

Checked: ordering (0029 follows 0028, new file, no shipped migration edited), schema vs data-model.md "push_subscriptions" (columns, types, PK/FK/cascade all match), 0028 devices (digest_seen_at exists, nullable), subscriptions.rs, inbox.rs digest (494-585).

[LOW] crates/delilah-daemon/migrations/0029_push_subscriptions.sql:4
Problem: ON DELETE CASCADE never fires in practice, because device revoke is a soft delete (revoked_at). Rows of revoked or expired devices stay forever. Harmless, since SELECT filters revoked_at IS NULL and active() filters expiry, but endpoint and keys are kept for dead devices.
Fix: delete the subscription inside the revoke path (or a periodic sweep of expired devices). Optional.

[LOW] crates/delilah-daemon/src/push/subscriptions.rs:178
Problem: get() loads every active subscription and filters in Rust. Fine at personal scale.
Fix: add `AND s.device_id = ?` to the query. Optional.

[LOW] crates/delilah-daemon/src/push/subscriptions.rs:93
Problem: a corrupt `kinds` JSON silently falls back to all-on (unwrap_or_default), and quiet_from/quiet_to that don't parse mean no quiet hours. The CHECK in validate() prevents this at write time, so it is only a defensive default.
Fix: none needed. Optional CHECK(json_valid(kinds)) in a later migration.

[LOW] crates/delilah-daemon/src/inbox.rs:540
Problem: the digest compares `e.at > since` as strings. This works because both sides are Utc::now().to_rfc3339() (store.rs:107, devices.rs:67, digest_seen). It would break if an event were ever stored with a non-UTC offset.
Fix: keep one timestamp format, or add a test with a mixed-format row.

Existing data: new table, no backfill, no locking concern. Nothing NOT NULL is added to a populated table. digest_seen_at is NULL for old rows and falls back to created_at (inbox.rs:540), which is correct.
Deploy order: old code ignores the new table. New code needs the migration, and sqlx runs it at startup. OK.
Reversibility: no down migration. The repo convention is forward-only, and the change is additive, so it is acceptable.
Tests: unit tests use Store::in_memory(), which runs every migration on a fresh DB. Put/replace/delete/revoke are covered. There is no test on a DB with pre-existing rows, but it isn't needed because the table is new. The digest module test exists at inbox.rs:2313.

CRITICAL: 0. HIGH: 0. MEDIUM: 0. LOW: 4.

VERDICT: ✅ SAFE
