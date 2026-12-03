# US1 architecture review (8e8cf7d..4d5cf0f)

Verdict: sound. No CRITICAL or HIGH. 0 CRITICAL, 0 HIGH, 2 MEDIUM, 3 LOW.

## What is good
- No storageKey in Resizer; the caller persists via onChange. This matches the contract and keeps the component free of storage.
- TreeResizer is a thin adapter with an unchanged public API.
- storedWidth is pure and has no React dependency, so a sidebar can reuse readWidth/writeWidth/clampWidth directly.
- The `latest` ref avoids stale closures on a drag that ends after a re-render or on unmount.

## Findings

[MEDIUM] app/src/editor/session.ts:4
Problem: the editor layer now imports from components/ui/storedWidth, so the dependency points editor -> components. Before, session.ts had no UI imports. Pure storage helpers placed under components/ui are a layering inversion. It is not a cycle today, but it is one if ui/ ever imports from editor/.
Fix: move storedWidth.ts to a neutral place (app/src/lib/ or app/src/storedWidth.ts). Have ui/index.ts re-export it, or drop that re-export (see LOW 2).

[MEDIUM] app/src/components/ui/Resizer.tsx:35-52
Problem: the focus-rescue effect (look up the toggle via aria-controls, set tabindex=-1, fall back to "main") is app-specific DOM policy hard-wired into a generic widget, with a magic default "main". It also relies on a convention (a toggle carrying aria-controls=<panel id>) that the props do not document. A sidebar resizer with a different toggle would silently fall to main.
Fix: keep the behaviour, but document the convention in the ResizerProps JSDoc. Optionally accept `onUnmountFocus?: () => HTMLElement | null` and make the aria-controls lookup the default.

[LOW] app/src/components/TreeResizer.tsx:12 / ui/Resizer.css
Problem: className="tresize" is now a hook with no CSS (TreeResizer.css was deleted and nothing styles .tresize). The `className` prop exists only for this unused hook, which is speculative.
Fix: drop `className` from both Resizer and TreeResizer unless a test or e2e selector needs it. If one does, say so in a comment.

[LOW] app/src/components/ui/index.ts:33-36
Problem: readWidth/writeWidth/clampWidth are re-exported from the ui barrel, which widens the public surface of the UI kit with storage utilities (see MEDIUM 1).
Fix: export only Resizer and ResizerProps from the barrel. Import storedWidth by path or from lib/.

[LOW] app/src/components/ui/Resizer.tsx (clamp duplication) and ui/Resizer.css
Problem: two things limit reuse by a sidebar. (a) The strip is hardcoded to left:-3px / right:-3px, assuming a position:relative parent. (b) The body.resizing rules and the col-resize cursor live in Resizer.css and are global. Both are fine for one sidebar, but undocumented. Also, `room` and `clampTreeWidth` duplicate the "screen - mainMin" formula in TreeResizer and session.ts.
Fix: add a one-line JSDoc saying the parent must be positioned. Have TreeResizer's room reuse TREE_WIDTH.mainMin through one helper, so the formula lives in one place.

## Needless abstraction
None significant. `room` and `fallbackFocus` are both used. `scope`/`cssVar` are the right seam for a drag that bypasses React renders.
