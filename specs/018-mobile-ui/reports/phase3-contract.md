# Phase 3 contract review: GET/PUT /api/v1/mobile

Producer: crates/delilah-daemon/src/mobile.rs (MobileView, PutBody, validate).
Consumers: app/src/api.ts:931-937,1048-1051 (MobileSettings, api.mobile/setMobile), app/src/settings/Mobile.tsx.
Spec: specs/018-mobile-ui/contracts/api.md:32-33.

[BREAKING] GET/PUT response `tailnet_host` nullability — mobile.rs:~100 (MobileView.tailnet_host: Option<String>) <-> app/src/api.ts:934 (`tailnet_host: string`), app/src/settings/Mobile.tsx:24,40,71
Problem: With nothing saved (first run, the default) or when turned off with an empty name, the daemon sends `"tailnet_host": null`; the TS type says `string`. Mobile.tsx:24 does `setHost(c.tailnet_host)` so the controlled input gets `null` (React controlled/uncontrolled warning), and on blur (Mobile.tsx:71) `host.trim()` is only reached when cfg.enabled, but `setHost(null)` then any typing/state read of `host.trim()` in save (Mobile.tsx:38) throws TypeError. The tests mock `""`, so they hide it.
Fix: type it `tailnet_host: string | null` in api.ts and use `c.tailnet_host ?? ""` (lines 24, 40) and `(cfg.tailnet_host ?? "")` at line 71; add a test with `tailnet_host: null`. Alternatively make the daemon serialize `""` (but contracts/api.md and tests assert null-ish Option; prefer the client fix).

[OK] PUT request — client sends `{enabled, tailnet_host: string}`; PutBody has `tailnet_host` with serde default, so absent/null/"" are all accepted; empty with enabled=true gives 400 via ApiError::bad_request (matches "400 if invalid" in contracts/api.md:33; api.ts:1049 documents it).

[OK] GET/PUT field names — enabled, serve_command, last_remote_at (Option<String>, RFC 3339, null if none) match api.ts and contracts/api.md:32 exactly. No renames; both verbs return the same shape as documented.

[RISK] Stored setting row — mobile.rs Stored has serde defaults on both fields, tolerant of old/partial rows; invalid saved value is ignored with a warning (off). Fine. Note PUT validate lowercases/trims the host, so the response may differ from what was sent; the client already re-reads it via setHost(c.tailnet_host) (OK once the null fix lands).

[RISK] Spec vs doc — contracts/api.md:32 does not say tailnet_host is nullable; update it to `tailnet_host: string | null` to match the producer.

VERDICT: ⚠️ NEEDS CARE (one HIGH client-side mismatch: null tailnet_host vs string type)
