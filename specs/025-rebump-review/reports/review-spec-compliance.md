## Spec compliance — whole feature 025-rebump-review (35c630f..HEAD)

Covered: FR-001..FR-016, FR-018, FR-019 and SC-001..SC-005, SC-007 are implemented, with daemon/vitest/e2e tests.
- US1: review.rs (409 no-session/paused, 413 too-large, 400 invalid), reviewDrafts.ts (per task, storage event), DiffRows/ReviewBar/ChangesView.
- US2: checks.rs rerun (not-rerunnable/account-*), ChecksBlock.tsx (summary, omitted count), checks_total/checks_shown.
- US3: armed.rs (arm/disarm/evaluate, CAS, drops closed/merged/draft/changes-requested/account-changed/method-not-allowed/merge-failed/cancelled), pr_loop calls evaluate, merge.rs clears the arm on a manual merge, SC-005 source-scan test (pr_loop/mod.rs:1178), migration 0028, docs/decisions 116.
- Routes and fields match contracts/pr-review.md.

Missing:
- M1 (HIGH, FR-017 / T028): no before/target/result screenshots. Nothing under docs/redesign/objetivo/E-*.png, no result captures, and no ui-verifier pass for SC-006 (contrast, keyboard, 860 px). T028 is open in tasks.md. So SC-006 is unverified.
- M2 (MEDIUM, US3 scenario 4): when an armed PR has a failing check, the spec says the armed state stays visible "esperando checks". ArmedBanner (app/src/components/MergeWhenGreen.tsx:~70) always reads "Se fusionará cuando todo esté en verde", and there is no "esperando checks" string anywhere in app/src. Nothing merges and the inbox item is raised as before, so only the visible wording is missing.
- M3 (LOW, edge case): a stale draft is labelled "ya no está en el diff" (ReviewBar.tsx:54). The spec says "la línea cambió". The meaning is close but the wording differs, and the glossary check was not done.
- M4 (LOW, edge case, hundreds of drafts): the daemon caps a send at 50 comments and refuses more with a 400 (review.rs:37,55). The UI neither pre-checks the count nor says "send in two batches" for that case. Only the 16 KiB too-large path says it (review.rs:132). The bar's user-visible text is the generic "No se pudo enviar: …".

Extra (deliberate, accepted):
- Arm pins head and account: `head` and `armed_by` on MergeWhenGreen, `--match-head-commit`, drop reasons `head-changed` and `account-changed`, a cancel CAS, and PrView::of everywhere. contracts/pr-review.md was updated for them.
- A `merging` arm older than 120 s is retried (T020 asked for this).

Deviates:
- D1 (MEDIUM, spec Assumption): "The armed PR stays armed through a new push or a failing check, and merges only when everything is green again." The code drops the arm with `head-changed` on a new head (armed.rs evaluate_one, "A commit arrived since the person armed"). That is the known deliberate change, and spec.md (Assumptions, FR-012 reason list) still says the opposite. Update the spec text so the two agree.
- D2 (LOW): FR-012 lists the drop causes close, manual merge, draft, requested changes and failed merge. The code adds account-changed, head-changed and method-not-allowed. These are additive and are in the contract. spec.md should list them.
- D3 (LOW): arming also refuses a PR without checks (`no-checks`, canArm requires checks.length > 0). This is in the contract and not in the spec's acceptance scenarios. It is consistent with the contract.

Untested: no gaps found in the daemon. UI wording for M2 is untested because it does not exist. The SC-001 timing (60 s) and SC-003 (two clicks) are checked only indirectly by the e2e scenarios.

CRITICAL 0 · HIGH 1 · MEDIUM 2 · LOW 4 (M3, M4, D2, D3)

VERDICT: ⚠️ GAPS
