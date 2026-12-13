# Work packages — 018-mobile-ui

Source: specs/018-mobile-ui/tasks.md · 78 pending tasks · 18 packages

Check names: `rust:delilah-daemon` = `cargo test -p delilah-daemon`; `app` = `cd app && npx tsc --noEmit && npx vitest related --run <files>` (i18n: `npx vitest run src/i18n/coverage.test.ts`); `tauri` = `cargo test --manifest-path app/src-tauri/Cargo.toml`.

Files marked `(shared)` are touched by more than one package that could otherwise run side by side (US2/US3/US4 share `app/src/api.ts` and `app/src/i18n/en/mobile.ts`; new routes also touch `crates/delilah-daemon/src/api.rs` and `auth/class.rs`). Merge shared files by appending.

## WP-01 Setup: deps, auth skeleton, mobile Vite entry
- Phase: 1 Setup
- Tasks: T001, T002, T003
- Files: crates/delilah-daemon/Cargo.toml, crates/delilah-daemon/src/auth/mod.rs, crates/delilah-daemon/src/lib.rs, app/vite.mobile.config.ts, app/mobile.html, app/src/mobile/main.tsx, app/package.json, app/.gitignore
- Depends on: —
- Parallel group: 1A
- Acceptance: setup — `cargo build -p delilah-daemon` passes; `build:mobile` produces `dist-mobile/`; module `auth` registered
- Checks: rust:delilah-daemon, app
- Reviewers: architecture

## WP-02 Device store and migration
- Phase: 2 US0a (high risk)
- Tasks: T004, T005, T011, T012
- Files: crates/delilah-daemon/migrations/NNNN_devices.sql, crates/delilah-daemon/src/auth/devices.rs
- Depends on: WP-01
- Parallel group: 2A
- Acceptance: FR-061 — token shown once, only SHA-256 stored; 30-day sliding expiry; revoked/expired invalid; last_seen throttled to 1/min; existing DB migrates
- Checks: rust:delilah-daemon
- Reviewers: migration, security

## WP-03 Pairing and rate limit
- Phase: 2 US0a (high risk)
- Tasks: T006, T013
- Files: crates/delilah-daemon/src/auth/pairing.rs
- Depends on: WP-01
- Parallel group: 2A
- Acceptance: FR-060 — 6-digit code + secret, 5 min, single use, dies after 5 wrong tries, per-source and global rate limit → 429
- Checks: rust:delilah-daemon
- Reviewers: security

## WP-04 Desktop Devices panel (client side)
- Phase: 2 US0a
- Tasks: T019, T020, T021
- Files: app/src/api.ts, app/package.json, app/src/settings/qr.ts, app/src/settings/Devices.tsx, app/src/settings/Devices.test.tsx, app/src/i18n/en/devices.ts, app/src/settings/ (settings screen mount, guess)
- Depends on: WP-01 (codes against the contract in contracts/api.md; WP-06 provides the server)
- Parallel group: 2A
- Acceptance: FR-065 — list (name, paired at, last seen), revoke with confirm, pairing dialog with offline QR, code and 5-minute countdown
- Checks: app
- Reviewers: contract

## WP-05 Caller classifier, permission classes, socket auth
- Phase: 2 US0a (high risk)
- Tasks: T007, T008, T009, T014, T015, T016, T017
- Files: crates/delilah-daemon/src/api.rs, crates/delilah-daemon/src/state.rs, crates/delilah-daemon/src/auth/caller.rs, crates/delilah-daemon/src/auth/class.rs, crates/delilah-daemon/src/events.rs, crates/delilah-daemon/src/live.rs, crates/delilah-daemon/src/terminal.rs
- Depends on: WP-02
- Parallel group: 2B
- Acceptance: FR-062, FR-063, FR-064, FR-052, SC-002 — proxy markers never local; one token check for HTTP and sockets (`delilah.v1` subprotocol); class table covers every route (fail closed); terminal ignores device input/resize; mobile off = golden test unchanged
- Checks: rust:delilah-daemon
- Reviewers: security, contract, architecture

## WP-06 Devices API and auth docs
- Phase: 2 US0a (high risk)
- Tasks: T010, T018, T022
- Files: crates/delilah-daemon/src/auth/api.rs, crates/delilah-daemon/src/api.rs, docs/decisions.md, docs/architecture.md, docs/status.md
- Depends on: WP-02, WP-03, WP-05
- Parallel group: 2C
- Acceptance: FR-060, FR-065 — pairing/pair/list/revoke routes with classes; revoke makes the next device call 401; devices get 403 on pairing routes; redeem body never logged
- Checks: rust:delilah-daemon
- Reviewers: contract, security

