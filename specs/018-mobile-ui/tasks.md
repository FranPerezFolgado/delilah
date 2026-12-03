# Tasks: Remote control from the phone (mobile UI)

**Input**: Design documents from `specs/018-mobile-ui/` ([plan.md](plan.md), [spec.md](spec.md),
[research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md),
[quickstart.md](quickstart.md))

**Tests**: included and written first (project rule: a failing test per rule, then the code).
Rust tests live next to the code (`#[cfg(test)]`) or in the module's `tests` submodule, driving the
router with `tower::ServiceExt::oneshot` and explicit `Host`/proxy headers; UI tests with vitest +
Testing Library next to the component (`*.test.tsx`).

**Checks**: `cargo test -p delilah-daemon`; `cd app && npx tsc --noEmit && npx vitest related --run <files>`;
Tauri: `cargo test --manifest-path app/src-tauri/Cargo.toml`. Try changes only in a preview
(`scripts/preview.sh`), never on 7420.

**Migrations**: take the next free number on `main` when the task runs (016 already uses `0028`);
written as `NNNN_` below.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US0a, US0b (foundational stories), US1–US5

---

## Phase 1: Setup

- [X] T001 Add `sha2`, `rand` (or `getrandom`) to `crates/delilah-daemon/Cargo.toml` and the `fs` feature to `tower-http`; `cargo build -p delilah-daemon` passes
- [X] T002 [P] Create the empty module skeleton `crates/delilah-daemon/src/auth/mod.rs` (submodules `devices`, `pairing`, `caller`, `class`, `api`) and register it in `crates/delilah-daemon/src/lib.rs`
- [X] T003 [P] Add `app/vite.mobile.config.ts` (`base: "/m/"`, `outDir: "dist-mobile"`, input `mobile.html`), `app/mobile.html`, a placeholder `app/src/mobile/main.tsx`, and scripts `build:mobile` (and `build` running both) in `app/package.json`; add `dist-mobile/` to `app/.gitignore`

---

## Phase 2: User Story 0a — Pair a phone and cut it off (P1, foundational) 🔒 high risk

**Goal**: remote callers are told apart and cut off: devices, QR pairing, one shared token check
for HTTP and sockets, permission class per route, read-only terminal for devices, Devices panel.

**Independent Test**: with a mobile config injected in tests (and later in a preview), a device
token gets 200 on a read route, 403 on a destructive one, 401 when missing/revoked; local calls
need no token (quickstart §2).

### Tests first (must fail)

- [X] T004 [P] [US0a] Migration test: `NNNN_devices.sql` creates `devices` with the columns of data-model.md; existing DB opens and migrates (test in `crates/delilah-daemon/src/auth/devices.rs`)
- [X] T005 [P] [US0a] Device store tests in `crates/delilah-daemon/src/auth/devices.rs`: create returns a `dlh_` token once and stores only its SHA-256; lookup by token; expired (30 days sliding) and revoked tokens are invalid; `last_seen_at` written at most once a minute; list hides revoked
- [X] T006 [P] [US0a] Pairing tests in `crates/delilah-daemon/src/auth/pairing.rs`: 6-digit code + secret, expires after 5 min, single use, dies after 5 wrong tries, a new pairing replaces the open one, per-source rate limit (5/min per `Tailscale-User-Login`/`X-Forwarded-For`, 20/min global) → 429
- [X] T007 [P] [US0a] Classifier tests in `crates/delilah-daemon/src/api.rs` (tests module): with mobile off every existing `refusal()` case keeps its result (golden test, SC-002); `Host: 127.0.0.1` + each proxy marker (`X-Forwarded-For`, `X-Forwarded-Host`, `Forwarded`, `Tailscale-User-Login`) is never local; tailnet `Host` with mobile on and no/invalid/revoked token → 401; foreign `Origin` with tailnet `Host` → 403; `Origin` whose host is the tailnet name → allowed with token
- [X] T008 [P] [US0a] Class table tests in `crates/delilah-daemon/src/auth/class.rs`: router-walk test fails if any `(method, path)` of `api::router` has no row or a row matches no route; fixed assertions for the 008 R6 table (e.g. `DELETE /api/v1/tasks/{key}` destructive, `POST /api/v1/asks/{id}/answer` answer, `POST /api/v1/tasks` launch, `GET /api/v1/tasks` read, `/hooks/claude*` destructive); a device on a destructive or unmatched path → 403
- [X] T009 [P] [US0a] Socket tests: device token in `Sec-WebSocket-Protocol: delilah.v1, <token>` upgrades the events socket and the server selects `delilah.v1`; no token → 401 before upgrade; events (`events.rs`) and live (`live.rs`) sockets ignore inbound text/binary from a device; the terminal socket (`terminal.rs`) ignores device input and `resize` but still streams output
- [X] T010 [P] [US0a] Devices API tests in `crates/delilah-daemon/src/auth/api.rs`: `POST /devices/pairing` (local) → `{code, qr_url, expires_at}`; `POST /devices/pair` redeems by code or secret → `{device_id, token}`; `GET /devices`; `DELETE /devices/{id}` → next device call 401; device callers get 403 on pairing/list/revoke; redeem body never logged

