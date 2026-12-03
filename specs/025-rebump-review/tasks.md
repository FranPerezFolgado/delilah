# Tasks: Rebump review (Spec E)

**Input**: `specs/025-rebump-review/` (spec.md, plan.md, data-model.md, contracts/pr-review.md, research.md, quickstart.md)
**Tests**: included, written first (RED) per project rule. Daemon: `cargo test -p delilah-daemon`. UI: `cd app && npx tsc --noEmit && npx vitest related --run <files>`. Never touch the installed daemon on 7420; try in `scripts/preview.sh`.
**Format**: `- [ ] T### [P?] [US#] description with path`. `[P]` = different files, no dependency on an unfinished task.
Daemon crate path shorthand: `D=crates/delilah-daemon`; UI shorthand: `A=app/src`.

## Phase 1: Setup

- [ ] T001 Add migration `D/migrations/0028_pr_merge_when_green.sql` (`ALTER TABLE pull_requests ADD COLUMN merge_when_green TEXT;`), and a store test in `D/src/store_prs.rs` that the column exists and is NULL for existing rows.
- [ ] T002 [P] Add contract types to `A/api.ts`: `MergeWhenGreen {method, armed_at, state: "waiting"|"merging", dropped: {reason, at}|null}`, optional `PrView.merge_when_green`, check fields `rerunnable?`/`detail?`, snapshot `checks_total?`/`checks_shown?`, `ReviewComment`, and client functions `sendReviewComments`, `rerunCheck`, `armMergeWhenGreen`, `disarmMergeWhenGreen` (routes in `contracts/pr-review.md`).

## Phase 2: Foundational (blocks all stories)

- [ ] T003 Extract `pub(crate) async fn merge_now(app, key, row, requested_method, confirm_live_subtasks) -> Result<Merged, ApiError>` from `D/src/pr_api/merge.rs` (guards + `gh pr merge`, no refresh); the HTTP handler calls it then `refresh`. Existing merge tests in `D/src/pr_api/` must pass unchanged (SC-007).
- [ ] T004 [P] Extend DTOs in `D/src/pr_api/dto.rs`: `PrView.merge_when_green: Option<MergeWhenGreenView>`, `CheckView.rerunnable: bool` and `detail: Option<String>`, `SnapshotView.checks_total`/`checks_shown`; all additive (serde defaults), with a serialization test that old field names are unchanged.
- [ ] T005 [P] Add `D/src/store_prs.rs` column-scoped helpers: `set_merge_when_green(id, Option<json>)`, `cas_merge_when_green_waiting_to_merging(id) -> bool` (via `rows_affected`), `get_merge_when_green(id)`; test that `save_check` never writes the column and that unlinking a PR removes the arm.
- [ ] T006 [P] Add `GhClient::job_rerun(host, owner_repo, job_id: u64)` in `D/src/gh/mod.rs` (`gh run rerun --job <id> -R <host/owner/repo>`) with a `FakeGh` entry in `D/src/gh/fake.rs`; and record the total check count in `D/src/gh/graphql.rs` (`checks_total`), test with a fixture where total > 100.

**Checkpoint**: contract skeleton compiles on both sides; stories can start.

## Phase 3: User Story 1 — Line comments (P1) 🎯 MVP

**Goal**: comment on diff lines, review drafts, send them as one message to the agent.
**Independent test**: five comments on five lines → one message reaches the primary session; drafts survive reload and tab switch.

