# Work packages — Rebump 2026-12 · Inbox and board (024)

Source: specs/024-rebump-inbox-board/tasks.md · 29 pending tasks · 15 packages

Notes: T001 and T024 (docs/redesign crops) and T023 (e2e) are moved to the final phase as requested. `InboxView.tsx` has one writer per group: WP-04 → WP-06 → WP-07 → WP-08 → WP-09, strictly in sequence. `api.ts`: WP-02 (T005) then WP-06 (T012). `StatusBar.tsx`: WP-07 (T014) then WP-12 (T022).

## WP-01 Kind policy and audit (daemon)
- Phase: 2 Foundational
- Tasks: T002, T003, T004
- Files: specs/024-rebump-inbox-board/audit.md, crates/delilah-daemon/src/inbox_policy.rs, crates/delilah-daemon/tests/fixtures/needs_you_kinds.json, crates/delilah-daemon/src/inbox.rs, crates/delilah-daemon/src/lib.rs (guess), crates/delilah-daemon/src/main.rs (guess), app/src/vocab.ts and app/src/phases.ts (read only)
- Depends on: —
- Parallel group: 2A
- Acceptance: FR-001, FR-002, FR-012, FR-016 — audit lists the gaps; `needs_you`/`blocking`/`life` per kind live in one daemon module; `is_blocking()` and `notice_kind()` read it; fixtures pin the counted set and `blocking_kinds.json` is unchanged
- Checks: cargo test -p delilah-daemon
- Reviewers: architecture

## WP-02 Client contract and NEEDS_YOU list
- Phase: 2 Foundational
- Tasks: T005
- Files: app/src/api.ts, app/src/vocab.test.ts
- Depends on: WP-01
- Parallel group: 2B
- Acceptance: FR-011, FR-016 — `InboxItem.expires_at?: string` and an exported `NEEDS_YOU` list exist; `vocab.test.ts` checks `BLOCKING` and `NEEDS_YOU` against both fixtures
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: contract

## WP-03 Missing Inbox items (daemon)
- Phase: 3 US1 The Inbox is the whole queue
- Tasks: T006, T007
- Files: crates/delilah-daemon/src/inbox.rs
- Depends on: WP-01
- Parallel group: 3A
- Acceptance: FR-001, FR-002, FR-004, SC-001 — a failed task, a branch error and a branch behind its base each produce an Inbox item from existing signals; the missing conflict detector is recorded as out of reach
- Checks: cargo test -p delilah-daemon
- Reviewers: —

## WP-04 Inbox UI: board parity and "Listo para revisar"
- Phase: 3 US1 The Inbox is the whole queue
- Tasks: T008, T009
- Files: app/src/components/InboxView.tsx, app/src/components/InboxView.css, app/src/components/InboxView.test.tsx, app/src/i18n/en/InboxView.ts
- Depends on: WP-01, WP-02
- Parallel group: 3A
- Acceptance: FR-001, FR-003, SC-001 — every "Te espera"/"Error" board status has an Inbox item with the same primary action; ready-to-review items show checks, agent summary and Changes/PR links; empty state kept
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: —

## WP-05 Notice expiry (daemon)
- Phase: 4 US3 Notices that expire
- Tasks: T010, T011
- Files: crates/delilah-daemon/src/inbox.rs, crates/delilah-daemon/src/api.rs, crates/delilah-daemon/src/inbox_policy.rs
- Depends on: WP-03
- Parallel group: 4A
- Acceptance: FR-011, FR-012, FR-013, FR-015, FR-024 — `expires_at` is derived per kind (24 h / 2 d / 7 d), absent on `needs_you` items, expired notices are dropped from `/inbox`, and `?include_expired=1` returns the last 7 days; no migration
- Checks: cargo test -p delilah-daemon
- Reviewers: contract

## WP-06 Notices UI: expiry, clear, history
- Phase: 4 US3 Notices that expire
- Tasks: T012
- Files: app/src/components/InboxView.tsx, app/src/components/InboxView.css (guess), app/src/components/InboxView.test.tsx, app/src/api.ts, app/src/i18n/en/InboxView.ts
- Depends on: WP-04, WP-05
- Parallel group: 4B
- Acceptance: FR-013, FR-014 — remaining-time hint, ✕ per notice, "Limpiar avisos" in the notices header only for notices with Deshacer, collapsed "Caducados" group fed by `inbox(includeExpired)`
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: contract

## WP-07 One counting rule
- Phase: 5 US4 One number, one unit
- Tasks: T013, T014
- Files: app/src/needsYou.ts, app/src/needsYou.test.ts, app/src/App.tsx, app/src/alerts.ts, app/src/trayModel.ts, app/src/trayPanel.ts, app/src/vocab.ts, app/src/components/InboxView.tsx, app/src/components/StatusBar.tsx, plus the tests of App, alerts, trayModel, trayPanel and vocab (guess: app/src/alerts.test.ts, app/src/trayModel.test.ts, app/src/trayPanel.test.ts, app/src/vocab.test.ts, app/src/App.test.tsx)
- Depends on: WP-02, WP-06
- Parallel group: 5A
- Acceptance: FR-016, FR-017 — `needsYou()`/`waitingTasks()` replace the counter sites; the Inbox pill, sidebar badge, Dock/menu badge, popover and status bar use "por resolver"/"elementos"; `alerts.ts:80` keeps `BLOCKING` with a comment
- Checks: app (npx tsc --noEmit && npx vitest run), app:tauri (cargo test --manifest-path app/src-tauri/Cargo.toml) only if trayModel/trayPanel have a Rust side
- Reviewers: architecture