### Implementation

- [X] T011 [US0a] Write `crates/delilah-daemon/migrations/NNNN_devices.sql` (data-model.md `devices`)
- [X] T012 [US0a] Implement the device store in `crates/delilah-daemon/src/auth/devices.rs` (create/find/touch/revoke/list, sliding expiry, in-memory touch throttle)
- [X] T013 [P] [US0a] Implement in-memory pairing + per-source rate limit in `crates/delilah-daemon/src/auth/pairing.rs`
- [X] T014 [US0a] Implement `Caller` (`Local` | `Device {id, name}`) as a request extension and a `DeviceCaller` extractor (404 for local) in `crates/delilah-daemon/src/auth/caller.rs`
- [X] T015 [US0a] Turn the guard in `crates/delilah-daemon/src/api.rs` into a stateful classifier (`from_fn_with_state`): proxy markers → never local; loopback → `Caller::Local` with today's rules; tailnet host + mobile on → token from `Authorization` or WS subprotocol → `Caller::Device`; else 403. Mobile config read from a `watch` snapshot in `AppState` (`crates/delilah-daemon/src/state.rs`), defaulting to off; Tailscale identity headers only logged
- [X] T016 [US0a] Implement the class data table and the enforcing layer in `crates/delilah-daemon/src/auth/class.rs` (one row per method, `MatchedPath` lookup, unmatched → refused to devices, `/m` exempt), wired in `api::router`
- [X] T017 [US0a] Echo the `delilah.v1` subprotocol on the events, live and terminal upgrades (`crates/delilah-daemon/src/events.rs`, `live.rs`, `terminal.rs`); in `terminal.rs` drop input and `resize` for `Caller::Device` (fixes `terminal.rs:96-98`)
- [X] T018 [US0a] Implement the devices routes in `crates/delilah-daemon/src/auth/api.rs` and register them in `api::router` with their classes (pair exempt from token)
- [X] T019 [P] [US0a] Add types and client calls (`Device`, `Pairing`, `startPairing`, `listDevices`, `revokeDevice`) to `app/src/api.ts`
- [X] T020 [P] [US0a] Add a small QR encoder (no network; a vetted npm package pinned, or a vendored encoder) for the desktop pairing dialog, in `app/package.json` / `app/src/settings/qr.ts`
- [X] T021 [US0a] Write test-first and build `app/src/settings/Devices.tsx` (+ `Devices.test.tsx`): list (name, paired at, last seen), revoke with confirm, "Pair a phone" dialog with QR, 6-digit code and 5-minute countdown; mount it in the settings screen; strings in `app/src/i18n/en/devices.ts`
- [X] T022 [US0a] Record decision "Device auth: tokens, pairing, local/remote rule with proxy markers, permission classes" in `docs/decisions.md`; update `docs/architecture.md` (auth layer) and `docs/status.md`

**Checkpoint**: all daemon tests green; with mobile off nothing observable changed (golden test). Run the security + architecture review on the diff (high risk).

