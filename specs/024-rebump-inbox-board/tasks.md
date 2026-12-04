# Tasks: Rebump 2026-12 · Inbox and board (024)

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/inbox-expires-at.md](contracts/inbox-expires-at.md)
**Tests**: test-first for every behaviour (project rule). Checks: `cargo test -p delilah-daemon`; `cd app && npx tsc --noEmit && npx vitest run`.
**Paths** are relative to the repo root. `[P]` = different files, no dependency on an unfinished task.

## Phase 1: Setup

- [ ] T001 Create target crops folder note: add `docs/redesign/objetivo/024-*.png` placeholders list to `specs/024-rebump-inbox-board/spec.md` screenshots table (crops are produced in T060; `docs/redesign/` sources are untracked in the main checkout, never copied)

## Phase 2: Foundational (blocks all stories)

- [X] T002 Audit (FR-001/002): list every board "Te espera"/"Error" status (`app/src/vocab.ts`, `app/src/phases.ts`) against `collect()` in `crates/delilah-daemon/src/inbox.rs`; write the gaps (task failed, branch error, branch behind base) in `specs/024-rebump-inbox-board/audit.md`
- [X] T003 Write failing test pinning the kind policy: new `crates/delilah-daemon/src/inbox_policy.rs` tests + fixture `crates/delilah-daemon/tests/fixtures/needs_you_kinds.json` (8 blocking + failed, branch, base-stale, suggest-review, handoff); `blocking_kinds.json` stays
- [X] T004 Implement `crates/delilah-daemon/src/inbox_policy.rs` (per-kind `needs_you`, `blocking`, `life`); make `is_blocking()` and `notice_kind()` in `crates/delilah-daemon/src/inbox.rs` read it; register the module in `crates/delilah-daemon/src/lib.rs`/`main.rs`
- [X] T005 [P] Add `expires_at?: string`, `NEEDS_YOU` list and the fixture check to `app/src/api.ts` and `app/src/vocab.test.ts` (test first)

## Phase 3: US1 — The Inbox is the whole queue (P1)

**Test**: for each gap from T002 a daemon test shows an item; a client test compares board status with Inbox.
- [X] T006 [US1] Failing daemon tests for the missing items (task failed, branch error, base behind) in `crates/delilah-daemon/src/inbox.rs` tests module
- [X] T007 [US1] Build those items in `collect()` from existing signals (no conflict detector; record it as out of reach) in `crates/delilah-daemon/src/inbox.rs`
- [X] T008 [P] [US1] Client test "every Te espera/Error board status has an Inbox item with the same primary action" in `app/src/components/InboxView.test.tsx`
- [X] T009 [US1] "Listo para revisar" rendering (green checks, agent summary, Changes/PR links) from `suggest-review`/`review` items in `app/src/components/InboxView.tsx` + `InboxView.css`; empty state kept; i18n in `app/src/i18n/en/InboxView.ts`

## Phase 4: US3 — Notices that expire (P2) — daemon side first, it feeds US4

- [X] T010 [US3] Failing tests: `expires_at` per kind (24 h / 2 d / 7 d), none for `needs_you`, expired dropped from `/inbox`, `?include_expired=1` returns the last 7 days, in `crates/delilah-daemon/src/inbox.rs` tests
- [X] T011 [US3] Implement `expires_at`, filter in `collect()`, `include_expired` query in `crates/delilah-daemon/src/inbox.rs` and `crates/delilah-daemon/src/api.rs` handler wiring
- [X] T012 [US3] UI (FR-014: "Limpiar avisos" moves into the notices group header): remaining-time hint, ✕ per notice, "Limpiar avisos" only for notices, Deshacer, collapsed "Caducados" group (tests first) in `app/src/components/InboxView.tsx`, `app/src/api.ts` (`inbox(includeExpired)`), `app/src/i18n/en/InboxView.ts`

## Phase 5: US4 — One number, one unit (P2)

