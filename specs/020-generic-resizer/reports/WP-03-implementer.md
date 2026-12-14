## WP-03 — done
Tasks:    T004 ✓, T005 ✓, T006 ✓, T007 ✓, T008 ✓, T009 ✓
Files:
- app/src/components/ui/Resizer.tsx (+ .css) — new generic resizer
- app/src/components/ui/Resizer.test.tsx — 20 tests (RED first: module missing)
- app/src/components/TreeResizer.tsx — adapter over Resizer; TreeResizer.css deleted (git rm)
- app/src/editor/session.ts — tree width helpers delegate to storedWidth
- app/src/editor/session.test.ts — added "300"/"180"/"640" read-back and "9999" cases
- app/src/components/ui/index.ts — exports Resizer, ResizerProps, readWidth/writeWidth/clampWidth, WidthLimits
Tests:    npx tsc --noEmit clean; npx vitest run Resizer, TaskScreen, TreeResizer, session: 4 files, 130 passed.
Notes:
- Added optional `className` prop to Resizer (not in the contract): TreeResizer passes "tresize" so the unchanged TreeResizer.test.tsx (queries .tresize) stays green. Generic class is `.resizer` (+ `.resizer-grows-right` puts the strip on the right edge).
- Focus handoff uses a useLayoutEffect cleanup (activeElement is still the handle then); toggle selector excludes role=separator; fallback gets tabindex=-1 if not focusable.
- Drag/commit read latest props via a ref, so unmount-mid-drag commits once. TaskScreen.tsx untouched.
