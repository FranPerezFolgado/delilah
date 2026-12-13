# Feature Specification: Remote control from the phone (mobile UI served by the daemon)

**Feature Branch**: `018-mobile-ui`

**Created**: 2026-12-02

**Status**: Draft

**Input**: "I don't want a tunnel that opens the desktop app as is. I want a tunnel, an address, and
a specific Delilah interface for the phone." Design iterated in
[docs/redesign/mobile-draft.html](../../docs/redesign/mobile-draft.html) (interactive prototype,
13 jump points). Task LIBRE-51 "Remote control".

This spec is the **UI layer** on top of [008-mobile-access-analysis](../008-mobile-access-analysis/spec.md)
(decision 96: `tailscale serve`, tailnet only, per-device tokens paired by QR, destructive and
config actions refused to devices, terminal read-only). Roadmap steps 1–2 of
[008 research R7](../008-mobile-access-analysis/research.md) (device auth, mobile switch) are
**not built yet** (`docs/status.md`: "next: roadmap step 1, device auth"), so this feature
**includes them as its foundational stories** (US0a, US0b), following 008 R3, R7,
[contracts/device-auth.md](../008-mobile-access-analysis/contracts/device-auth.md) and
[data-model.md](../008-mobile-access-analysis/data-model.md). Step 3 of that roadmap (phone layout
as a breakpoint on the desktop UI) is **replaced**: the phone gets its own app.

## Decisions taken in the design

1. Home is the **Bandeja** (inbox).
2. A permission is approved with **one tap** from its card.
3. The **terminal** is an extra read-only tab behind the conversation, shown only if the session
   has a terminal (not in chat mode).
4. Launching a task also chooses **agent** (Claude, agy, any configured provider) and **base branch**.
5. The **Oficina/playground** is not on mobile.
6. **Multi-language** with the same i18n system as the desktop; light/dark follows the system.
7. **All extras are kept** (A1–A4, B1–B5, C1–C4, D1–D5, E1–E2); none conflicts with another.
   **E3 (read-only mode) is dropped.** Build order lets the lower-value ones land last.
8. **Voice**: v1 uses the iPhone keyboard dictation; an own record button with local transcription
   is a separate later phase (FR-040).
9. **Device auth and the mobile switch (008 steps 1–2) are part of this feature**, as its first
   shippable steps; with mobile off, nothing changes for local callers.

## User Scenarios & Testing *(mandatory)*

### User Story 0a - Pair a phone and cut it off (Priority: P1, foundational)

On the desktop the user opens "Devices", starts a pairing, and sees a QR plus a 6-digit code valid
for 5 minutes. The phone opens the address, redeems the code with a device name and receives its
own token. The desktop lists every paired device (name, paired at, last seen) and can revoke any of
them at once.

**Why this priority**: nothing on the phone may exist before remote callers can be told apart and
cut off (008 R3, blocking finding).

**Independent Test**: in a preview with mobile on, pair a fake device with curl, call a read route
with its token (200), a destructive route (403), no token on the tailnet host (401); revoke it and
the next call gets 401. Local calls (CLI, desktop) keep working without a token.

**Acceptance Scenarios**:

1. **Given** a pairing started on the desktop, **When** the phone redeems the code within 5 minutes, **Then** a device is created and a token is returned once; the code cannot be used again.
2. **Given** 5 wrong codes, **Then** that pairing dies and a new one must be started.
3. **Given** a remote request (tailnet host) with no token, an invalid, expired or revoked one, **Then** it gets 401, on HTTP and on the events, terminal and chat sockets alike.
4. **Given** a device token, **When** it calls a destructive or config route, **Then** it gets 403.
5. **Given** a device token on the terminal socket, **When** it sends input or a resize, **Then** they are ignored.
6. **Given** a revoked device, **Then** its next request gets 401 and the device disappears from the active list.

### User Story 0b - Switch mobile on (Priority: P1, foundational)