- [X] T013 [P] [US4] Failing tests for `needsYou()`/`waitingTasks()`/units in `app/src/needsYou.test.ts`; implement `app/src/needsYou.ts`
- [X] T014 [US4] Replace the counters in `app/src/App.tsx` (:420), `app/src/alerts.ts` (:70; :80 keeps `BLOCKING` with a comment), `app/src/trayModel.ts`, `app/src/trayPanel.ts`, `app/src/vocab.ts`; update their tests; show "por resolver" in the Inbox pill (`InboxView.tsx` head) and status bar (`app/src/components/StatusBar.tsx` count text)

## Phase 6: US2 — Keyboard triage without accidents (P1)

- [X] T015 [US2] Extract `app/src/useDelayedAction.ts` (5 s window, countdown, cancel) with tests in `app/src/useDelayedAction.test.ts`
- [X] T016 [US2] Failing tests in `app/src/components/AskCard.test.tsx` and `InboxView.test.tsx`: A/D/1–3 only arm; ⌘↵ or button starts the window; Cancel sends nothing; selection change keeps the pending send; no Undo after sent; always-rule shown, disabled without a rule
- [X] T017 [US2] Implement armed/pending state in `app/src/components/InboxView.tsx`, rendering in `app/src/components/AskCard.tsx` (permission, question, plan, review comments), `InboxView.css`, i18n
- [X] T018 [US2] Focus-next after a resolve, "Resuelto" collapsed line, group headers only with rows (FR-009; test first) in `app/src/components/InboxView.tsx`
- [X] T018b [US2] Keyboard model FR-005 (J/K + arrows, Enter to the primary control, Escape back to the list, visible focus, selection kept across refreshes; tests first) in `app/src/components/InboxView.tsx`, `InboxView.test.tsx`
- [X] T018c [US2] Row anatomy FR-010: task title on the second line, relative time, ✕ ≥ 32 px (44 on touch) not overlapping the title (tests first) in `app/src/components/InboxView.tsx`, `InboxView.css`

## Phase 7: US5 — Board fully visible (P1)

- [ ] T019 [US5] Failing tests in `app/src/components/BoardView.test.tsx`: left/right edge indicators, "N esperan" header control, one attention banner, card has no nested interactive controls, 2-line titles
- [ ] T020 [US5] Implement in `app/src/components/BoardView.tsx` and `BoardView.css` (min column 164 px, un-nested card, banner)

## Phase 8: US6 — Sidebar and status bar (P3)

- [ ] T021 [P] [US6] Tests then implementation: attention first and "Ver las N tareas…" in `app/src/components/Sidebar.tsx`, `Sidebar.css`, `Sidebar.test.tsx` (nothing else in Sidebar)
- [ ] T022 [P] [US6] Tests then implementation: status bar at ≤ 860 px keeps Logs and Settings in `app/src/components/StatusBar.tsx`, `StatusBar.css`, its test

## Phase 9: Polish

- [ ] T023 Playwright screens for Inbox and Board at 1280 and 860 px in `app/e2e/` (do not touch the known permission-card failure)
- [ ] T024 `ui-verifier` run on `scripts/preview.sh` against quickstart.md; save crops to `docs/redesign/objetivo/024-*.png`
- [ ] T025 Update `docs/status.md`, `docs/usage.md`, `docs/decisions.md` (next free decision number: counting rule, expiry derived, armed send, no conflict detector)
- [ ] T026 Verify SC-005 with a simulated-clock test (expired notice gone after one refresh; blocking item at +30 days still shown) in `crates/delilah-daemon/src/inbox.rs` tests, and SC-003 with a matrix test over pill, badges, popover and status bar in `app/src/needsYou.test.ts`
- [ ] T027 Run `cargo test --workspace` and `cd app && npx tsc --noEmit && npx vitest run`

## Dependencies and parallelism

Phase 2 first. Then packages with disjoint files can run in parallel: **A** daemon (T006–T007, T010–T011) · **B** counting (T013–T014) · **C** Inbox UI (T008–T009, T012, T015–T018; `InboxView.tsx` single writer) · **D** Board (T019–T020) · **E** Sidebar+StatusBar (T021–T022; StatusBar also touched by T014: do T014 first). `api.ts` is touched by T005 and T012 only. T023–T027 last. MVP = Phase 2 + US1 + US5 + US2 (the P1 stories).