## WP-07 Mobile switch, config and /m serving (server)
- Phase: 3 US0b (high risk)
- Tasks: T023, T024, T025, T026, T027
- Files: crates/delilah-daemon/src/mobile.rs, crates/delilah-daemon/src/config.rs, crates/delilah-daemon/src/api.rs, crates/delilah-daemon/src/auth/class.rs, specs/018-mobile-ui/research.md
- Depends on: WP-06
- Parallel group: 3A
- Acceptance: FR-070, FR-071, FR-050, FR-001 — switch applies without restart; off → tailnet host 403 and `/m` 404; on → `/m` served (503 if dir missing), API needs token; T023 records real Tailscale headers or marks them unverified
- Checks: rust:delilah-daemon
- Reviewers: security, contract

## WP-08 Mobile switch: Tauri bundle, settings UI, docs
- Phase: 3 US0b
- Tasks: T028, T029, T030
- Files: app/src-tauri/tauri.conf.json, app/src-tauri/src/ (sidecar spawn, guess), scripts/preview.sh, app/src/settings/Mobile.tsx, app/src/settings/Mobile.test.tsx, app/src/api.ts, app/src/i18n/en/mobile-settings.ts, docs/usage.md, docs/status.md
- Depends on: WP-07
- Parallel group: 3B
- Acceptance: FR-072 — tailnet name, switch, copyable `tailscale serve` command, last remote request; `dist-mobile` bundled and passed as `DELILAH_MOBILE_DIR`; setup documented
- Checks: app, tauri
- Reviewers: contract

## WP-09 Mobile shell
- Phase: 4 Mobile shell
- Tasks: T031, T032, T033, T034, T035, T036, T037, T038
- Files: app/src/api.ts, app/src/api.test.ts, app/src/mobile/router.ts, app/src/mobile/auth.ts, app/src/mobile/live.ts, app/src/mobile/screens/Pair.tsx, app/src/mobile/Shell.tsx, app/src/mobile/mobile.css, app/src/mobile/main.tsx, app/src/i18n/en/mobile.ts, app/scripts/check-mobile-size.mjs (plus a test next to each)
- Depends on: WP-08
- Parallel group: 4A
- Acceptance: FR-001..002, FR-004..006, FR-015 — pair in a browser at phone size, tab bar, connection indicator, empty Bandeja; desktop `api.ts` calls unchanged; bundle < 250 KB gzip
- Checks: app
- Reviewers: security, architecture

## WP-10 US1 Bandeja: answer what waits
- Phase: 5 US1
- Tasks: T039, T040, T041, T042, T043, T044, T045
- Files: crates/delilah-daemon/src/actions.rs, crates/delilah-daemon/src/api.rs, crates/delilah-daemon/src/auth/class.rs, app/src/api.ts, app/src/mobile/components/cards/PermissionCard.tsx, app/src/mobile/components/cards/QuestionCard.tsx, app/src/mobile/components/cards/PlanCard.tsx, app/src/mobile/components/cards/DoneCard.tsx, app/src/mobile/screens/Inbox.tsx, app/src/i18n/en/mobile.ts (plus tests)
- Depends on: WP-09
- Parallel group: 5A
- Acceptance: FR-010, FR-020, FR-022, US1 — approve a permission in one tap; stop-all (answer class) with confirm; an ask answered elsewhere disappears
- Checks: rust:delilah-daemon, app
- Reviewers: contract

## WP-11 US2 Tareas and Tarea
- Phase: 6 US2
- Tasks: T046, T047, T048, T049, T050, T051, T052, T053
- Files: crates/delilah-daemon/src/history.rs, crates/delilah-daemon/src/api.rs (shared), crates/delilah-daemon/src/auth/class.rs (shared), app/src/api.ts (shared), app/src/i18n/en/mobile.ts (shared), app/src/mobile/screens/Tasks.tsx, app/src/mobile/screens/Task.tsx, app/src/mobile/components/Conversation.tsx, app/src/mobile/components/TerminalTab.tsx, app/src/mobile/components/ChangesTab.tsx, app/src/mobile/components/HistoryTab.tsx, app/src/mobile/components/Details.tsx (plus tests)
- Depends on: WP-10
- Parallel group: 6A
- Acceptance: FR-011, FR-012, FR-052 — send a message and see the reply; read-only terminal never sends resize; stop agent after confirm; agent content rendered without raw HTML
- Checks: rust:delilah-daemon, app
- Reviewers: contract, security

