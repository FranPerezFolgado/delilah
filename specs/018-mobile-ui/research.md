# Research: Remote control from the phone (018)

Inputs: [spec.md](spec.md), [008 research](../008-mobile-access-analysis/research.md) (R1–R9),
[008 device-auth contract](../008-mobile-access-analysis/contracts/device-auth.md), and a map of
the code on `main` at 3f1da41 (paths below). Decisions already taken in 008 (Tailscale `serve`,
tailnet only, per-device tokens, QR pairing, permission classes, read-only terminal) are not
re-argued here; this file resolves what 008 left open and what the 018 UI needs.

## Code facts the plan relies on

- Router: `crates/delilah-daemon/src/api.rs:31` (`router`), routes at `api.rs:42-264`, all under
  `/api/v1` plus `/hooks/claude*`. CORS allow-list `APP_ORIGINS` (`api.rs:25-29`) + the preview
  origin. One `middleware::from_fn` guard (`api.rs:266-305`): non-app `Origin` → 403; non-loopback
  `Host` → 403 (`is_loopback_host`, `api.rs:309`). It wraps WebSocket upgrades too.
- No static files are served; no auth exists ("The API has no authentication", `api.rs:271`,
  `config.rs` `addr`).
- Events: `api.rs:177` → `events::stream` (`events.rs:70`, WebSocket). Terminal sockets:
  `api.rs:55` (task) and `api.rs:109` (session); input gated by `live.accepts_input()`
  (`terminal.rs:61-62, 92-94`); **`resize` is not gated** (`terminal.rs:96-98`).
- Usage: `GET /api/v1/usage` (`actions.rs:219`) returns `UsageReport { at, task, rate_limits }`
  (`state.rs:23-27`), Claude-only.
- No branches route on projects (`api.rs:225-246`); no keep-awake; no stop-all; no upload (only
  `GET /tasks/{key}/image`, `api.rs:219`); `task_events` table exists per task (`0001_tasks.sql:12`).
- `POST /tasks/{key}/saving-mode` exists (`api.rs:182-185`) — resolves the spec's "confirm saving
  mode endpoint".
- Plan approval goes through `POST /tasks/{key}/handoff` (`handoff.rs:675`).
- UI: one Vite entry (`app/index.html` → `src/main.tsx`, hash switch for `#playground`/`#tray`);
  `app/vite.config.ts` has no multi-entry. i18n: `t("<Spanish source>")` with English dictionaries
  in `app/src/i18n/en/`; `app/src/i18n/coverage.test.ts` scans every `.ts/.tsx` under `src/`, so a
  new `src/mobile/` tree is covered automatically. Languages: `es`, `en`.
