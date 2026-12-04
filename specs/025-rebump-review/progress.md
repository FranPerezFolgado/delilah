# Progress — 025-rebump-review

Branch: 025-rebump-review · Base: 35c630f · Started: 2026-12-03
Mode: format=html commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | A | done | 1 | ba82829 | migration 0028, client types |
| WP-02 | 2 | B | done | 1 | 02e2b59 | merge_now, DTOs, store helpers, gh rerun, route stubs |
| WP-04 | 3 | B | done | 1 | b929c9e | drafts, DiffRows hooks, ReviewBar |
| WP-03 | 3 | C | done | 1 | dbbc36b | review-comments endpoint |
| WP-06 | 4 | C | done | 1 | dbbc36b | checks rerun and view fields |
| WP-09 | 5 | C | done | 1 | 9a57061 | merge-when-green routes, evaluator, loop hook |
| WP-07/10 | 4-5 | D | done | 2 | e86e98e | ChecksBlock, MergeWhenGreen (resumed after usage limit) |
| WP-15F | 3-5 | fix | done | 1 | 234244f | contract and architecture fixes (side values add/del/ctx) |
| WP-16F | 5 | fix | done | 2 | 5f8358e | security: head pin, cancel race, account pin |
| WP-12 | 6 | F | done | 1 | 5f5045c | docs, decision 116 |
| WP-05/08/11 | 3-5 | E | done | 1 | 084a2ac | e2e scenarios |
| WP-17F | 6 | fix | done | 1 | d7b8bfa | fail-closed account check, waiting banner, test and spec wording |
| WP-18F | 6 | fix | done | 1 | e143c8c | UI verifier findings, result screenshots |
| WP-13 | 6 | F | partial | 1 | e143c8c | result screenshots committed; target crops (objetivo/E-*.png) not captured |
| WP-14 | 6 | G | done | 1 | | cargo test --workspace ok; tsc ok; vitest ok; Tauri test could not run (see below) |

Full checks: `cargo test --workspace` exit 0; `cd app && npx tsc --noEmit && npx vitest run` green; `app/src-tauri` test fails to start only because the worktree is nested in the main checkout's Cargo workspace (no diff under `app/src-tauri` against the parent branch, so unaffected).

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 2 | migration | MEDIUM | Migration 0028 number will clash with the 016/018 branches; renumber on merge with the parent | migrations/0028_pr_merge_when_green.sql |
| 5 | architecture | MEDIUM | Module cycle: pr_loop calls pr_api::armed::evaluate which calls pr_loop::check_task; the watcher lives in the HTTP layer | pr_loop/mod.rs, pr_api/armed.rs |
| 5 | architecture | MEDIUM | Guard sequence in `arm` and `merge_now` partly duplicated | pr_api/armed.rs, pr_api/merge.rs |
| 5 | architecture | LOW | "Load PR row else 404" repeated | pr_api/* |
| 4 | security | LOW | Check URL host is not validated against the PR (harmless) | pr_api/checks.rs |
| 6 | test | MEDIUM | e2e stubs the review-comments and rerun POSTs; daemon tests cover the real routes | app/e2e/pr.spec.ts |
| 6 | ui | LOW | Target crops not captured; exact contrast ratios and keyboard-only run not checked | docs/redesign |
| — | spec | LOW | Known gaps: merge-failed message only logged; checks_total None on old snapshots; old arms without head/armed_by skip those checks; stale draft on a file missing from the list counted but not rendered; stale dropped reason stays until next event | docs/status.md |