---

## Phase 3: User Story 0b — Switch mobile on (P1, foundational) 🔒 high risk

**Goal**: one switch turns on the tailnet host/origin and token enforcement together; the daemon
serves `/m`; setup guide on the desktop.

**Independent Test**: quickstart §1–§3: switch off → tailnet host 403 and `/m` 404; on → `/m`
served, API needs a token.

- [X] T023 [US0b] Run a real `tailscale serve` against a preview (`scripts/preview.sh`), record which `Host` and proxy headers reach the daemon in `specs/018-mobile-ui/research.md` (R2 rule 0), and adjust the marker list in `crates/delilah-daemon/src/api.rs` if needed (if Tailscale is not available, note it as unverified and keep the list)
- [X] T024 [P] [US0b] Tests in `crates/delilah-daemon/src/mobile.rs`: `MobileConfig` validation (`*.ts.net`, no scheme/port, enabled needs a host); `PUT /api/v1/mobile` updates the snapshot and the next request sees it (no restart); device callers get 403 on `GET/PUT /mobile`
- [X] T025 [P] [US0b] Tests for `/m` serving: mobile off → 404; on and dir missing → 503; on → `index.html` with `Cache-Control: no-cache`, hashed assets immutable, SPA fallback to `index.html`; no token needed for static files
- [X] T026 [US0b] Implement `crates/delilah-daemon/src/mobile.rs` (settings key `mobile`, `watch` snapshot, `GET/PUT /api/v1/mobile` with `serve_command` and `last_remote_at`) and register it with its class
- [X] T027 [US0b] Add `mobile_dir` (`DELILAH_MOBILE_DIR`) to `crates/delilah-daemon/src/config.rs` and serve `/m` with `ServeDir` + fallback in `api::router`
- [X] T028 [US0b] Bundle `app/dist-mobile` as a Tauri resource and pass its path as `DELILAH_MOBILE_DIR` to the sidecar in `app/src-tauri/tauri.conf.json` and the sidecar spawn code in `app/src-tauri/src/`; let `scripts/preview.sh` pass `DELILAH_MOBILE_DIR=app/dist-mobile` when it exists
- [X] T029 [US0b] Write test-first and build `app/src/settings/Mobile.tsx` (+ test): tailnet name, switch, `tailscale serve` command with copy button, last remote request; client calls in `app/src/api.ts`; strings in `app/src/i18n/en/mobile-settings.ts`
- [X] T030 [US0b] Document the setup in `docs/usage.md` (Tailscale, serve command, pairing, revoke) and update `docs/status.md`

**Checkpoint**: quickstart §1–§3 pass in a preview. Security + architecture review on the diff. Ship 0a+0b as one PR.

---

## Phase 4: Mobile shell (blocks US1–US5)

**Goal**: `/m` loads the phone app: pairing screen, tab bar, connection indicator, empty Bandeja.

- [X] T031 [P] Make `app/src/api.ts` accept a base URL and an auth-header provider (default unchanged for the desktop); test that desktop calls are unchanged in `app/src/api.test.ts`
- [X] T032 [P] Tests then `app/src/mobile/router.ts` (hash routes `#/inbox`, `#/tasks`, `#/task/:key`, `#/new`, `#/more`, `#/pair`, `#/inbox/:id`)
- [X] T033 [P] Tests then `app/src/mobile/auth.ts`: token in `localStorage` (wrapped in try/catch), `#pair=<secret>` read from the fragment and cleared from the URL, any 401 → clear token and go to `#/pair`
- [X] T034 Tests then `app/src/mobile/live.ts`: events socket with `delilah.v1` subprotocol token, backoff reconnect, after ≥ 10 min hidden refetch before enabling actions; exposes `connected | stale(lastSeen)`
- [X] T035 Build `app/src/mobile/screens/Pair.tsx` (+ test): 6-digit input or QR secret, device name, redeem, errors (wrong, expired, rate limited)
- [X] T036 Build `app/src/mobile/Shell.tsx` (+ test): tab bar (Bandeja, Tareas, Nueva, Más), header connection indicator on every screen, stale context that disables actions (FR-015); `app/src/mobile/mobile.css` reusing the tokens of `app/src/styles.css`, light/dark by system
- [X] T037 Wire `app/src/mobile/main.tsx` (i18n language from the phone, router, Shell, empty Bandeja); add mobile strings to `app/src/i18n/en/mobile.ts`; `npx vitest run app/src/i18n/coverage.test.ts` passes
- [X] T038 Add a bundle-size check (mobile entry < 250 KB gzip, no xterm/CodeMirror in the initial chunk) as a vitest or script in `app/scripts/check-mobile-size.mjs`

