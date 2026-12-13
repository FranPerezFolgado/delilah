# Implementation Plan: Remote control from the phone (mobile UI)

**Branch**: `018-mobile-ui` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/018-mobile-ui/spec.md`

## Summary

Give the phone its own Delilah app, served by the daemon at `/m` and reached through
`tailscale serve`. First make remote callers safe (008 step 1: device tokens by QR pairing, one
shared auth check for HTTP and the three sockets, a permission class per route, read-only terminal
for devices, Devices panel), then add the one mobile switch (008 step 2: tailnet host + token
enforcement together, same-origin serving). On top, a separate React entry in `app/` (Bandeja,
Tareas, Tarea, Nueva, Más) reusing `api.ts`, i18n, phases and CSS tokens, plus the server pieces
the screens need (usage per agent, branches, history, digest, stop-all, keep-awake, attachments,
templates, Web Push, passkey lock). Each step ships on its own; with mobile off the daemon's exposure
is exactly today's. Design choices: [research.md](research.md).

## Technical Context

**Language/Version**: Rust 2024 (workspace), TypeScript 5 + React 19 (Vite).

**Primary Dependencies**: existing axum 0.8 (`ws`), tower-http 0.6 (add `fs` feature for
`ServeDir`), sqlx/SQLite, security-framework (Keychain). New: `sha2`, `rand`/`getrandom` (tokens),
`web-push` (step 6), `webauthn-rs` (step 7), a small QR encoder on the desktop UI (step 0a).
No router library on the client.

**Storage**: SQLite migrations `devices` (step 0a), `push_subscriptions` (step 6), `device_passkeys`
(step 7), numbered with the next free number when each lands (016 already takes `0028`);
`settings` key `mobile`; project settings `templates`. See [data-model.md](data-model.md).

**Testing**: `cargo test -p delilah-daemon` (auth, classes, routes, migrations; integration tests
through the router with a `Host` header), `cd app && npx tsc --noEmit && npx vitest run` (mobile
screens, i18n coverage), one Playwright smoke `app/e2e/mobile.spec.ts` against a preview.

**Target Platform**: macOS daemon; iPhone Safari (iOS 16.4+) home-screen web app.

**Project Type**: desktop app (daemon + web UI + Tauri shell) gaining a mobile web client.

**Performance Goals**: SC-001 answer from push ≤ 3 taps / < 30 s; Bandeja first paint < 2 s on the
tailnet; mobile bundle < 250 KB gzip (no xterm/CodeMirror unless the Terminal tab opens: lazy).

**Constraints**: mobile off = today (SC-002); destructive/config never reachable by a device
(SC-005/006); no work content in push payloads; Spanish + English strings; previews only, never
7420.

**Scale/Scope**: single user, 1–3 devices; ~25 new routes; 5 screens + pairing + lock.

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template; the project's `CLAUDE.md` rules act as
the constitution.

| Rule | Status |
|---|---|
| Try changes in a preview, never 7420 / installed daemon | ✅ quickstart uses `scripts/preview.sh` with `DELILAH_MOBILE_DIR` |
| Hooks outside the repo, clean agent env | ✅ untouched |
| Never copy from private repos | ✅ fixtures only |
| Migrations never edited | ✅ three new ones, additive |
| Contracts `api.rs` ↔ `api.ts` kept in sync | ✅ [contracts/api.md](contracts/api.md); every new route has its TS client and type |
| Docs updated when a feature lands | ✅ each step updates `docs/status.md`, `docs/usage.md`, `docs/architecture.md`; decisions added to `docs/decisions.md` (auth model, `/m` serving) |
| No version bump on the feature branch | ✅ none planned |
| Test-first per rule | ✅ every task phase starts with failing tests |
| High-risk review (auth, contracts, migrations) | ✅ steps 0a/0b get the security + architecture review on the diff |

Post-design re-check: no violations. Risk: **high** for steps 0a/0b (security, contracts,
migration), medium for the rest.

## Design by step

### 0a. Device auth (`crates/delilah-daemon`, desktop UI)

- New module `auth/` in the daemon: `devices.rs` (store: create, find by token hash, touch,
  revoke, list), `pairing.rs` (in-memory pairing with expiry, wrong-try count, rate limit),
  `caller.rs` (`Caller` extension + extractor), `class.rs` (`Class`, the route table builder and the
  enforcing layer). Routes in `auth/api.rs`.
- `api.rs`: the guard (`refusal`) becomes `classify(headers, mobile) -> Result<Origin kind, reason>`;
  for remote it validates the token (HTTP header or WS subprotocol) and inserts `Caller::Device`.
  The guard becomes `from_fn_with_state`; a request with any proxy marker is never local
  (research R2 rule 0). The class table is data in `auth/class.rs`, one row per `(method, path)`;
  `api.rs` routes are not rewritten; a router-walk test fails on any unclassified route, and
  requests without `MatchedPath` are refused to devices. `Caller` is inserted for local callers too
  (`Caller::Local`); device-only routes use one `DeviceCaller` extractor (404 for local).
  The existing `refusal()` tests stay unchanged and a mobile-off golden test pins SC-002.
- `terminal.rs`: ignore input and `resize` when `Caller::Device` (fixes `terminal.rs:96-98`).
- Events and live sockets: accept the `delilah.v1` subprotocol and echo it; a test pins that they
  ignore inbound messages (research R5).
- Desktop UI: `app/src/settings/Devices.tsx` (list, revoke, "Pair a phone" dialog with QR + code
  and countdown), strings in `app/src/i18n/en/devices.ts`.
- Until 0b ships, no `Host` is remote, so 0a changes nothing observable for local callers; its tests
  inject a mobile config directly.

### 0b. Mobile switch

- First task: run a real `tailscale serve` against a preview and record which `Host` and proxy
  headers arrive (research R2 rule 0); adjust the marker list if needed.
- `mobile.rs`: `MobileConfig {enabled, tailnet_host}` in `settings`, `watch` snapshot in
  `AppState`; `GET/PUT /api/v1/mobile` (desktop only).
- `/m` served with `ServeDir` from `Config.mobile_dir` (`DELILAH_MOBILE_DIR`; Tauri passes its
  resource dir); 404 when off, 503 when not built; `Cache-Control: no-cache` on `index.html` and
  `sw.js`, immutable on hashed assets.
- Desktop settings: "Mobile" section (tailnet name, switch, `tailscale serve` command, last remote
  request seen), next to Devices.
- Tauri: add `dist-mobile` to bundle resources and pass the env var to the sidecar.

### 1. Mobile shell (`app/`)

- `app/mobile.html` + `app/vite.mobile.config.ts` (`base: "/m/"`, `outDir: dist-mobile`);
  `npm run build:mobile` (and `build` runs both).
- `app/src/mobile/`: `main.tsx`, `router.ts` (hash routes `#/inbox`, `#/tasks`, `#/task/:key`,
  `#/new`, `#/more`, `#/pair`), `auth.ts` (token storage, 401 → pairing), `client.ts` (wraps
  `api.ts` with the bearer header, same-origin base), `live.ts` (events socket with subprotocol,
  reconnect + refetch after ≥ 10 min hidden), `Shell.tsx` (tab bar, header with connection
  indicator, stale mode context), `mobile.css` importing the tokens from `styles.css`.
