-- Paired remote devices (spec 018). Only the SHA-256 of the token is stored; revoke is a
-- soft delete so the desktop can show history.
CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    lang TEXT NOT NULL DEFAULT 'es',
    created_at TEXT NOT NULL,
    last_seen_at TEXT,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    digest_seen_at TEXT
);