In settings the user enters the Mac's tailnet name and turns mobile on. One switch accepts the
tailnet host and origin **and** enforces device tokens for them; there is no way to get one without
the other. A setup guide shows the `tailscale serve` command. With mobile off nothing is served or
accepted beyond today.

**Independent Test**: with the switch off, a request with the tailnet host gets 403 as today and
`/m` is not served; with it on, `/m` loads and the API needs a token.

**Acceptance Scenarios**:

1. **Given** mobile off, **Then** the tailnet host is refused, no pairing route answers and the mobile app is not served (SC-002).
2. **Given** mobile on, **Then** the mobile app is served same-origin by the daemon and every remote API call requires a device token.

### User Story 1 - Answer what waits (Priority: P1)

From a push or by opening the app, the user lands on the Bandeja, sees what waits (permission,
question, plan), and answers from the card with the minimum context needed.

**Independent Test**: with a paired device and an agent asking for a permission, the user approves it in
one tap from the Bandeja and the agent continues on the Mac.

**Acceptance Scenarios**:

1. **Given** a permission, question and plan waiting, **When** the Bandeja opens, **Then** the
   filter "Esperan" shows the three cards, each answerable in place (Approve/Deny, option, Approve plan / Ask changes).
2. **Given** an answered card, **When** the daemon confirms, **Then** the card shows the result and leaves "Esperan".
3. **Given** the answer fails (Mac asleep, ask already answered elsewhere), **Then** the card says why and nothing is marked answered.

### User Story 2 - Follow and steer a task (Priority: P1)

The user opens a task and sees conversation, optional terminal, changes and history; can write to
the agent, use quick replies, stop the agent.

**Independent Test**: open a running task on the phone, send a message, see it reach the agent and
the reply appear; stop the agent after confirming.

**Acceptance Scenarios**:

1. **Given** a task, **When** opened, **Then** it lands on the conversation; Terminal appears only if the session has one and is read-only (no input, no resize).
2. **Given** the composer, **When** the user sends, **Then** the toast reads "Mensaje enviado a Delilah" (localized) and the message reaches the agent.
3. **Given** "Parar el agente", **Then** a confirmation sheet shows before anything happens.

### User Story 3 - Launch work (Priority: P2)

From "Nueva" the user picks project, agent, base branch, title and instructions (or a template),
reviews a confirmation sheet, and launches or saves to backlog. "+ Idea" captures a title only.

**Independent Test**: launch a task with a non-default agent and base branch from the phone; on the
Mac the task starts with exactly those.

**Acceptance Scenarios**:

1. **Given** the form, **When** "Revisar" is pressed, **Then** a sheet lists project, agent, base branch and what will run; nothing starts until confirmed.
2. **Given** an idea captured, **Then** it is created in backlog with no agent started.

### User Story 4 - Know the state of the Mac and of the agents (Priority: P2)

The header always shows connection state. In "Más": Mac state with keep-awake, usage **per configured
agent** (Claude, agy, and any future provider), notification settings, Face ID, stop all agents.

**Independent Test**: with two providers configured, "Uso" shows two bars; put the preview daemon
down and the app shows "visto por última vez" with actions disabled.

**Acceptance Scenarios**:

1. **Given** the Mac is asleep or unreachable, **Then** the app shows "visto por última vez", keeps what it last had, and disables every action that would not arrive (E2).
2. **Given** several configured agents, **Then** "Uso" shows one bar per agent with the alert mark at 80 %; an agent with no usage data says so; a newly added provider appears with no app change.
3. **Given** "Parar todos", **Then** a confirmation sheet names how many agents will stop.

### User Story 5 - Be told and be locked (Priority: P3)

Push for permission, question, plan, done, failed; quiet hours; icon badge; Face ID on opening.

**Independent Test**: subscribe the installed app, send a test push from Avisos, receive it with no
work content; tap it and land on the right card.

**Acceptance Scenarios**:

