## Spec compliance - Phase 2 (US1 contrast, T004-T008)
Tests: `npx vitest run src/tokens.test.ts src/styles.test.ts` -> 19 passed.

Covered:
- FR-005 ✓ `--ctl` in dark and both light blocks (styles.css:4,22,39); `.btn`, `.input`, Toggle track/border, Segmented, OptionCard, chips/ask/spec/board/jira/ntd controls moved. Test: tokens.test.ts MARKS (3:1 on bg/side/panel/card/dialog), styles.test.ts allow-list.
- FR-006 ✓ light `--tx3` #666970; `KNOWN_LOW` and its stale test removed (tokens.test.ts).
- FR-007 ✓ `--wait` #a8701a, `--neutral` #80838a, as marks at 3:1 on all 5 surfaces in both themes; hue kept.
- FR-008 ✓ `.btn-p .kbd` (styles.css:88) + pair `--primary-tx`/`--primary` at 4.5.
- FR-009 ✓ pairs added: `--ctl`, `--wait`, `--neutral`, `--focus` marks; key hint on primary; `--tx3` stays on bg/side/panel (existing documented scope). Exclusions of `--sel/--hov` and disabled are commented.
- T004-T008 all done.

Deviates (LOW, justified): T005 said `--wait-on` -> #ffffff if it fails; code uses #140c00 in both light blocks because white gives 4.20:1. Satisfies the intent (existing 4.5 pair `--wait-on` on `--wait` passes). Record #140c00 in docs/architecture.md at T020.

Judgement on your question:
- `.toast-more` / `.toast-clear` (Toast.css:11-12): a bordered clickable pill, in effect a secondary button. FR-005 says secondary buttons MUST use `--ctl`, so strictly this is a gap. It is excluded in styles.test.ts:168 with the comment "outside spec 019 WP-02". Severity MEDIUM. Recommend moving the border to `--ctl` (2 lines, no layout risk), or recording the exclusion in the plan. Not blocking US1's acceptance as listed in tasks (T007 does not name Toast).
- editor/codemirror.ts:29-30: `.cm-searchMatch` is a background fill and `.cm-tooltip` is a floating surface border, like `.dialog`/`.menu`. Not controls, so FR-005 does not require a change. OK as is.
- Other remaining `--bd2` uses are cards, panels, surfaces, scrollbar and separators (allow-list); `.ac-num` badge and `PhaseBars` fills are not controls.

Extra: none beyond tasks (TaskTabs.css, FlowView.css edits are small `--ctl` moves; confirm TaskTabs is a control, which it likely is).
Untested: nothing notable; the `.btn-p .kbd` rule is covered only by the token pair, not a selector test (LOW).

CRITICAL: 0  HIGH: 0  MEDIUM: 1 (Toast buttons)  LOW: 2
VERDICT: ⚠️ GAPS (minor; compliant otherwise)
