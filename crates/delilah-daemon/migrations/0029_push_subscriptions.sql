-- Web Push subscription of a paired device (spec 018): one per device. Revoking the device
-- stops pushes (the sender joins on valid devices); a 404/410 from the push service deletes the row.
CREATE TABLE push_subscriptions (
    device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    -- JSON: {"permission":true,"question":true,"plan":true,"done":true,"failed":true}
    kinds TEXT NOT NULL,
    -- HH:MM local time; both null = no quiet hours
    quiet_from TEXT,
    quiet_to TEXT,
    updated_at TEXT NOT NULL
);
