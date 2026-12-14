## Spec compliance — US1 generic Resizer (8e8cf7d..4d5cf0f, T004–T009)
Covered: FR-001 (Resizer.tsx, ui/index.ts exports Resizer + readWidth/writeWidth/clampWidth), FR-002 (drag sets CSS var, commits once; test "moves only the CSS variable and commits once"), FR-003 (keys, roles/aria; tests lines 43-91), FR-004 (double-click test l.91), FR-005 (storedWidth + clampWidth with room), FR-006 (TreeResizer adapter with 180/260/640, .tscreen, --tree-w, room=clientWidth-320; session.ts delegates to storedWidth; TreeResizer.test.tsx unchanged and green), FR-007 (endDrag on unmount + lostpointercapture; test "commits once when unmounted mid-drag"), FR-008 (CSS next to the component, no global/theme/i18n change). SC-001 and SC-002 (grows-right test l.113) covered.
Checks run: tsc --noEmit clean; vitest Resizer/TreeResizer/TaskScreen/session: 130 passed.
Missing: none.
Extra: optional `className` prop (known deviation, justified: keeps `.tresize` for TreeResizer.test.tsx). Also `touch-action: none` in Resizer.css (asked by T005, not in the old CSS; no visible change).
Deviates: none in behaviour. Contract ui-components.md lists no `className`; update the contract.

Findings
- LOW: `className` not in contracts/ui-components.md; document it.
- LOW: new focus hand-off on unmount applies to the tree too (new behaviour vs. before, but required by contract).

VERDICT: ✅ COMPLIANT (0 CRITICAL, 0 HIGH, 0 MEDIUM, 2 LOW)
Untested: none (lostpointercapture tested directly, Resizer.test.tsx:107-133).
