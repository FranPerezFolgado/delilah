# Phase 1-2 contract review (3f1da41..HEAD)

[OK] POST /devices/pairing -> {code, qr_url, expires_at} — auth/api.rs:21-45 <-> api.ts:931 (Pairing). Field names/types match; expires_at is RFC 3339 string.
[OK] GET /devices -> Device[] — auth/api.rs:122-146 <-> api.ts:923. Fields match (last_seen_at nullable); token/token_hash not leaked (tested). Revoked rows hidden (devices.rs:157).
[OK] DELETE /devices/{id} -> 204/404 — auth/api.rs:150 <-> api.ts:1041. request<null> handles empty body (api.ts:~910).
[OK] POST /devices/pair -> {device_id, token}; 400/401/429 as in contracts/api.md; ApiError shape `{error}` is preserved. Exempt-from-token is via api.rs:363 (method+path exact).
[OK] Migration 0028_devices.sql — new table only, no touch to existing data; columns match data-model.md. Reversible by DROP TABLE (no down-migrations in this repo; no later FKs yet).

[RISK] Pair `name` length — auth/api.rs:62 allows 1..80 chars; data-model.md:13 says 1-60. Fix: align one side (code or doc).
[RISK] Pair `lang` default — code defaults to "en" (auth/api.rs:66) while column default and data-model say 'es'. Contract api.md says `lang` is required in the body. Fix: pick one default; document that lang is optional.
[RISK] GET /api/v1/devices/me ({id,name,lang}) is listed in contracts/api.md but no route exists in api.rs:253-256 (also no class row). Fix: implement in the phase that needs it (mobile client) or mark it as pending in api.md; consumers must not rely on it yet.
[RISK] Pairing 400 for "mobile off" has no TS-side typed reason; Devices.tsx shows the message only. Acceptable.

No CRITICAL or HIGH findings. No TS-side types for pair (mobile client not built yet in this range).

VERDICT: ✅ COMPATIBLE (3 low RISK doc/default mismatches)
