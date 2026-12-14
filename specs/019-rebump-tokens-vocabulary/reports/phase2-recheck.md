# Phase 2 re-check: fixes in 4ade7d9 against phase2-test-reviewer.md

Commit: 4ade7d9 (`git show 4ade7d9 -- app/`)
Checks run: `cd app && npx vitest run src/styles.test.ts src/tokens.test.ts` gives 21 passed (was 19).

Verdict: **HIGH fixed. MEDIUM 1 fixed. MEDIUM 2 partly fixed (one named mutation still passes). Not fully closed.**

## Prior findings

[HIGH] styles.test.ts `.md-img-ask` in INTENTIONAL_BD2: FIXED
Evidence: MarkdownImage.css:4 now uses `var(--ctl)`, and the exemption is removed from the set.

[MEDIUM] styles.test.ts `.toast-more, .toast-clear` exemption: FIXED
Evidence: Toast.css:12 now uses `var(--ctl)`, and the exemption is removed. The "only the intentional selectors" test still passes, so no other rule relies on it.

[MEDIUM] styles.test.ts `bd2Borders` property coverage: PARTLY FIXED
Fixed: the regex now covers `outline*` and `background-color`. `.opt:hover { outline: 1px solid var(--bd2) }` is caught. A self-test was added (styles.test.ts:184-189) that asserts the hit list for inline CSS, as the reviewer asked.
Still open: the `background` branch still allows only `.toggle .sw`. `.seg { background-color: var(--bd2) }`, which the reviewer named as an uncaught mutation, still produces no hit (the filter at styles.test.ts:177 skips it because the selector is not `.toggle .sw`). `box-shadow` is not covered either, although the reviewer listed it as an option.
Fix: drop the `sel !== ".toggle .sw"` special case for the background branch (or make the allow-list explicit) and add `box-shadow` to the regex. Then extend the self-test with `.seg { background-color: var(--bd2) }` so it asserts a hit. Check the current CSS does not regress: `.toggle .sw` is the only current background hit, so the rest of the guard should still pass.

## Lower findings (not required, for information)

- LOW `.toast-more, .toast-clear` and the `every control` test (suffix matching): unchanged. Still open.
- LOW inline JS styles (codemirror.ts): unchanged.
- LOW LIGHT_FORCED_RE anchor mismatch: FIXED (tokens.test.ts:14 now anchored with `^` and `m`).
- LOW duplicate `--primary-tx`/`--primary` pair: FIXED (removed from tokens.test.ts).
- New: `.btn-p .kbd` color test (styles.test.ts:192-196) is a useful addition; its regex-based match on the stripped stylesheet is acceptable.

## Summary

| Prior finding | Status |
|---|---|
| HIGH `.md-img-ask` | Fixed |
| MEDIUM toast exemption | Fixed |
| MEDIUM property coverage | Partly fixed (`.seg` background-color and `box-shadow` still uncaught) |
| LOW anchor, duplicate pair | Fixed |
| LOW suffix matching, inline JS | Open (not blocking) |

Report path: /Users/franpf/dev/projects/delilah/specs/019-rebump-tokens-vocabulary/reports/phase2-recheck.md