**Checkpoint**: quickstart §4: pair in a browser at phone size and see the empty Bandeja.

---

## Phase 5: User Story 1 — Answer what waits (P1) 🎯 MVP

**Goal**: Bandeja with live cards answerable in place; reply; stop agent; stop all.

**Independent Test**: with a fake agent asking a permission in a preview, approve it in one tap from the phone; the agent continues.

- [X] T039 [P] [US1] Tests then `POST /api/v1/sessions/stop-all` (answer class) in `crates/delilah-daemon/src/actions.rs`: stops every running session through the existing stop path, returns `{stopped}`; add to `app/src/api.ts`
- [X] T040 [P] [US1] Tests then `app/src/mobile/components/cards/PermissionCard.tsx` (Approve/Deny in one tap via `asks/{id}/answer` or the permissions route; pending, done and error states with the reason, US1.2–1.3)
- [X] T041 [P] [US1] Tests then `app/src/mobile/components/cards/QuestionCard.tsx` (options, free text)
- [X] T042 [P] [US1] Tests then `app/src/mobile/components/cards/PlanCard.tsx` (Approve plan / Ask changes via `tasks/{key}/handoff`)
- [X] T043 [P] [US1] Tests then `app/src/mobile/components/cards/DoneCard.tsx`
- [X] T044 [US1] Tests then `app/src/mobile/screens/Inbox.tsx`: filter Esperan/Todo from `GET /inbox` + live events, dismiss, "+ Idea" sheet (title only → backlog, no agent), "Parar todo" row with a confirm sheet naming the count; an ask answered elsewhere disappears
- [X] T045 [US1] Strings for the Bandeja and cards in `app/src/i18n/en/mobile.ts`; coverage test green

**Checkpoint**: first useful release; PR.

---

## Phase 6: User Story 2 — Follow and steer a task (P1)

**Goal**: Tareas list and the Tarea screen with conversation, terminal (read-only), changes, history, details.

**Independent Test**: open a running task on the phone, send a message (toast "Mensaje enviado a Delilah"), see the reply; stop the agent after confirming.

- [X] T046 [P] [US2] Tests then `GET /api/v1/tasks/{key}/history?before=&limit=` (read) reading `task_events` in a new `crates/delilah-daemon/src/history.rs`; add to `app/src/api.ts`
- [X] T047 [P] [US2] Tests then `app/src/mobile/screens/Tasks.tsx`: phase filter, live status, expandable parent with subtasks, phase change sheet with confirm
- [X] T048 [US2] Tests then `app/src/mobile/screens/Task.tsx` shell with tabs (Conversación default; Terminal only if the session has one)
- [X] T049 [P] [US2] Tests then `app/src/mobile/components/Conversation.tsx` (agent content as text/markdown without raw HTML; links open in Safari, never act on the Mac), quick-reply chips, composer using `sessions/{id}/reply` with the localized "Mensaje enviado a Delilah" toast
- [X] T050 [P] [US2] Tests then `app/src/mobile/components/TerminalTab.tsx`: lazy-loaded xterm, no input, never sends `resize`
- [X] T051 [P] [US2] Tests then `app/src/mobile/components/ChangesTab.tsx` (changes list + read-only diff) and `HistoryTab.tsx` (paged history)
- [X] T052 [US2] Tests then `app/src/mobile/components/Details.tsx`: PR and CI, Autopilot, saving mode (`tasks/{key}/saving-mode`), Jira ticket read-only, mark done / reopen with Undo toast, "Parar el agente" with confirm sheet
- [X] T053 [US2] Strings in `app/src/i18n/en/mobile.ts`; coverage test green

