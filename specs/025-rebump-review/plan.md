# Implementation Plan: Rebump review (Spec E)

**Branch**: `025-rebump-review` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

## Summary

Three additive slices, daemon + web UI, no change to existing fields:

1. **Line comments** (US1): drafts live in the browser (`localStorage`, per task, mirrored across windows by the `storage` event); "Enviar al agente" posts them to one new daemon route that builds a single prompt and types it into the task's primary session with the existing `forward::send`. `DiffRows` gains optional row hooks; `ChangesView` owns the drafts UI.
2. **Checks** (US2): the PR tab keeps its checks list and gains a summary, an omitted-count line and a per-check "Reintentar", backed by one new route that re-runs a GitHub Actions job (`gh run rerun --job`). The snapshot view says per check whether it can be re-run.
3. **Merge when green** (US3): a nullable `merge_when_green` column on `pull_requests` (migration `0028`), arm/disarm routes, and an evaluation step inside the PR loop that merges through the **same function** as the manual route. Only a person arms.

## Technical Context

**Language/Version**: Rust (daemon, axum, sqlx/SQLite) and TypeScript 5 + React (`app/`).
**Storage**: new column `pull_requests.merge_when_green` (JSON text, nullable); drafts in `localStorage` key `delilah.review-drafts.<task>`; no new table.
**Testing**: `cargo test -p delilah-daemon` (FakeGh), `cd app && npx tsc --noEmit && npx vitest related --run <files>`, Playwright screens (`DELILAH_SCREENS`) and `app/e2e/pr.spec.ts`.
**Constraints**: migrations never edited (next `0028_*`); `api.rs` route table test lists every route; every new `gh` call needs a `FakeGh` entry; spanish literal is the i18n key with an English pair; no raw colours outside token blocks; keep current look; fields separate from spec D's `expires_at`.
**Scale/Scope**: ~10 Rust files, ~8 TS/CSS files, 1 migration, docs.

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template: no gates. Project rules applied: contracts `api.rs` ↔ `api.ts` additive; no version bump; docs updated (`status.md`, `usage.md`, `architecture.md`, `decisions.md`); changes tried in `scripts/preview.sh`, never the installed daemon on 7420. No violation.

## Design decisions

### D1 · Line comments
- Types (TS only, daemon sees them in the request): `ReviewComment { file: string; line: number; side: "add" | "del" | "ctx"; text: string; stale?: boolean }`.
- `DiffRows` props gain optional `onComment?(row, index)`, `commentsAt?(index) => ReactNode`; with none given it renders exactly as today (ToolCard unchanged, regression test pins the markup). The "+" is a real `<button aria-label="Comentar línea N">` shown on hover and `:focus-within`.
- `ChangesView` renders the draft card under the row, the comment box (textarea, ⌘↵ confirms, Esc cancels) and the send bar, in a new `ReviewBar.tsx`/`ReviewComment.tsx` to keep `ChangesView` small. Draft store: `useReviewDrafts(task)` in `app/src/reviewDrafts.ts` (get/add/remove/clear, `storage` listener); stale marking when the file/line no longer appears in the current diff rows.
- Send: `POST /api/v1/tasks/{key}/review-comments` body `{ comments: [{file,line,side,text}] }`. Daemon validates (1–50 comments, text ≤ 2000 bytes, file ≤ 300, no control chars except `\n`), builds a prompt in the task's language marking the text as the person's review comments, `fit()`s it to the 16 KiB prompt cap (413 `too-large` when it does not fit, so the UI asks for two batches) and calls `forward::send`. Errors reuse `send`'s 409s (no session, paused), UI keeps the drafts and shows the message. Success clears drafts. Route lives in a new `pr_api/review.rs` (it is a PR/review concern and calls `forward::send`). Reuse the existing `forward::fit` cap helper; the 50-comment/2000-byte limits are the minimum guard against an oversized request.
- Not posted to GitHub (FR-005).

### D2 · Checks and retry
- `pr_types::Check` stays as stored. The view DTO (`pr_api/dto.rs` `CheckView`) adds `rerunnable: bool` and `detail: Option<String>` (duration text derived from `started_at/finished_at`, nothing new fetched) and `SnapshotView` adds `checks_total: usize` and `checks_shown: usize` (GraphQL reads first 100; when the rollup count exceeds it, `graphql.rs` records the total). Existing field names unchanged.
- `rerunnable` = the check URL parses as `https://<host>/<owner>/<repo>/actions/runs/<run>/job/<job>` and the outcome is `failure`. `GhClient::job_rerun(host, owner_repo, job_id)` runs `gh run rerun --job <id> -R <host/owner/repo>`; ids are digits only (parsed as `u64`), so nothing from the PR reaches an argument unvalidated.
- `POST /api/v1/tasks/{key}/prs/{id}/checks/rerun` body `{ name }`: finds the check by name in the stored snapshot, refuses 409 `not-rerunnable`, `account-unknown/changed` like merge, calls gh, then `check_task(force)` and emits `Topic::Prs`.
- UI (new `ChecksBlock.tsx`): summary pill ("Checks en verde" / "N checks fallan" / "N en curso") above the existing list, "Reintentar" on rerunnable rows, omitted line; the auto-fix switch stays where it is today. `rerunnable` is computed once when the view is built. `detail` is only the duration the list already shows.