- `api.ts` gains a way to set the base URL and an auth header provider (no behaviour change for
  the desktop).

### 2. Answer (Bandeja)

- `screens/Inbox.tsx` + cards (`PermissionCard`, `QuestionCard`, `PlanCard`, `DoneCard`) using the
  existing inbox/asks/handoff routes; filter Esperan/Todo; per-card pending/error state (US1.3);
  "+ Idea" sheet; "Parar todo" row (needs stop-all from step 5's server task, pulled forward:
  `POST /sessions/stop-all`).
- Reply + stop agent reachable from cards.

### 3. Follow (Tareas, Tarea)

- `screens/Tasks.tsx` (phase filter, parent/subtasks expandable, phase change sheet).
- `screens/Task.tsx` tabs: Conversation (reuse message rendering as text, no HTML), Terminal (lazy
  xterm, read-only, no resize), Changes (list + diff, read-only), History (new
  `GET /tasks/{key}/history`); Details panel (PR/CI, Autopilot, saving mode, Jira read-only,
  done/reopen with Undo toast); quick-reply chips; composer (attach arrives in step 4).

### 4. Launch (Nueva)

- Server: `GET /projects/{name}/branches`, `NewTask.base_branch`, attachments upload, project
  templates (desktop editor in project settings), device-name launch log.