---

## Phase 7: User Story 3 — Launch work (P2)

**Goal**: Nueva with project, agent, base branch, template, attach, confirmation sheet, backlog.

**Independent Test**: launch with a non-default base branch (and agent, if 016 is merged) from the phone; on the Mac the task starts with those.

- [X] T054 [P] [US3] Tests then `GET /api/v1/projects/{name}/branches` (read; `git for-each-ref`, ≤ 200, default first) in `crates/delilah-daemon/src/projects.rs`
- [X] T055 [P] [US3] Tests then optional `base_branch` on `NewTask` in `crates/delilah-daemon/src/api.rs`, validated against the branch list and used by workspace creation in `crates/delilah-daemon/src/branching.rs`; absent = today's behaviour; a device launch is logged with the device name (FR-021)
- [X] T056 [P] [US3] Tests then `POST /api/v1/tasks/{key}/attachments` (launch class) in a new `crates/delilah-daemon/src/attachments.rs`: magic-byte check (png, jpeg, heic, webp), 10 MB `DefaultBodyLimit` (413), 415 otherwise, stored in `<workspace>/.delilah/attachments/` and excluded from git via `info/exclude`
- [X] T057 [P] [US3] Tests then project templates (`templates: [{name, text}]`, ≤ 20) in project settings in `crates/delilah-daemon/src/projects.rs`, and the desktop editor in the project settings screen under `app/src/`
- [X] T058 [US3] Add the new types/calls (branches, base_branch, attachments, templates, `GET /api/v1/agents` with Claude-only fallback on 404) to `app/src/api.ts`
- [X] T059 [US3] Tests then `app/src/mobile/screens/New.tsx` + `components/ConfirmSheet.tsx`: project, agent, base branch, title, instructions, template chips, attach; "Revisar" shows project, agent, base branch and what will run; nothing starts before confirm; "Guardar en backlog"
- [X] T060 [US3] Strings in `app/src/i18n/en/mobile.ts`; coverage test green

---

## Phase 8: User Story 4 — Know the state of the Mac and of the agents (P2)

**Goal**: Más with Mac state, keep-awake, usage per agent, stop all, stale mode.

**Independent Test**: with two providers configured, Uso shows two bars; stop the preview daemon and the app shows "visto por última vez" with actions disabled.

- [ ] T061 [P] [US4] Tests then `usage.agents` (one entry per configured provider; `windows: null` when unknown; old fields unchanged) in `crates/delilah-daemon/src/actions.rs` and `state.rs`; type in `app/src/api.ts`
- [ ] T062 [P] [US4] Tests then `crates/delilah-daemon/src/mac.rs`: `GET /api/v1/mac`, `POST /api/v1/mac/keep-awake` spawning `caffeinate -i -w <daemon pid>` with `kill_on_drop` (tests use a fake binary via config); answer class
- [ ] T063 [US4] Tests then `app/src/mobile/screens/More.tsx`: Mac state + keep-awake, usage bars per agent with the 80 % mark and "sin datos de uso", Parar todos with count, list of desktop-only actions, links to Avisos and Face ID
- [ ] T064 [US4] Tests for stale mode across screens (E2): "visto por última vez", last data kept, every action disabled while disconnected (`app/src/mobile/Shell.test.tsx`)
- [ ] T065 [US4] Strings in `app/src/i18n/en/mobile.ts`; coverage test green

---

## Phase 9: User Story 5 — Be told and be locked (P3)

**Goal**: installable app, content-free Web Push with per-type toggles, quiet hours, badge, digest; Face ID lock.

**Independent Test**: subscribe the installed app, send a test push from Avisos, receive it without work content, tap it and land on the card.

