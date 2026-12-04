# Work packages — Rebump review (Spec E)

Source: specs/025-rebump-review/tasks.md · 29 pending tasks · 14 packages

Shared-file policy: `pr_api/mod.rs`, the `api.rs` route table, `api.ts` and the DTOs are edited once, in WP-01/WP-02 (route stubs for review, checks and armed are registered there). Later daemon packages only fill in their own new file. UI packages that share `PrView.tsx`, `PrView.css`, `i18n/en/` and `app/e2e/pr.spec.ts` are chained through Depends on (US1 -> US2 -> US3). Paths: D = crates/delilah-daemon, A = app/src.

## WP-01 Setup: migration and client contract types
- Phase: 1 Setup
- Tasks: T001, T002
- Files: crates/delilah-daemon/migrations/0028_pr_merge_when_green.sql, crates/delilah-daemon/src/store_prs.rs, app/src/api.ts, app/src/api.test.ts (guess)
- Depends on: —
- Parallel group: 1A
- Acceptance: FR (merge-when-green storage), contracts/pr-review.md — the column exists and is NULL for existing rows; api.ts compiles with the new types and client functions
- Checks: cargo test -p delilah-daemon, cd app && npx tsc --noEmit
- Reviewers: migration, contract

## WP-02 Foundational: merge_now, DTOs, store helpers, gh rerun, route stubs
- Phase: 2 Foundational
- Tasks: T003, T004, T005, T006
- Files: crates/delilah-daemon/src/pr_api/merge.rs, crates/delilah-daemon/src/pr_api/dto.rs, crates/delilah-daemon/src/store_prs.rs, crates/delilah-daemon/src/gh/mod.rs, crates/delilah-daemon/src/gh/fake.rs, crates/delilah-daemon/src/gh/graphql.rs, crates/delilah-daemon/src/pr_api/mod.rs (added scope: register modules and routes), crates/delilah-daemon/src/api.rs (added scope: route table test), crates/delilah-daemon/src/pr_api/review.rs (added scope: stub, 501), crates/delilah-daemon/src/pr_api/checks.rs (added scope: stub, 501), crates/delilah-daemon/src/pr_api/armed.rs (added scope: stub, 501)
- Depends on: WP-01
- Parallel group: 2A
- Acceptance: SC-007, FR (additive DTOs) — existing merge tests pass unchanged; old DTO field names unchanged; save_check never writes merge_when_green; job_rerun and checks_total work; all four new routes (POST review-comments, POST checks/rerun, PUT and DELETE merge-when-green) are registered and appear in the route table test
- Checks: cargo test -p delilah-daemon
- Reviewers: contract, security, architecture

## WP-03 US1 daemon: review-comments endpoint
- Phase: 3 User Story 1 — Line comments
- Tasks: T007, T008
- Files: crates/delilah-daemon/src/pr_api/review.rs
- Depends on: WP-02
- Parallel group: 3A
- Acceptance: US1 FR (send comments), 413/409/204 contract — one prompt with every file/line/side/text reaches the primary session; limits and validation enforced (route registration already done in WP-02)
- Checks: cargo test -p delilah-daemon
- Reviewers: contract, security

## WP-04 US1 UI: drafts, diff comment hooks, ReviewBar
- Phase: 3 User Story 1 — Line comments
- Tasks: T009, T010, T011, T012
- Files: app/src/reviewDrafts.ts, app/src/reviewDrafts.test.ts, app/src/components/DiffRows.tsx, app/src/components/DiffRows.test.tsx, app/src/components/ReviewBar.tsx, app/src/components/ReviewBar.test.tsx (guess), app/src/components/ReviewBar.css (guess; sibling css to avoid PrView.css), app/src/components/ChangesView.tsx, app/src/i18n/en/ (new US1 strings file or the existing en file; guess)
- Depends on: WP-01
- Parallel group: 3A
- Acceptance: US1 — drafts persist per task and sync across windows; DiffRows markup is byte-identical without the new props; the bar sends one request and keeps drafts on error
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: test, architecture, ui-verifier

## WP-05 US1 e2e: comments scenario
- Phase: 3 User Story 1 — Line comments
- Tasks: T013
- Files: app/e2e/pr.spec.ts
- Depends on: WP-03, WP-04
- Parallel group: 3B
- Acceptance: US1 independent test — five comments, reload keeps them, send posts one request and clears drafts; failure keeps drafts
- Checks: app (npx playwright test e2e/pr.spec.ts, via scripts/preview.sh)
- Reviewers: test, ui-verifier

## WP-06 US2 daemon: checks rerun and view fields
- Phase: 4 User Story 2 — Checks and retry
- Tasks: T014, T015
- Files: crates/delilah-daemon/src/pr_api/checks.rs, crates/delilah-daemon/src/pr_api/dto.rs
- Depends on: WP-02
- Parallel group: 4A
- Acceptance: US2 FR (retry one check) — rerunnable only for failures with a parseable job URL; refuses not-rerunnable, account-unknown, account-changed; success calls job_rerun once, refreshes and emits Topic::Prs; rerunnable/detail/checks_shown filled in the view
- Checks: cargo test -p delilah-daemon
- Reviewers: contract, security

