# Phase 2 test review: spec 019 (rebump tokens and vocabulary)

Scope: `git diff 99fd1f6..c6f9644 -- app/src/tokens.test.ts app/src/styles.test.ts`
Verdict: **Mostly sound. One HIGH finding (a wrong exemption), two MEDIUM.** The 3:1 mark pairs are real and the guard catches the cases it targets, but the exemption list and the property coverage have gaps.

Checks run: `cd app && npx vitest run src/styles.test.ts src/tokens.test.ts` gives 19 passed. Mutations were run on a replica of the guard logic in the scratchpad. No repo files were changed.

## Contrast pairs

- The 3:1 MARKS pairs are real. There are 20 per theme (40 assertions). The tightest is dark `--ctl` on `--card` at 3.15:1, so lowering `#767981` a little fails it. Light `--ctl` and `--neutral` on `--side` are 3.30:1, light `--wait` on `--side` 3.65:1, and light `--focus` on `--bg` 4.51:1. Each pair fails once its token drops below 3:1. All pass today.
- Light `--tx3` on `--side` is now 4.77:1 (it was 4.43:1, the removed `KNOWN_LOW` entry). Removing the entry is correct, and the pair now guards the fixed value.
- The `["--primary-tx", "--primary"]` pair is added twice (tokens.test.ts:52 and :59). The second copy is the one this diff adds, and it gives no new coverage. The pair was already present, without a comment.

## Findings

[HIGH] styles.test.ts:158 (`.md-img-ask` in INTENTIONAL_BD2)
Problem: `.md-img-ask` is the border of a `<button>` (components/MarkdownImage.tsx:53, `btn btn-ghost md-img-ask`), so it is a clickable control. The exemption is labelled "placeholder box", which is wrong, and it lets a control keep `--bd2` through the guard.
Fix: Set the dashed border of `.md-img-ask` to `var(--ctl)` in components/MarkdownImage.css and delete the entry. If it must stay, give a reason that matches the code and say that it is a button.

[MEDIUM] styles.test.ts:167-168 (`.toast-more, .toast-clear` exemption)
Problem: Both selectors are real buttons (components/ui/Toast.tsx:282 and :291). The exemption is a scheduling note ("move later with the toast work"), not a reason the border is decorative, so a WCAG 1.4.11 gap on controls passes the guard.
Fix: Change their border to `var(--ctl)` now (the token exists, and it is a one-line change in Toast.css), or keep the exemption and link it to a tracked item in docs/status.md.

[MEDIUM] styles.test.ts:161-179 (`bd2Borders`, property coverage)
Problem: The guard only looks at `border*` and `background`. The `background` branch applies only to `.toggle .sw`, which has no `--bd2` today, so it is dead code. Mutations that go uncaught: `.seg { background-color: var(--bd2) }` and `.opt:hover { outline: 1px solid var(--bd2) }`. An outline marks focus or state and needs 3:1 under the same rule.
Fix: Widen the property regex to cover `outline*`, `background-color` and `box-shadow`, or drop the `.toggle .sw` special case and check the properties directly. Add a self-test: feed the function small inline CSS strings (a flagged `.btn` border, an intentional `.ac-num` rule, an `outline` case) and assert the results, so a regex change cannot pass silently.

[LOW] styles.test.ts:195-203 ("every control named by the spec uses --ctl")
Problem: The test passes if any rule whose selector ends in the name contains `var(--ctl)` anywhere in its block. Suffix matching lets `.ntd > .seg` or `.where-picker .opt` stand in for the real rule, and the test does not check the border declaration.
Fix: Anchor on the exact selector and assert that a `border*` declaration uses `var(--ctl)`, reusing the declaration parser from `bd2Borders`.

[LOW] styles.test.ts:44-45 and app/src/editor/codemirror.ts:30
Problem: The guard scans only `.css` files. Inline JS styles are not scanned, so `.cm-tooltip { border: "1px solid var(--bd2)" }` in codemirror.ts is invisible to it. It is a floating surface, so the risk is low.
Fix: Note the limit in the test header comment, or also scan `*.ts(x)` string literals for the same `border` pattern.

[LOW] tokens.test.ts:14 vs styles.test.ts:24
Problem: In this same change, styles.test.ts anchored `LIGHT_FORCED_RE` at line start, but tokens.test.ts keeps the unanchored version, so the two files disagree about what counts as the forced light block.
Fix: Apply the same `^` anchor and `m` flag in tokens.test.ts.

[LOW] tokens.test.ts:59
Problem: The duplicate `["--primary-tx", "--primary"]` pair adds a no-op assertion, and its comment suggests new coverage.
Fix: Delete line 59, and put the `.btn-p .kbd` note on line 52 if it helps readers.

## Summary

| Severity | Count |
|---|---|
| CRITICAL | 0 |
| HIGH | 1 |
| MEDIUM | 2 |
| LOW | 4 |

Report path: /Users/franpf/dev/projects/delilah/specs/019-rebump-tokens-vocabulary/reports/phase2-test-reviewer.md