- [ ] T066 [US5] Add `web-push` to `crates/delilah-daemon/Cargo.toml`; tests then VAPID key pair created once and kept in the Keychain (fake keychain in tests) in `crates/delilah-daemon/src/push/keys.rs`
- [ ] T067 [US5] Migration `NNNN_push_subscriptions.sql` + tests then store in `crates/delilah-daemon/src/push/subscriptions.rs` (`PUT/DELETE /api/v1/push/subscription`, `GET /api/v1/push/vapid`; 404/410 from the push service deletes the row)
- [ ] T068 [US5] Tests then the sender in `crates/delilah-daemon/src/push/send.rs` hooked on inbox events (permission, question, plan, done, failed): per-type toggles, quiet hours, badge = waiting count, payload `{title (device lang, no content), tag, url}`; `POST /api/v1/push/test` (409 without subscription)
- [ ] T069 [US5] Tests then digest: `GET /api/v1/inbox/digest` and `POST /api/v1/inbox/digest/seen` from `task_events` since `devices.digest_seen_at` in `crates/delilah-daemon/src/inbox.rs`
- [ ] T070 [P] [US5] `app/public/m/manifest.webmanifest`, icons, and `app/public/m/sw.js` (shell cache, network-first API, push, `notificationclick` → `/m/#/inbox/<id>`, `setAppBadge`); registration in `app/src/mobile/main.tsx`
- [ ] T071 [US5] Tests then `app/src/mobile/screens/Notices.tsx` (Avisos: permission request, per-type toggles, quiet hours, test push) and the "Mientras no estabas" digest card in `screens/Inbox.tsx`
- [ ] T072 [US5] Add `webauthn-rs`; migration `NNNN_device_passkeys.sql`; tests then `crates/delilah-daemon/src/passkey.rs` (register/verify start/finish per device, RP id = tailnet host)
- [ ] T073 [US5] Tests then `app/src/mobile/screens/Lock.tsx`: Face ID switch in Más, lock on open and on `visibilitychange` hidden, unlock by passkey assertion; the token is never gated by it
- [ ] T074 [US5] Strings in `app/src/i18n/en/mobile.ts`; coverage test green

---

## Phase 10: Polish & cross-cutting

- [ ] T075 [P] Playwright smoke `app/e2e/mobile.spec.ts` against a preview with mobile on: pair → answer a fake ask → card leaves Esperan
- [ ] T076 [P] Run quickstart §1–§4 end to end in a preview and fix what fails
- [ ] T077 [P] Update `docs/usage.md` (every mobile screen), `docs/status.md` (mobile built, voice pending), `docs/architecture.md` (`/m` entry, push, auth), `docs/decisions.md` (`/m` as a second Vite entry served from disk)
- [ ] T078 Security + architecture review of the full diff (high risk: auth, contracts, migrations); one round of fixes

---

## Dependencies & execution order

- Setup (T001–T003) → **US0a** (Phase 2) → **US0b** (Phase 3) → Shell (Phase 4) → **US1** (Phase 5).
- After US1: **US2**, **US3**, **US4** touch different screens and server modules and can run in parallel worktrees (shared files: `app/src/api.ts` and `app/src/i18n/en/mobile.ts`; merge those by appending).
- **US5** after US1 (needs the Bandeja and inbox events); its Face ID part (T072–T073) is optional and last.
- Inside a phase: tests → migration/store → routes → client → strings.
- US3's agent picker and US4's per-agent usage read 016's provider list; without 016 they ship Claude-only.

## Parallel examples

- US0a tests: T004, T005, T006, T007, T008, T009, T010 together (different files).
- US0a client: T019 and T020 while T015–T018 are in progress.
- US1 cards: T040, T041, T042, T043 together; T039 (server) alongside.
- US2: T046 (server) with T047, T049, T050, T051.
- US3 server: T054, T055, T056, T057 together.

## Implementation strategy

1. **PR 1 (security foundation)**: Phases 1–3. Nothing visible on the phone yet; mobile off = today.
2. **PR 2 (MVP)**: Phase 4 + US1: pair and answer from the phone.
3. **PR 3–5**: US2, US3, US4 (parallel worktrees possible).
4. **PR 6**: US5 push (+ optional passkey lock).
5. Voice (FR-040) is a later feature, not in these tasks.
