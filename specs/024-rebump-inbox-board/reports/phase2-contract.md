# Phase 2 contract review (edf4597..HEAD)

[OK] NEEDS_YOU list: app/src/api.ts (BLOCKING + failed, branch, base-stale, suggest-review, handoff) <-> inbox_policy.rs needs_you() <-> tests/fixtures/needs_you_kinds.json
Problem: none. All three hold the same 13 kinds. vocab.test.ts compares the TS list to the fixture. The Rust test compares needs_you() to it, going by the test names. I did not run either.
Fix: none.

[OK] blocking_kinds.json: unchanged, and BLOCKING (TS) matches blocking() (Rust, moved into inbox_policy.rs). ItemKind::is_blocking now delegates to it, with the same 8 kinds as before.

[OK] InboxItem.expires_at: app/src/api.ts:720 `expires_at?: string` <-> inbox.rs InboxItem (no field yet)
Problem: none. The client field is optional, and the contract says absence means "never expires". The daemon emits nothing, so old and new sides still agree. JSON is unchanged on the wire.
Fix: when the daemon package lands, add `Option<DateTime<Utc>>` with `#[serde(skip_serializing_if = "Option::is_none")]`, as the contract says. Check that the RFC 3339 format matches `since`.

[RISK] Kind-set drift, pre-existing: inbox_policy::ALL has 20 kinds, including ParentTaskLive and ParentTaskReady. The TS `InboxKind` union (api.ts:538) has 18 and lacks both.
Problem: the client may meet kinds it does not know. This is not caused by this diff. The contract's "unknown kind shown as a plain notice" client test has no coverage yet in this range.
Fix: add that test in the client package, and add the two kinds to `InboxKind` if the daemon emits them.

[RISK] Contract doc example uses kind "merged", which is not in ItemKind or InboxKind.
Problem: the example is misleading. No code is affected.
Fix: use a real notice kind, such as pr-opened, or add the kind when it is introduced.

[RISK, minor] inbox_policy::life() has `#[allow(dead_code)]` placed between the doc comments, which splits them. Cosmetic. Its TTLs (paused 1d, pr-opened/turn-done 2d, others 7d) are daemon-only and are not visible to the client yet.

Not covered yet (later packages): the daemon filtering expired notices, `?include_expired=1`, and a round-trip test for expires_at.

VERDICT: COMPATIBLE