1. **Given** quiet hours, **Then** no push is sent in the window, and the Bandeja digest ("Mientras no estabas") summarises what happened.
2. **Given** a push on iOS, **Then** tapping it opens the exact card (iOS web push has no action buttons).
3. **Given** Face ID on, **Then** the app locks on opening and after backgrounding; unlock uses a WebAuthn passkey.

### Edge Cases

- Token revoked while the app is open: next call returns 401, the app returns to the pairing screen and clears its token.
- Token unused for 30 days: it expires by itself (sliding lifetime) and the phone must pair again.
- Two phones paired: both see the same Bandeja; an ask answered on one disappears from the other.
- Phone locked ≥ 10 min: on unlock the app reconnects the events stream and refetches the Bandeja before showing actions.
- Content from repo/ticket/agent is shown as text only; never a link or button that acts on the Mac.
- Notification payloads carry no work content on the lock screen (008 FR-003): title is generic, detail only after opening.
- Work Mac without tailnet: the phone UI is reachable only if the mobile switch is on; otherwise nothing is served.
- Daemon down while the Mac is awake: the installed app shows its cached shell with "no se puede contactar con el Mac"; a first load shows the proxy's error page.
- A local process forging Tailscale identity headers gains nothing: those headers are logged, never trusted as the only check.

## Requirements *(mandatory)*

### Functional Requirements

**Device auth (008 step 1)**
- **FR-060**: The desktop can start a pairing that shows a QR and a 6-digit code, valid 5 minutes, single use; 5 wrong tries kill it. The redeem route is the only remote route without a token, and it is rate limited.
- **FR-061**: Each paired device has its own bearer token, stored only hashed, shown once; lifetime 30 days sliding; last seen updated at most once a minute.
- **FR-062**: One shared check authenticates remote callers on HTTP and on the events, terminal and chat sockets (token in the socket subprotocol, since browsers cannot set socket headers). Missing/invalid/expired/revoked → 401 before any work.
- **FR-063**: A request is local only if its host is a loopback name; local callers (CLI, hooks, desktop app) need no token and keep today's rules. A request with the tailnet host is remote and always needs a device token, with or without origin.
- **FR-064**: Every route has a permission class (read / answer / launch / destructive-config) declared in one place. Destructive-config is refused to device tokens with 403. A route with no class is refused to devices (fail closed).
- **FR-065**: The desktop has a "Devices" panel: name, paired at, last seen, revoke (immediate).
- **FR-066**: Tailscale identity headers are logged as defence in depth, never as the only check.

**Mobile switch (008 step 2)**
- **FR-070**: Settings hold the Mac's tailnet name and a mobile switch. The switch turns on, together and only together, acceptance of the tailnet host and origin and token enforcement for them.
- **FR-071**: With mobile off, behaviour and exposure are exactly today's: no tailnet host, no extra origin, no pairing route, no mobile app served.
- **FR-072**: Settings show the `tailscale serve` command to run and whether the tailnet host has been seen.

**Serving and shell**
- **FR-001**: The daemon serves the mobile app on its own route (`/m`), same origin as the API, separate from the desktop UI. The desktop bundle is not loaded on the phone, and the mobile bundle is not loaded on the desktop.
- **FR-002**: The mobile app is a separate entry in the existing UI project (own index, own router), reusing the desktop's API types, i18n, phase names and status tokens.
- **FR-003**: Installable as a home-screen web app (manifest, service worker); works as a normal page without install.
- **FR-004**: Every user-visible string goes through i18n, in every language the desktop supports. No string is hard-coded (the prototype is Spanish only).
- **FR-005**: Light/dark follow the system; same status colours and phase names as the desktop.
- **FR-006**: A pairing screen redeems the code (typed or from the QR link) and stores the token in the app's own storage, never in a cookie.

