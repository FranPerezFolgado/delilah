## Spec compliance — Phase 1 (Foundational, T001-T003)
Covered:  3 of 3 tasks.
- T001 tokens.test.ts:11-14 (LIGHT_MEDIA_RE / LIGHT_FORCED_RE), test "both light blocks exist and declare identical tokens", color-scheme asserted in the forced block.
- T002 styles.test.ts:21-29 strips both light blocks plus dark :root as token blocks. No new ALLOW entry needed.
- T003 styles.css:18-52: media block with :root:not([data-theme="dark"]), plus :root[data-theme="light"], identical values, no colour change.
- Checkpoint: `npx vitest run src/tokens.test.ts src/styles.test.ts` gives 16/16 passed.
Missing:  none.
Extra:    none (comment in styles.css is explanatory only).
Deviates: none. Forced-dark under a light OS drops the media block, so the dark :root applies. Forced-light (0,2,0) beats dark :root.
Untested: nothing in scope. The identical-blocks test also catches drift between them.
Note (minor): tokens.test.ts keeps `lightBlock = lightMediaBlock` as the contrast source. This is fine while the blocks are asserted identical.

VERDICT: ✅ COMPLIANT
