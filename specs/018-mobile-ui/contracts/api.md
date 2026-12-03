# API contract additions (018)

Additive to `crates/delilah-daemon/src/api.rs` ↔ `app/src/api.ts`. Old clients keep working.
Errors use the existing `ApiError` JSON `{ "error": "…" }`.

## Auth rules (all routes)

| Caller | How it is recognised | Rule |
|---|---|---|
| Local | `Host` is loopback **and** no proxy marker (`X-Forwarded-*`, `Forwarded`, `Tailscale-User-*`) | Today's rules: app origins only, no token |
| Remote | `Host` == mobile `tailnet_host`, mobile on | `Origin` absent or with host == `tailnet_host`; `Authorization: Bearer <token>` (HTTP) or `Sec-WebSocket-Protocol: delilah.v1, <token>` (WS; server selects `delilah.v1`) |
| Other | anything else (incl. a proxy marker with a non-tailnet `Host`, or mobile off) | 403 (today) |

Remote: no/invalid/expired/revoked token → **401** (before upgrade on WS). Device on a
destructive-config or unclassified route → **403**. Exempt from the token: `GET /m/*` (static) and
`POST /api/v1/devices/pair`.

## Devices (US0a)

| Method | Path | Class | Body → Response |
|---|---|---|---|
| POST | `/api/v1/devices/pairing` | destructive-config (desktop) | → `{code, qr_url, expires_at}` |
| POST | `/api/v1/devices/pair` | exempt, rate limited | `{code?, secret?, name, lang}` → `{device_id, token}` (token once); 400 bad input, 401 wrong/expired, 429 rate |
| GET | `/api/v1/devices` | destructive-config | → `[{id, name, created_at, last_seen_at, expires_at}]` |
| DELETE | `/api/v1/devices/{id}` | destructive-config | → 204 |
| GET | `/api/v1/devices/me` | read (device) | → `{id, name, lang}`; 404 for local callers |

## Mobile settings (US0b)

| Method | Path | Class | Body → Response |
|---|---|---|---|
| GET | `/api/v1/mobile` | destructive-config | → `{enabled, tailnet_host (string or null when unset), serve_command, last_remote_at}` |
| PUT | `/api/v1/mobile` | destructive-config | `{enabled, tailnet_host}` → same as GET; 400 if invalid |
| GET | `/m/`, `/m/*` | exempt | static mobile app; SPA fallback; 404 when mobile off; 503 when not built |

## Read additions

| Method | Path | Response |
|---|---|---|
| GET | `/api/v1/usage` | existing fields + `agents: [{agent, label, windows: Record<string, UsageWindow> \| null}]` |
| GET | `/api/v1/projects/{name}/branches` | `{default: string, branches: string[]}` (≤ 200) |
| GET | `/api/v1/tasks/{key}/history?before=<id>&limit=<n≤100>` | `{events: [{id, at, kind, summary}], next: id \| null}` |
| GET | `/api/v1/inbox/digest` | device only: `{since, items: [{task, title, kind, outcome, at}]}` |
| GET | `/api/v1/mac` | `{keep_awake: bool, since: string \| null}` |

## Answer additions

| Method | Path | Body → Response |
|---|---|---|
| POST | `/api/v1/inbox/digest/seen` | → 204 |
| POST | `/api/v1/sessions/stop-all` | → `{stopped: n}` (ships in step 2) |
| POST | `/api/v1/mac/keep-awake` | `{on: bool}` → `{keep_awake, since}` |
| PUT | `/api/v1/push/subscription` | device only: `{endpoint, keys:{p256dh, auth}, kinds, quiet_from, quiet_to}` → 204 |
| DELETE | `/api/v1/push/subscription` | → 204 |
| GET | `/api/v1/push/vapid` | (read) → `{public_key}` |
| POST | `/api/v1/push/test` | → 204; 409 if no subscription |
| POST | `/api/v1/passkey/register/start` · `/finish` | WebAuthn ceremony JSON |
| POST | `/api/v1/passkey/verify/start` · `/finish` | WebAuthn ceremony JSON → `{ok}` |

## Launch additions

| Method | Path | Body → Response |
|---|---|---|
| POST | `/api/v1/tasks` | existing + optional `base_branch` (and 016's `agent`); a device caller is logged with its name |
| POST | `/api/v1/tasks/{key}/sessions`, `/api/v1/projects/{name}/sessions` | device: `kind: "shell"` → **403** (a shell runs commands on the Mac); a Claude session opened from a device is always read-only, whatever `read_only` asks (`allow-edits` is desktop-only) |
| POST | `/api/v1/sessions/{id}/reply` | **409** for a shell session, for any caller |
| POST | `/api/v1/tasks/{key}/attachments` | raw body with its `Content-Type` (png/jpeg/heic/webp by magic bytes, ≤ 10 MB) → `{path}`; 413 too big, 415 type, 409 no workspace yet |

## Existing routes used by the phone (class only, no shape change)

inbox list/dismiss, asks answer/release, permissions answer, tasks list/get, phase, handoff,
saving-mode, autopilot, autofix, done, reopen, sessions reply/messages/stop/close, changes, diff,
prs, jira issue, events WS, terminal WS (device: no input, no resize).