## WP-12 US3 Nueva (launch work)
- Phase: 7 US3
- Tasks: T054, T055, T056, T057, T058, T059, T060
- Files: crates/delilah-daemon/src/projects.rs, crates/delilah-daemon/src/api.rs (shared), crates/delilah-daemon/src/auth/class.rs (shared), crates/delilah-daemon/src/branching.rs, crates/delilah-daemon/src/attachments.rs, app/src/api.ts (shared), app/src/i18n/en/mobile.ts (shared), app/src/mobile/screens/New.tsx, app/src/mobile/components/ConfirmSheet.tsx, app/src/ (project settings template editor, guess: app/src/settings/ProjectSettings.tsx) (plus tests)
- Depends on: WP-10
- Parallel group: 7A
- Acceptance: FR-013, FR-021 — launch with non-default base branch and agent after the confirmation sheet; attachments magic-byte checked, 10 MB cap; device launches logged by name; absent `base_branch` = today
- Checks: rust:delilah-daemon, app
- Reviewers: contract, security

## WP-13 US4 Más: Mac state and usage
- Phase: 8 US4
- Tasks: T061, T062, T063, T064, T065
- Files: crates/delilah-daemon/src/actions.rs, crates/delilah-daemon/src/state.rs, crates/delilah-daemon/src/mac.rs, crates/delilah-daemon/src/api.rs (shared), crates/delilah-daemon/src/auth/class.rs (shared), app/src/api.ts (shared), app/src/i18n/en/mobile.ts (shared), app/src/mobile/screens/More.tsx, app/src/mobile/Shell.test.tsx (plus tests)
- Depends on: WP-10
- Parallel group: 8A
- Acceptance: FR-014, FR-015 — one usage bar per configured provider (old fields unchanged); keep-awake via `caffeinate`; stale mode disables actions on every screen
- Checks: rust:delilah-daemon, app
- Reviewers: contract

## WP-14 US5 Web Push server
- Phase: 9 US5
- Tasks: T066, T067, T068, T069
- Files: crates/delilah-daemon/Cargo.toml, crates/delilah-daemon/src/push/keys.rs, crates/delilah-daemon/src/push/subscriptions.rs, crates/delilah-daemon/src/push/send.rs, crates/delilah-daemon/src/push/mod.rs (guess), crates/delilah-daemon/migrations/NNNN_push_subscriptions.sql, crates/delilah-daemon/src/inbox.rs, crates/delilah-daemon/src/api.rs, crates/delilah-daemon/src/auth/class.rs
- Depends on: WP-10
- Parallel group: 9A
- Acceptance: FR-030, FR-031 — content-free payload; per-type toggles, quiet hours, badge; dead subscription (404/410) removed; test push 409 without subscription; digest endpoints
- Checks: rust:delilah-daemon
- Reviewers: migration, contract, security

## WP-15 US5 PWA and Avisos (client)
- Phase: 9 US5
- Tasks: T070, T071
- Files: app/public/m/manifest.webmanifest, app/public/m/sw.js, app/public/m/ (icons), app/src/mobile/main.tsx, app/src/mobile/screens/Notices.tsx, app/src/mobile/screens/Inbox.tsx, app/src/api.ts
- Depends on: WP-14
- Parallel group: 9B
- Acceptance: FR-003, FR-030, FR-031 — installable; push tap lands on `/m/#/inbox/<id>`; Avisos toggles, quiet hours and test push; "Mientras no estabas" digest card
- Checks: app
- Reviewers: contract

## WP-16 US5 Face ID lock (optional, last)
- Phase: 9 US5
- Tasks: T072, T073, T074
- Files: crates/delilah-daemon/Cargo.toml, crates/delilah-daemon/migrations/NNNN_device_passkeys.sql, crates/delilah-daemon/src/passkey.rs, crates/delilah-daemon/src/api.rs, crates/delilah-daemon/src/auth/class.rs, app/src/mobile/screens/Lock.tsx, app/src/mobile/screens/More.tsx, app/src/i18n/en/mobile.ts
- Depends on: WP-15
- Parallel group: 9C
- Acceptance: FR-051 — passkey register/verify per device (RP id = tailnet host); lock on open and when hidden; token never gated by it. T074 also covers the push/Avisos strings from WP-14/15
- Checks: rust:delilah-daemon, app
- Reviewers: migration, security, contract

## WP-17 Polish: e2e, quickstart, docs
- Phase: 10 Polish
- Tasks: T075, T076, T077
- Files: app/e2e/mobile.spec.ts, docs/usage.md, docs/status.md, docs/architecture.md, docs/decisions.md
- Depends on: WP-10, WP-11, WP-12, WP-13, WP-16
- Parallel group: 10A
- Acceptance: SC — pair → answer a fake ask → card leaves Esperan; quickstart §1–§4 pass in a preview; docs match what is built
- Checks: app
- Reviewers: —

## WP-18 Final security + architecture review
- Phase: 10 Polish
- Tasks: T078
- Files: — (review of the full diff)
- Depends on: WP-17
- Parallel group: 10B
- Acceptance: FR-050, FR-064 — one review round with fixes; no open blockers
- Checks: rust:delilah-daemon, app, tauri
- Reviewers: security, architecture, contract, migration