## WP-07 US2 UI: ChecksBlock
- Phase: 4 User Story 2 — Checks and retry
- Tasks: T016, T017
- Files: app/src/components/ChecksBlock.tsx, app/src/components/ChecksBlock.test.tsx, app/src/components/PrView.tsx, app/src/components/PrView.css, app/src/i18n/en/ (US2 strings; guess)
- Depends on: WP-01, WP-04
- Parallel group: 4A
- Acceptance: US2 — summary line, status marks not by colour alone, "Reintentar" on rerunnable failures, omitted-count line, auto-fix switch unchanged
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: test, architecture, ui-verifier

## WP-08 US2 e2e: retry scenario
- Phase: 4 User Story 2 — Checks and retry
- Tasks: T018
- Files: app/e2e/pr.spec.ts
- Depends on: WP-05, WP-06, WP-07
- Parallel group: 4B
- Acceptance: US2 independent test — failed check shows "Reintentar", state refreshes; non-rerunnable failure has no button
- Checks: app (npx playwright test e2e/pr.spec.ts, via scripts/preview.sh)
- Reviewers: test, ui-verifier

## WP-09 US3 daemon: merge-when-green routes, evaluator and loop hook
- Phase: 5 User Story 3 — Merge when green
- Tasks: T019, T020, T021, T022, T023
- Files: crates/delilah-daemon/src/pr_api/armed.rs, crates/delilah-daemon/src/pr_api/merge.rs, crates/delilah-daemon/src/pr_loop/mod.rs, crates/delilah-daemon/src/pr_loop/ (SC-005 test file; guess), crates/delilah-daemon/src/autopilot/ and autofix modules (test only; guess)
- Depends on: WP-02
- Parallel group: 5A
- Acceptance: US3 FR, SC-005 — PUT refuses not-open, draft, no-checks, method-not-allowed, account-*, live subtasks; DELETE disarms; evaluate drops with a stored reason, CAS merges once, retries merging older than 120 s, archives the task in the same tick; manual merge clears a stored arm; nothing but the PUT route ever writes the arm
- Checks: cargo test -p delilah-daemon
- Reviewers: contract, security, architecture, test

## WP-10 US3 UI: MergeWhenGreen
- Phase: 5 User Story 3 — Merge when green
- Tasks: T024, T025
- Files: app/src/components/MergeWhenGreen.tsx, app/src/components/MergeWhenGreen.test.tsx, app/src/components/PrView.tsx, app/src/components/PrView.css (if needed), app/src/i18n/en/ (US3 strings; guess)
- Depends on: WP-01, WP-07
- Parallel group: 5A
- Acceptance: US3, FR-009 — arm button with confirm dialog, armed banner with "Cancelar", dropped reason; "Fusionar" disabled with a visible reason while checks fail or run; live update via Prs SSE
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: test, architecture, ui-verifier

## WP-11 US3 e2e: merge-when-green scenario
- Phase: 5 User Story 3 — Merge when green
- Tasks: T026
- Files: app/e2e/pr.spec.ts
- Depends on: WP-08, WP-09, WP-10
- Parallel group: 5B
- Acceptance: US3 — arm, banner, cancel, dropped reason shown
- Checks: app (npx playwright test e2e/pr.spec.ts, via scripts/preview.sh)
- Reviewers: test, ui-verifier

## WP-12 Polish: docs and decisions
- Phase: 6 Polish
- Tasks: T027
- Files: docs/usage.md, docs/status.md, docs/architecture.md, docs/decisions.md
- Depends on: WP-11
- Parallel group: 6A
- Acceptance: docs match the shipped behaviour, the "never merges" line is fixed, a new decision is added (amends 29/31), no version bump
- Checks: none (docs only; read-through)
- Reviewers: architecture

## WP-13 Polish: target crops and result screenshots
- Phase: 6 Polish
- Tasks: T028
- Files: docs/redesign/objetivo/E-*.png, docs/redesign/despues/ (Tarea-pr-* captures), app/e2e/screens.spec.ts
- Depends on: WP-11
- Parallel group: 6A
- Acceptance: SC-006 — light and dark screenshots compared to the mock by ui-verifier (contrast, keyboard, 860 px)
- Checks: app (DELILAH_SCREENS run of screens.spec.ts)
- Reviewers: ui-verifier

## WP-14 Polish: full check run
- Phase: 6 Polish
- Tasks: T029
- Files: —
- Depends on: WP-12, WP-13
- Parallel group: 6B
- Acceptance: SC-007 — all three suites green, existing behaviour tests unchanged
- Checks: cargo test --workspace, cd app && npx tsc --noEmit && npx vitest run, cargo test --manifest-path app/src-tauri/Cargo.toml
- Reviewers: test