**Screens** (prototype: `docs/redesign/mobile-draft.html`)
- **FR-010**: Bandeja: filter Esperan/Todo; permission, question, plan and done cards; "Mientras no estabas" digest; "+ Idea"; "Parar todo" row.
- **FR-011**: Tareas: filter by phase; live status; expandable parent task with subtasks (D2); phase change.
- **FR-012**: Tarea: tabs Conversación, Terminal (read-only, conditional), Cambios, Historial; "Detalles" panel (PR and CI, Autopilot, saving mode, Jira ticket read-only, mark done / reopen with Undo); quick-reply chips; composer with attach and mic.
- **FR-013**: Nueva: project, agent (any configured provider), base branch, title, instructions, template chips, attach; confirmation sheet; backlog option.
- **FR-014**: Más: Mac state + keep-awake; usage per agent; Avisos page; Face ID switch; Parar todos; list of desktop-only actions.
- **FR-015**: Header connection indicator on every screen; stale mode (E2) disables actions.

**Server side** (what is missing, see "Endpoints" below)
- **FR-020**: Every action the phone calls is classified by the permission class (FR-064). The destructive/config class is refused to device tokens server-side; the phone never offers it.
- **FR-021**: Launch actions from a device need the confirmation sheet client-side and are logged with the device name.
- **FR-022**: The mobile app needs no new write capability beyond launch and answer; "mark done / reopen" and "stop agent" use existing endpoints and are classified answer-level.

**Notifications**
- **FR-030**: Web Push from the daemon on inbox events, payload content-free; per-type toggles, quiet hours and icon badge stored per device on the daemon.
- **FR-031**: A test push can be sent from the Avisos page.

**Voice**
- **FR-040** *(later phase, not v1)*: a record button in Idea rápida and the task composer; audio goes to a daemon endpoint that transcribes **locally**; no audio leaves the Mac; model size and download are a setting on the Mac. v1 relies on the keyboard dictation.

**Security (inherits 008)**
- **FR-050**: All remote routes require a device token; the mobile route is not served unless the mobile switch is on.
- **FR-051**: Face ID is a client-side lock plus a WebAuthn passkey; it protects the app UI, it does not replace the token.
- **FR-052**: Terminal over a device token never accepts input or `resize`.

### Endpoints per screen

Existing (from `crates/delilah-daemon/src/api.rs`) vs missing:

| Screen / feature | Uses | Status |
|---|---|---|
| Pairing, devices, revoke | `/api/v1/devices/*` (008 contract) | **missing** (US0a) |
| Bandeja list, dismiss | `GET /api/v1/inbox`, `POST /inbox/{id}/dismiss` | exists |
| Answer permission/question | `POST /api/v1/asks/{id}/answer`, `/release` | exists |
| Approve plan | `POST /api/v1/tasks/{key}/phase`, `/handoff` | exists; check plan approval path |
| Live updates | `GET /api/v1/events` (stream) | exists; needs device auth |
| Tasks, phases | `GET /api/v1/tasks`, `POST /tasks/{key}/phase` | exists |
| Reply to agent | `POST /api/v1/sessions/{id}/reply` | exists |
| Terminal read | `GET /api/v1/tasks/{key}/terminal` (socket) | exists; device = read-only |
| Changes | `GET /tasks/{key}/changes`, `/changes/diff` | exists |
| PR/CI | `GET /api/v1/prs`, task prs routes | exists |
| Autopilot / saving | `POST /tasks/{key}/autopilot`, `/autofix` | exists; confirm "saving mode" endpoint |
| Done / reopen / stop | `POST /tasks/{key}/done`, `/reopen`, session `/close` | exists |
| Jira ticket | `GET /api/v1/jira/issues/{key}` | exists (read only) |
| Usage per agent | `GET /api/v1/usage` | **extend**: one entry per configured provider |
| Create task, launch | `POST /api/v1/tasks`, `POST /api/v1/runs` | exists; add agent + base branch if missing |
| Base branches list | per project | **missing** |
| History timeline | task events/activity | **missing or partial**: needs per-task |
| "Mientras no estabas" digest | derived from activity since last seen | **missing**: `last_seen` per device |
| Stop all agents | loop over sessions | **missing**: one endpoint, answer class |
| Mac state, keep-awake | — | **missing**: read keep-awake state, toggle |
| Attach photo | upload to task workspace | **missing**: capped, image types only |
| Push subscribe, settings, quiet hours, badge count | — | **missing** |
| Task templates | — | **missing**: stored per project |
| Face ID passkey register/verify | — | **missing** (WebAuthn) |
| Transcription | — | **missing**, later phase |

