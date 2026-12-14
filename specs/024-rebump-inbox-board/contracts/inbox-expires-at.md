# Contract: `expires_at` on `GET /api/v1/inbox`

Producer: `crates/delilah-daemon/src/inbox.rs` `InboxItem` (serde). Consumer: `app/src/api.ts` `InboxItem`.

```jsonc
// notice item
{ "id": "merged:T-1:pr:1733200000000", "kind": "merged", "since": "2026-12-03T10:00:00Z",
  "expires_at": "2026-12-05T10:00:00Z" }
// decision item: field absent
{ "id": "permission:T-1:abc:1733200000000", "kind": "permission", "since": "..." }
```

Rules
- Additive and optional: old clients ignore it; new clients treat absence as "never expires".
- RFC 3339 UTC, same format as `since`.
- Expired notices are not returned at all (the daemon filters), so clients never need to hide them.
- Endpoints `dismiss`, `clear`, `restore` unchanged. Spec E's fields (`pr`, `reason`, …) are not touched.
- Fixtures: `blocking_kinds.json` (unchanged) pins blocking kinds; new `needs_you_kinds.json` pins the counted/no-expiry set. Rust `Option<DateTime<Utc>>` + `skip_serializing_if`; TS `expires_at?: string`.
- `GET /api/v1/inbox?include_expired=1` (optional query) also returns notices expired within 7 days; default unchanged. A client test covers an unknown kind shown as a plain notice.