- `screens/New.tsx` + `ConfirmSheet`; agent picker from `GET /api/v1/agents` (016) with Claude-only
  fallback when the route 404s.

### 5. Mac and usage (Más)

- Server: `usage.agents`, `GET /mac`, `POST /mac/keep-awake` (`caffeinate -i -w <daemon pid>`
  child, `kill_on_drop`; `-w` also ends it if the daemon dies without cleanup). Stop-all ships in
  step 2.
- `screens/More.tsx`: Mac state, keep-awake, usage bars per agent (80 % mark), Face ID switch
  (step 7), Parar todos, desktop-only list; stale mode with "visto por última vez".

### 6. Push

- Server: `push/` module (VAPID keys in Keychain, subscriptions table, sender hooked on inbox
  events, quiet hours, badge, test push, localized content-free titles), digest routes.
- Client: manifest, icons, `public/m/sw.js` (shell cache, push, notificationclick → exact card),
  `screens/Notices.tsx` (Avisos), digest card on the Bandeja.

### 7. Lock

- Server: `webauthn-rs` register/verify per device. Client: `Lock.tsx`, lock on open and on hide.

### 8. Voice — not planned in this feature (FR-040, later).

## Delivery

Steps 0a+0b are one PR with the high-risk review (security + architecture on the diff) before any
mobile screen exists; each later step (or the parallel group 3/4/5) is its own PR against this same
spec, so a step can stop without leaving dead code. Step 7 is optional: if `webauthn-rs` proves too
heavy, it ships as a client-only lock and the spec's FR-051 is revisited with the user.

## Dependencies between steps

0a → 0b → 1 → 2 → {3, 4, 5} → 6 → 7. Steps 3, 4 and 5 touch different screens and server modules
and can run in parallel worktrees once 2 is in. Step 4's agent picker and step 5's per-agent usage
read 016's provider list; if 016 is not merged, they ship with Claude only and pick providers up
when it lands (no mobile change, SC-003).

## Project Structure

### Documentation (this feature)

```text
specs/018-mobile-ui/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R15
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── checklists/requirements.md
└── tasks.md           # /speckit-tasks
```

### Source Code (repository root)

```text
crates/delilah-daemon/
├── migrations/NNNN_devices.sql, NNNN_push_subscriptions.sql, NNNN_device_passkeys.sql
└── src/
    ├── api.rs            # guard → classify; routes registered with a class
    ├── auth/             # devices, pairing, caller, class, api (new)
    ├── mobile.rs         # mobile settings + /m serving (new)
    ├── push/             # VAPID, subscriptions, sender (new, step 6)
    ├── passkey.rs        # WebAuthn (new, step 7)
    ├── mac.rs            # keep-awake (new)
    ├── terminal.rs       # device: no input, no resize
    ├── events.rs         # subprotocol
    ├── actions.rs        # usage.agents
    ├── projects.rs       # branches, templates
    ├── inbox.rs          # digest, push hook
    └── config.rs         # mobile_dir
app/
├── mobile.html, vite.mobile.config.ts, public/m/ (manifest, sw.js, icons)
├── src/api.ts            # base URL + auth header provider; new types/routes
├── src/mobile/           # main, router, auth, client, live, Shell, screens/, components/
├── src/settings/Devices.tsx, Mobile.tsx
├── src/i18n/en/mobile*.ts, devices.ts
└── e2e/mobile.spec.ts
app/src-tauri/tauri.conf.json  # bundle dist-mobile, pass DELILAH_MOBILE_DIR
docs/status.md, usage.md, architecture.md, decisions.md
```

**Structure Decision**: daemon gains an `auth/` module and small per-feature modules; the phone is
a second Vite entry inside `app/` (one package, two bundles).

## Complexity Tracking

| Item | Why needed | Simpler alternative rejected because |
|---|---|---|
| Second Vite entry | FR-001: no desktop bundle on the phone | Breakpoint in the desktop UI loads xterm/CodeMirror and the whole desktop on the phone (spec replaces 008 step 3) |
| Route class table | FR-064 / SC-006: fail closed per route | Per-handler checks drift and can be forgotten |
| `webauthn-rs` | FR-051 passkey lock | Client-only Face ID check has no verifier; it is the lowest-priority step and can be dropped if too heavy |