- [ ] T007 [P] [US1] Failing tests for `POST /api/v1/tasks/{key}/review-comments` in `D/src/pr_api/review.rs`: validation (1–50, text ≤ 2000 bytes, file ≤ 300, control chars), one prompt containing every file/line/side/text, 413 `too-large` against the 16 KiB cap, 409 no-session/paused, 204 success.
- [ ] T008 [US1] Implement `D/src/pr_api/review.rs` (build prompt in the task's language, `forward::fit`, `forward::send`), register in `D/src/pr_api/mod.rs`, and add the route plus the new pair to the route table test in `D/src/api.rs`.
- [ ] T009 [P] [US1] Failing vitest for `A/reviewDrafts.ts` (`useReviewDrafts(task)`: add/remove/clear, per-task key `delilah.review-drafts.<task>`, `storage` event mirroring across windows, stale marking when file/line is absent) then implement it.
- [ ] T010 [P] [US1] Failing vitest in `A/components/DiffRows.test.tsx` that markup is byte-identical without the new props (ToolCard regression), then add optional `onComment` / `commentsAt` hooks and the keyboard-reachable `<button aria-label="Comentar línea N">` in `A/components/DiffRows.tsx`.
- [ ] T011 [US1] Create `A/components/ReviewBar.tsx` (comment box with ⌘↵/Esc, draft card with remove, bar "N comentarios sin enviar" / "Sin comentarios", "Enviar al agente" with error display keeping drafts) and wire it in `A/components/ChangesView.tsx`; styles with tokens only in `A/components/PrView.css` or a sibling css.
- [ ] T012 [P] [US1] Add Spanish-key/English-pair strings in `A/i18n/en/` for every new string of US1 (spec 019 glossary).
- [ ] T013 [US1] Playwright scenario in `app/e2e/pr.spec.ts`: five comments, reload keeps them, send posts one request, drafts cleared; failure keeps drafts.

## Phase 4: User Story 2 — Checks and retry (P2)

**Goal**: readable checks block, omitted-count line, per-check "Reintentar".
**Independent test**: a failed Actions check shows "Reintentar"; clicking re-runs only it and the row updates on next refresh.

- [ ] T014 [P] [US2] Failing tests in `D/src/pr_api/checks.rs`: `rerunnable` only for failure + parseable `/actions/runs/<run>/job/<job>` URL with numeric ids; route `POST …/prs/{id}/checks/rerun` refuses `not-rerunnable`, `account-unknown`, `account-changed`; success calls `FakeGh::job_rerun` once then forces a refresh and emits `Topic::Prs`.
- [ ] T015 [US2] Implement `D/src/pr_api/checks.rs` (+ `rerunnable`/`detail`/`checks_shown` in the view builder in `dto.rs`), register the route in `D/src/pr_api/mod.rs` and `D/src/api.rs` route table test.
- [ ] T016 [P] [US2] Failing vitest then create `A/components/ChecksBlock.tsx`: summary ("Checks en verde" / "N checks fallan" / "N en curso"), status marks not by colour alone, "Reintentar", omitted line, auto-fix switch unchanged; use it in `A/components/PrView.tsx`; tokens only in `PrView.css`.
- [ ] T017 [P] [US2] English strings for US2 in `A/i18n/en/`.
- [ ] T018 [US2] Playwright scenario in `app/e2e/pr.spec.ts`: failed check → "Reintentar" → state refreshes; non-rerunnable failure has no button.

## Phase 5: User Story 3 — Merge when green (P2)

**Goal**: a person arms a PR; Delilah merges it when green while running; nothing else ever arms.
**Independent test**: arm a PR with running checks, flip FakeGh to success, one tick later it is merged and the task archived.

- [ ] T019 [P] [US3] Failing tests in `D/src/pr_api/armed.rs` for the routes: `PUT …/merge-when-green` refuses `not-open`, `draft`, `no-checks`, `method-not-allowed`, `account-*`, live subtasks; merges at once if already green; `DELETE` disarms; both emit `Topic::Prs`.
- [ ] T020 [P] [US3] Failing tests for `armed::evaluate`: drops (`closed`, `merged`, `draft`, `changes-requested`, `account-changed`, `method-not-allowed`, `merge-failed`) with reason stored; waits on failing/running; CAS so two evaluations merge once; `merging` older than 120 s is retried; auto-merge archives the task within the same tick; a snapshot save keeps the arm.
- [ ] T021 [US3] Implement `D/src/pr_api/armed.rs` (routes + `evaluate` + CAS + drop reasons) using `merge_now`, register in `D/src/pr_api/mod.rs` and `D/src/api.rs` route table (PUT and DELETE).
- [ ] T022 [US3] Call `armed::evaluate(app, key)` in `D/src/pr_loop/mod.rs` after `drop(guard)` beside `autofix::evaluate`, with `check_task(force)` after an auto-merge; manual merge success clears a stored arm in `D/src/pr_api/merge.rs`.
- [ ] T023 [P] [US3] Test in `D/src/pr_loop/` (and autopilot/autofix modules as found) that autopilot, the PR loop and CI auto-fix never write `merge_when_green` (SC-005).
- [ ] T024 [P] [US3] Failing vitest then create `A/components/MergeWhenGreen.tsx` (button "Fusionar cuando esté en verde", ConfirmDialog naming PR, method and that it merges only while Delilah is open, armed banner with "Cancelar", dropped reason) and use it in `A/components/PrView.tsx`; "Fusionar" stays disabled with a visible reason while checks fail or run (FR-009); live update via the existing Prs SSE.
- [ ] T025 [P] [US3] English strings for US3 in `A/i18n/en/`.
- [ ] T026 [US3] Playwright scenario in `app/e2e/pr.spec.ts`: arm, banner, cancel, dropped reason shown.

## Phase 6: Polish and cross-cutting

- [ ] T027 Update `docs/usage.md` (PR tab, Changes tab, fix the "never merges" line at ~296), `docs/status.md`, `docs/architecture.md`; add the next free decision number in `docs/decisions.md` (amend decisions 29/31, record agent-only comments, watcher-only merge, `merge_now`); no version bump.
- [ ] T028 Capture target crops of the mock to `docs/redesign/objetivo/E-*.png` (mock read from the main checkout `docs/redesign/rebump-2026-12.html`, not copied) and result screenshots light/dark via `screens.spec.ts` (`DELILAH_SCREENS`) in `app/e2e/screens.spec.ts`; compare with `docs/redesign/despues/Tarea-pr-*` through `ui-verifier` (contrast, keyboard, 860 px, SC-006).
- [ ] T029 Run full checks: `cargo test --workspace`, `cd app && npx tsc --noEmit && npx vitest run`, `cargo test --manifest-path app/src-tauri/Cargo.toml`; confirm existing behaviour tests unchanged (SC-007).

## Dependencies and parallelism

- Phase 1 → Phase 2 → stories. T003 gates T021/T022; T004–T006 are mutually parallel.
- Stories touch separate files (`review.rs`, `checks.rs`, `armed.rs`; `ReviewBar`, `ChecksBlock`, `MergeWhenGreen`) except the shared edits in `pr_api/mod.rs`, `api.rs` route table, `PrView.tsx`, `PrView.css`, `api.ts` i18n; serialise those edits (US1 → US2 → US3) or give them to one package.
- Order of value: US1 (MVP) → US2 → US3 → Polish.