### Key Entities

- **Device**: a paired phone or tablet. Name, token hash, paired at, last seen, expires at (30 days sliding), revoked at.
- **Pairing code**: 6 digits + QR secret, expires in 5 minutes, single use, wrong-try count. `issued → redeemed | expired`.
- **Permission class**: read / answer / launch / destructive-config, one per route.
- **Mobile settings**: tailnet name, mobile switch (on/off).
- **Push subscription**: per device; endpoint and keys, per-type toggles, quiet hours, badge count.
- **Task template**: per project; name and instructions; edited on the desktop only.
- **Passkey**: per device; credential for the Face ID unlock.

## Build order (each step shippable, mobile off = today)

0a. **Device auth** (008 step 1): devices, pairing, shared token check, permission classes, terminal read-only for devices, Devices panel. *M–L*
0b. **Mobile switch** (008 step 2): tailnet name, switch, same-origin serving, setup guide. *S*
1. **Shell**: `/m` route, entry, i18n, pairing screen, connection indicator, empty Bandeja. *S–M*
2. **Answer**: Bandeja with live events, permission/question/plan cards, reply, stop agent. This is the first useful release. *M*
3. **Follow**: Tareas, Tarea (conversation, changes, terminal read-only, history, details). *M–L*
4. **Launch**: Nueva, confirmation sheet, quick idea, templates, attach. *M*
5. **Mac and usage**: Más, usage per provider, keep-awake, stop all, stale mode. *S–M*
6. **Push**: install, service worker, Web Push, content-free payloads, Avisos, quiet hours, badge, digest. *M*
7. **Lock**: Face ID passkey. *S*
8. **Voice** (optional, later): local transcription endpoint and record button. *M*

Steps 5 and 7 are the lowest priority if time is short.

## Resolved questions

1. Extras: all kept except E3.
2. Mark done / reopen: allowed to device tokens (answer class); it has Undo.
3. Saving mode: maps to the task's existing saving-mode setting.
4. Templates: stored per project, edited from the desktop only.
5. Attach photo: images only, 10 MB cap, stored in the task workspace.
6. 008 steps 1–2: folded into this feature (decision 9 above), with 008's proposed lifetimes (5-minute codes, 30-day sliding tokens).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From a push to the answer sent takes ≤ 3 taps and under 30 s on a normal connection.
- **SC-002**: With mobile off, nothing in the daemon's exposure changes (008 SC-006): every request that is refused today is still refused, and every local caller works without a token.
- **SC-003**: Adding a new agent provider on the Mac shows it in Nueva and in Usage with no mobile code change.
- **SC-004**: Every string of the mobile app exists in all desktop languages (checked by the same i18n test).
- **SC-005**: No screen offers an action the server would refuse to a device token.
- **SC-006**: 100 % of routes have a permission class; a revoked device is refused on its very next request.
- **SC-007**: Pairing a new phone, from opening "Devices" to the Bandeja on the phone, takes under 2 minutes.

## Assumptions

- Single user, own devices; the daemon stays the single source of truth.
- iPhone first (iOS 16.4+ for push in an installed app); Android noted where it differs.
- The prototype is a design reference, not code to ship.
- Tailscale is installed and `tailscale serve` is run by the user; Delilah does not install or drive it.
- The work Mac uses this only if IT approves Tailscale (008 R5).
- The list of configured agents comes from [016-agent-providers](../016-agent-providers/spec.md)
  (`GET /api/v1/agents`, PR #56, not on `main` yet). Steps that need it (Nueva's agent picker,
  usage per agent) land after it; until then the only agent is Claude.
- "Every language the desktop supports" is Spanish and English today.
- Local processes keep full access (the separate known problem in `docs/status.md`), neither fixed nor worsened here.