## WP-08 Armed send with cancel window
- Phase: 6 US2 Keyboard triage without accidents
- Tasks: T015, T016, T017
- Files: app/src/useDelayedAction.ts, app/src/useDelayedAction.test.ts, app/src/components/AskCard.tsx, app/src/components/AskCard.test.tsx, app/src/components/InboxView.tsx, app/src/components/InboxView.css, app/src/components/InboxView.test.tsx, app/src/i18n/en/InboxView.ts
- Depends on: WP-07
- Parallel group: 6A
- Acceptance: FR-006, FR-007, FR-008, SC-002 — A/D/1–3 only arm; ⌘↵ or the button starts a 5 s countdown; Cancel sends nothing; pending send survives selection changes; no Undo after a sent answer; the always-rule is shown and disabled without a rule
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: security

## WP-09 Inbox keyboard model, focus-next and row anatomy
- Phase: 6 US2 Keyboard triage without accidents
- Tasks: T018, T018b, T018c
- Files: app/src/components/InboxView.tsx, app/src/components/InboxView.css, app/src/components/InboxView.test.tsx
- Depends on: WP-08
- Parallel group: 6B
- Acceptance: FR-005, FR-009, FR-010, SC-006 — J/K, arrows, Enter, Escape and visible focus work; selection kept across refreshes; focus moves to the next item after a resolve with a "Resuelto" line; headers only with rows; rows show title, relative time and a ≥ 32 px ✕ that does not overlap the title
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: —

## WP-10 Board fully visible
- Phase: 7 US5 Board fully visible
- Tasks: T019, T020
- Files: app/src/components/BoardView.tsx, app/src/components/BoardView.css, app/src/components/BoardView.test.tsx, app/src/needsYou.ts (import only)
- Depends on: WP-07
- Parallel group: 7A
- Acceptance: FR-017, FR-018, FR-019, FR-020, SC-004 — 164 px columns with left/right edge indicators, "N esperan" header control, a single attention banner, un-nested card controls, 2-line titles
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: —

## WP-11 Sidebar: attention first
- Phase: 8 US6 Sidebar and status bar
- Tasks: T021
- Files: app/src/components/Sidebar.tsx, app/src/components/Sidebar.css, app/src/components/Sidebar.test.tsx
- Depends on: WP-07
- Parallel group: 8A
- Acceptance: FR-021 — tasks needing attention first, then running, then the rest; "Ver las N tareas…" for hidden ones; nothing else in Sidebar changes
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: —

## WP-12 Status bar at 860 px
- Phase: 8 US6 Sidebar and status bar
- Tasks: T022
- Files: app/src/components/StatusBar.tsx, app/src/components/StatusBar.css, app/src/components/StatusBar.test.tsx (guess)
- Depends on: WP-07
- Parallel group: 8A
- Acceptance: FR-022, SC-007 — at ≤ 860 px meters and counters fold first, Logs and Settings stay visible and operable
- Checks: app (npx tsc --noEmit && npx vitest run)
- Reviewers: —

## WP-13 Verification tests: SC-005, SC-003 and e2e
- Phase: 9 Polish
- Tasks: T026, T023
- Files: crates/delilah-daemon/src/inbox.rs, app/src/needsYou.test.ts, app/e2e/inbox-board.spec.ts (guess)
- Depends on: WP-09, WP-10, WP-11, WP-12
- Parallel group: 9A
- Acceptance: SC-003, SC-005, SC-004 — simulated-clock test (expired notice gone after a refresh, blocking item at +30 days still shown); counter matrix over pill, badges, popover and status bar; Playwright screens at 1280 and 860 px without touching the known permission-card failure
- Checks: cargo test -p delilah-daemon, app (npx tsc --noEmit && npx vitest run), app:e2e (npx playwright test)
- Reviewers: —

## WP-14 Docs and design crops
- Phase: 9 Polish
- Tasks: T001, T024, T025
- Files: specs/024-rebump-inbox-board/spec.md, docs/redesign/objetivo/024-*.png, docs/status.md, docs/usage.md, docs/decisions.md
- Depends on: WP-09, WP-10, WP-11, WP-12
- Parallel group: 9A
- Acceptance: FR-023, SC-008 — crops saved from a `scripts/preview.sh` run against quickstart.md and listed in the spec screenshots table; status, usage and decisions updated (counting rule, derived expiry, armed send, no conflict detector)
- Checks: ui-verifier on scripts/preview.sh (no code checks)
- Reviewers: —

## WP-15 Final full run
- Phase: 9 Polish
- Tasks: T027
- Files: — (no edits; runs the checks)
- Depends on: WP-13, WP-14
- Parallel group: 9B
- Acceptance: all FRs and SCs — whole workspace and web UI are green
- Checks: cargo test --workspace, app (npx tsc --noEmit && npx vitest run)
- Reviewers: —