### D3 · Merge when green
- Migration `0028_pr_merge_when_green.sql`: `ALTER TABLE pull_requests ADD COLUMN merge_when_green TEXT;` (nullable, additive; old binaries ignore it). Struct `MergeWhenGreen { method, armed_at, state: waiting|merging, dropped: Option<{reason, at}> }` serialised as JSON; a dropped arm stays stored as `dropped` until the next arm so the tab can say why, then is overwritten.
- Routes: `PUT /api/v1/tasks/{key}/prs/{id}/merge-when-green` body `{ method }` (arms; refuses like merge on `not-open`, `draft`, `account-*`, `method-not-allowed`; if checks are already green it merges now and returns the merged PR, scenario 6) and `DELETE` same path (disarms). Both emit `Topic::Prs`.
- Shared merge: the body of `pr_api::merge::merge` after request parsing moves into `pub(crate) async fn merge_now(app, key, row, requested_method, confirm_live_subtasks) -> Result<Merged, ApiError>` (default-method logic stays inside it); it does the guards and `gh pr merge` and does NOT refresh. The HTTP handler calls it then `refresh` as today; the watcher does not refresh (see D3b). Refusals keep merge.rs's split (`conflict_reason` vs `Refusal::LiveSubtasks`). Parent tasks with live subtasks never auto-fire (the arm is refused while `confirm_live_subtasks` would be needed; a parent PR is spec I).
- Watcher: after each snapshot save in `pr_loop::run_check`, `armed::evaluate(app, key)` for the task's armed PRs: drop with reason `closed`, `merged`, `draft`, `changes-requested`; if rollup is success and the snapshot is open, non-draft → set `merging` (compare-and-set on the column so two ticks cannot both merge) → `merge_now`; on failure drop with `merge-failed` and raise the existing PR problem notice; if checks fail or run, stay `waiting` (the existing CI-failed inbox item is unchanged). Runs only while the daemon runs (decision: no `gh pr merge --auto`, FR-019).
- Rule changes: autopilot/loop/autofix code is untouched and gets a test that none of them writes the column (SC-005); `docs/usage.md:296` and decisions 29/31 are amended, new decision records the single exception.
- UI: actions row shows "Fusionar" (disabled + reason), "Fusionar cuando esté en verde" (ConfirmDialog, states PR, method and "solo se fusiona mientras Delilah esté abierto") and, when armed, a banner "Se fusionará cuando todo esté en verde · squash" with "Cancelar"; a dropped arm shows its reason.

### D4 · Contract
All additions: DTO fields `merge_when_green` on `PrView`, `rerunnable`/`detail` on checks, `checks_total/shown` on the snapshot, three new routes plus review-comments. `api.ts` mirrors them as optional-tolerant types. No shared field with spec D (`expires_at` is on inbox notices). Route table test in `api.rs` gets the five new (method, path) pairs.

### D5 · Visuals and docs
Keep current look (tokens only, no raw colours). Screens: `docs/redesign/objetivo/E-*.png` crops of the mock (the plan files are read from the main checkout and not copied), results via `screens.spec.ts`. Docs: `usage.md` (PR tab, Changes tab, "never merges" line), `status.md`, `architecture.md`, `decisions.md` (next free number at the end).

### D3b · Watcher placement and races (from the plan review)
- `armed::evaluate` runs where `autofix::evaluate` runs in `pr_loop`, after `drop(guard)`, so `check_task` can be claimed again: after an auto-merge it calls `check_task(force)` so the merged state, archive-on-merge and `Topic::Tasks` happen in the same tick (test: an auto-merge archives the task within one tick).
- Order inside evaluate: cheap local checks first (snapshot open, not draft, no changes requested, rollup == `Success`), only then `user_fresh` via `merge_now`. A PR whose rollup is `None` (no checks) is never merged by an arm; arming it is refused with `no-checks` ("no hay checks que esperar", use Fusionar). Account changed → drop `account-changed`; method no longer allowed → drop `method-not-allowed`; live subtasks appearing → drop `merge-failed` with the message.
- CAS: `UPDATE pull_requests SET merge_when_green = <merging json> WHERE id=? AND json_extract(merge_when_green,'$.state')='waiting'`, trusted only through `rows_affected == 1`. A `merging` older than 120 s is treated as `waiting` on the next evaluation (daemon died between CAS and `gh`), and `gh` reporting an already merged PR drops with `merged`. The manual merge route also clears a stored arm after success.
- `store_prs::save_check` never writes `merge_when_green`; the arm/disarm/CAS writes are column-scoped UPDATEs (test: a snapshot save keeps the arm). `unlink` deleting the row removes the arm (named in a test).
- Drop reasons: `closed`, `merged`, `draft`, `changes-requested`, `account-changed`, `method-not-allowed`, `merge-failed`, `cancelled`.

## Project Structure

```text
crates/delilah-daemon/
  migrations/0028_pr_merge_when_green.sql
  src/pr_api/{merge.rs (merge_now), dto.rs, mod.rs, armed.rs (new), checks.rs (new)}
  src/pr_api/review.rs (new), src/gh/{mod.rs,fake.rs,graphql.rs}, src/pr_loop/mod.rs, src/store_prs.rs, src/api.rs
app/src/{api.ts, reviewDrafts.ts (new), components/{PrView.tsx,PrView.css,ChangesView.tsx,DiffRows.tsx,ReviewBar.tsx (new),ChecksBlock.tsx (new),MergeWhenGreen.tsx (new)}, i18n/en/}
app/e2e/{pr.spec.ts,screens.spec.ts}
docs/{usage,status,architecture,decisions}.md, docs/redesign/objetivo/E-*.png
```

## Risks

1. Arming changes "never merges": confirmation text, per-PR scope, tests and decision cover it.
2. Double merge from two ticks or the manual button: compare-and-set on `merge_when_green` plus `gh` idempotence (merged PR → drop `merged`).
3. `gh run rerun` permissions: failure surfaces the gh error, row unchanged.
4. Draft comments only in `localStorage`: cleared browser data loses them (documented; tauri app keeps its own storage).
5. Parallel spec D touches `api.rs`/`api.ts`: additions are in separate blocks/new files to merge cleanly.