- Keychain access exists in the daemon (`security-framework = "3"`).
- Latest migration `0027_pr_per_url.sql`; next is `0028`.
- Agent providers (016, PR #56, branch `016-agent-providers`) add `GET /api/v1/agents`
  (`providers::list_agents`); not on `main` yet.

## R1. How the daemon serves the mobile app

**Decision**: a separate Vite build (`app/mobile.html` → `src/mobile/main.tsx`, `base: "/m/"`,
`outDir: dist-mobile`) served by the daemon from a directory with `tower-http` `ServeDir` under
`/m`, with SPA fallback to `index.html`. The directory comes from config
(`DELILAH_MOBILE_DIR`); the Tauri app ships `dist-mobile` as a resource and passes its path to the
sidecar daemon; a preview points it at `app/dist-mobile`. If the directory is missing, `/m` answers
503 "mobile app not built" (no crash).

**Rationale**: FR-001 forbids loading one bundle on the other device; a second HTML entry gives
two independent bundles from one project, sharing `api.ts`, `i18n`, `phases.ts` and CSS tokens
(FR-002). Serving from disk keeps the daemon build independent of `npm` (cargo tests stay fast),
and the desktop bundle (`dist/`, Tauri) is untouched.

**Alternatives**: embedding with `rust-embed`/`include_dir` (couples `cargo build` to a prior
`npm run build`; CI and tests would need the UI built); a hash route inside the desktop bundle
(loads the desktop bundle on the phone, against FR-001); a separate static server (008 R4: one more
process, version drift).

## R2. Local vs remote, and the one switch

**Decision**: the guard becomes a classifier that runs before any handler:

0. **Proxy markers first**: any of `X-Forwarded-For`, `X-Forwarded-Host`, `Forwarded`,
   `Tailscale-User-Login`/`-Name`/`-Profile-Pic` present → the request came through a proxy
   (`tailscale serve` sets them) and is **never local**, whatever its `Host` says. It is handled by
   rule 2 if mobile is on and the `Host` is the tailnet name, else 403. This closes a tailnet peer
   sending `Host: localhost` through `serve` (the daemon sees 127.0.0.1 as the peer). The headers
   only ever **demote** trust, never grant it (FR-066 holds). Router tests: `Host: 127.0.0.1` +
   each marker → 401/403, never 200 without a token. The 008 experiment saw `serve` forward the
   original `Host` and `Tailscale-User-*`; the first task of step 0b re-checks with a real
   `serve` which markers arrive and records them here.

   **T023 (WP-07): unverified: no Tailscale available.** `tailscale` is installed on the build
   machine but reports "Tailscale is stopped" (not logged in to a tailnet), so a real
   `tailscale serve` against a preview was not run and no header was observed. The marker list
   above (`X-Forwarded-For`, `X-Forwarded-Host`, `Forwarded`, `Tailscale-User-*`) is kept as
   designed; re-check on a machine with a running tailnet before relying on it.
1. `Host` loopback and no proxy marker → **local**: today's rules (app origins only, no token).
2. `Host` == configured tailnet name **and** mobile on → **remote**: `Origin`, if present, must have the tailnet name as its host (any scheme or port, so a
   preview over plain HTTP works; a foreign page cannot send that `Host` and that `Origin` together); a valid device token is mandatory (except the pairing redeem route and
   the static `/m` files, which carry no data). The request gets a `Caller::Device(id)` extension.
3. Anything else → 403, as today.

Mobile settings (tailnet name, switch) live in the `settings` table and are read on each request
from an in-memory snapshot (`watch` channel) refreshed when the setting changes, so turning the
switch off takes effect on the next request with no restart.

**Rationale**: 008 R3 rule "tailnet Host only while token enforcement is on" becomes a single
branch of one function: there is no code path that accepts the tailnet host without the token
check. Mobile off makes branch 2 unreachable (SC-002).

**Alternatives**: a second listener/port for remote (two routers to keep in sync, and `serve`
needs one port anyway); trusting `Tailscale-User-Login` (forgeable locally; kept as a logged hint
only, FR-066).

## R3. Token transport and storage

**Decision**: 32 random bytes, base64url, prefixed `dlh_`; stored as SHA-256 (a slow hash is not
needed for 256-bit random secrets). HTTP: `Authorization: Bearer`. WebSocket:
`Sec-WebSocket-Protocol: delilah.v1, <token>`; the server checks it at the upgrade and answers with
`delilah.v1` as the selected subprotocol. Lifetime 30 days sliding; `last_seen_at` written at most
once a minute per device (in-memory throttle). The phone keeps the token in `localStorage` of the
`/m` origin (an installed iOS web app has its own storage), never a cookie (no CSRF surface).

**Alternatives**: cookies (CSRF; `SameSite` behaviour in iOS standalone apps is uneven);
first-message auth on sockets (changes the terminal protocol, 008 contract rejects it).

## R4. Permission classes

**Decision**: a data table in `auth/class.rs`, `&[(Method, "/api/v1/…" path pattern, Class)]`,
**one entry per method** (a path mixing GET read and DELETE destructive has two rows). `api.rs`'s
`.route(...)` calls stay as they are (no 95-route rewrite); a test walks the router's routes and
fails if any `(method, path)` has no row, or a row matches no route; a layer looks up the matched route
(axum `MatchedPath`) and, for `Caller::Device`, refuses `DestructiveConfig` (403) and any route
**missing** from the table (fail closed, FR-064). Requests with no `MatchedPath` (fallback, 404s) are refused to devices; the `/m` static service
is matched explicitly as exempt. Local callers are not affected. A unit test walks
the table and fails if any registered route has no class (SC-006); a second test asserts the
classification of a fixed list of routes (the 008 R6 table).

Classes (initial assignment, confirmed by the 008 R6 scope table and spec FR-022):

| Class | Examples |
|---|---|
| read | `GET` everything except devices/settings secrets, events/terminal sockets |
| answer | asks answer/release, permissions answer, inbox dismiss, session reply/messages/stop/close, handoff (approve plan), task done/reopen, saving-mode, autopilot, stop-all, push settings, passkey |
| launch | create task, runs, phase change, idea, attach upload |
| destructive-config | delete task/idea/project, discard workspace, project add/patch/settings, preferences write, Jira settings, devices pairing/list/revoke, mobile settings, hooks |

`/hooks/claude*` is destructive-config for devices (agents' hooks are local only).

**Alternatives**: per-handler checks (drift, 008 R3.6 rejects); a separate device-only router
(duplicates routes and their handlers' wiring).

## R5. Terminal read-only for devices; the other sockets

The events socket (`events.rs:91-95`) and the session live socket (`live.rs:130-133`) ignore every
inbound message today; only the terminal sockets act on input. A test pins that (device sends
text/binary on events and live → nothing happens) so a future inbound action on them must get a
class.

**Decision**: the terminal handler receives the `Caller`; for a device it ignores input frames
**and** `resize` messages (FR-052), and the socket still sends output. Local callers unchanged.

## R6. Pairing flow

**Decision**: desktop `POST /devices/pairing` → `{code (6 digits), secret, qr_url, expires_at}`;
the QR encodes `https://<tailnet>/m/#pair=<secret>` so scanning pairs without typing; typing the
6 digits works too. `POST /devices/pair {code|secret, name}` is rate limited per source (key: `Tailscale-User-Login`, else `X-Forwarded-For`, else global;
5/min each, 20/min global, in memory) and a pairing dies after 5 wrong tries or 5 minutes. Only one pairing is open at a time;
starting a new one closes the previous. The secret travels in the URL fragment, so it never
reaches server logs; the redeem body is never logged (only the outcome). The QR is drawn client-side in the desktop UI (small QR
encoder, `qrcode-generator` style, no network).

## R7. Usage per agent

**Decision**: extend `GET /api/v1/usage` additively with `agents: [{agent, label, windows | null,
note?}]` built from the provider list (016); the old `rate_limits` field stays for the desktop. Until
016 lands, `agents` has the single Claude entry. The mobile app renders one bar per entry; `null`
windows → "sin datos de uso" (spec US4.2). SC-003 holds because the list is data-driven.

## R8. Launch with agent and base branch

**Decision**: `GET /api/v1/projects/{name}/branches` (read) lists local+remote branch names of the
project checkout (`git for-each-ref`, capped at 200, default branch first). `NewTask` gets an
optional `base_branch` (additive; absent = today's behaviour) used by workspace creation
(`branching.rs`, exact hook point found during implementation). The agent field is 016's (`agent`
on `NewTask`); if 016 is not merged when this step starts, the picker shows Claude only and the
field is omitted.

## R9. History, digest, stop-all, Mac state

- **History**: `GET /tasks/{key}/history?before=&limit=` reads `task_events` (persisted) for that
  task; read class.
- **Digest**: `GET /inbox/digest` for a device: counts and short lines (task key, kind, outcome)
  since that device's `digest_seen_at`; `POST /inbox/digest/seen` moves the mark. Computed from
  `task_events`; no new events table.
- **Stop all**: `POST /api/v1/sessions/stop-all` → stops every running agent session through the
  existing per-session stop path; returns the count; answer class; the client asks first with
  `GET /sessions?running` count.
- **Mac state / keep-awake**: `GET /api/v1/mac` → `{keep_awake, since, battery?}`;
  `POST /api/v1/mac/keep-awake {on}` spawns/kills a child `caffeinate -i -w <daemon pid>` owned by
  the daemon (dies with it). Answer class (it does not change config persistently).

## R10. Web Push

**Decision**: `web-push` crate (VAPID, aes128gcm) with its hyper client; VAPID key pair generated
once and kept in the Keychain via `security-framework` (008 R1 step 4). Subscriptions per device in
a new table; the inbox emits a push for permission/question/plan/done/failed when the device's
toggle allows it and quiet hours don't cover now. Payload: `{title: "<KEY> necesita aprobación"
(localized server-side by the device's lang), tag, url: "/m/#/inbox/<id>"}`, no content (008 R3.8).
Badge = count of waiting asks, sent in the payload and applied by the service worker
(`navigator.setAppBadge`). Test push route for FR-031. Notification text language: the device's
`lang` stored at pairing (from the phone's i18n setting).

**Alternatives**: APNs native (needs a native app); third-party push relay (content-free, but an
extra party; Web Push already goes through Apple's service, which is unavoidable).

## R11. Face ID lock

**Decision**: `webauthn-rs` on the daemon (RP id = tailnet name, origin `https://<tailnet>`);
register/verify routes per device (answer class). The client locks the UI on open and on
`visibilitychange` → hidden; unlocking requires a successful assertion. The token is never gated by
it (FR-051). Lowest priority (step 7); can ship after the rest.

## R12. Attach photo

**Decision**: `POST /tasks/{key}/attachments` (launch class), multipart, images only (png, jpeg,
heic, webp by magic bytes, not by name), 10 MB cap enforced by `DefaultBodyLimit` on that route,
stored under the task workspace in `.delilah/attachments/<uuid>.<ext>` (ignored by git through the
workspace's info/exclude), and the path is appended to the message/instructions as text.

## R13. Templates

**Decision**: stored per project in the project's settings JSON (`templates: [{name, text}]`),
edited on the desktop (Project settings), read by the phone through the existing project GET.
No table.

## R14. Client stack

**Decision**: React (same version), no router library: a ~60-line hash router in `src/mobile/`;
fetch through `api.ts` with a token-aware base (same origin, `Authorization` header). Events
socket via the existing live client with the subprotocol token. Service worker hand-written
(`public/m/sw.js`): cache the shell, network-first for API, push + notificationclick handlers.
Tests: vitest + Testing Library for screens; Rust integration tests in the daemon for auth,
classes, routes; one Playwright smoke against a preview with mobile on (pair → answer a fake ask).

## R15. Voice (later)

Out of v1 (FR-040). Not planned in tasks beyond a placeholder phase.
