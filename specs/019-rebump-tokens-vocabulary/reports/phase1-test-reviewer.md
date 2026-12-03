# Phase 1 test review: spec 019 (diff db3d3e3..99fd1f6, app/)

Verdict: no CRITICAL or HIGH findings. The divergence guard works. Two MEDIUM gaps in the raw-colour scan and two LOW notes.

## What was verified

- Both light blocks are parsed. `LIGHT_MEDIA_RE` matches `@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) { ... } }` and `LIGHT_FORCED_RE` matches `:root[data-theme="light"] { ... }` on the comment-stripped CSS. Each captures a non-empty block (the `not.toBe("")` guards cover a regex miss).
- Divergence is detected. Simulated in scratchpad (`guard-sim.mjs`, repo not modified): changing `--err` in the forced block only gives `identical: false`, so the `toEqual` in tokens.test.ts fails as intended. The contrast suite runs on the media block only; the forced block is covered through the equality check.
- `color-scheme` is asserted in both blocks.
- `styles.test.ts` `body()` strips both light blocks before the raw-colour scan, so the scan still runs over everything else in styles.css.

## Findings

[MEDIUM] app/src/styles.test.ts:43 (raw-colour scan, "only the token blocks of styles.css hold colour values")
Problem: the scan only looks for hex, rgb(a) and hsl(a). Named colours (`color: white`, `background: black`) and `hwb()`/`lab()`/`oklch()` pass unnoticed, and `.ts`/`.tsx` sources are not scanned at all, so inline `style={{ color: "#fff" }}` in TSX is invisible to the guard.
Fix: add a named-colour alternation to the value regex (excluding `transparent`, `inherit`, `currentColor`), and add a second scan over `sources` for `style=` / `style={{` containing a hex or rgb literal. Add a test that appends `.x { color: white }` to a fixture string and asserts the scan reports it, so the regex itself is proven.

[MEDIUM] app/src/styles.test.ts:23 and :29 (`LIGHT_FORCED_RE` stripping in `body()`)
Problem: `body()` removes any rule whose selector ends in `:root[data-theme="light"] {`, so a raw colour in that same rule is not reported. The regex is also unanchored, so a selector such as `.x:root[data-theme="light"] {` gets stripped. Current CSS is clean, so this is a latent hole, not a live one.
Fix: anchor the regex to a rule start (`(^|\})\s*:root\[data-theme="light"\]\s*\{[^}]*\}`) and add a test that a raw colour inside a non-token rule ending with `:root[data-theme="light"]` is still reported.

[LOW] app/src/tokens.test.ts:96-115 (light token assertions)
Problem: the contrast suite (`THEMES.light`) reads only the media block; the forced block gets no contrast check of its own. It is safe only while the equality test stays in place.
Fix: build `THEMES` from both blocks (a `lightForced` entry) so contrast runs on each, or add a comment that equality is the intended guarantee.

[LOW] app/src/styles.test.ts and app/src/tokens.test.ts (`:not([data-theme="dark"])`)
Problem: the tests assert the selector text, not its effect. Nothing checks that a forced `data-theme="dark"` really wins over the OS light preference. jsdom cannot evaluate media queries, so this is inherent to the approach.
Fix: accept as a known limit, or cover it in a browser-level check (Playwright, `emulateMedia({ colorScheme: 'light' })` with `data-theme="dark"`) when the theme switch lands in a later phase.

## Not in scope

- Raw hex in `app/src/playground/art/outfit.ts` is outside the scan by design (sprite palette data), but no test or comment states that exclusion.
