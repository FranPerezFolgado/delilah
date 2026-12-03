-- Face ID passkey of a paired device (spec 018, FR-051): one per device, a new registration
-- replaces it. `credential` is the serialized webauthn-rs Passkey (public key and counter,
-- no secret). It only unlocks the phone's UI; it never replaces the device token.
CREATE TABLE device_passkeys (
    device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
    credential TEXT NOT NULL,
    created_at TEXT NOT NULL
);
