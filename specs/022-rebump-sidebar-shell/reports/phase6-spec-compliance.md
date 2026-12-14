## Spec compliance — Phase 6 (US4 rail badges, commit 7a45b02)
Covered:
- FR-008 ✓ Sidebar.tsx RailBadge (hot for Inbox, neutral Tareas, 99+ at >=100, null at 0); tests "shows a hot Inbox badge...", "shows a neutral Tareas badge..."
- FR-009 ✓ .sb-hot top/right -2px, 8px, 2px --side ring (Sidebar.css); data-n kept (Sidebar.tsx:328); test "names items with counts..."
- FR-010 ✓ aria-label and title carry counts for nav items and waiting projects; items without counts keep plain name (Jira, Ajustes, project not waiting)
- FR-011 ✓ en/SidebarRail.ts has both new t() literals (merged by glob in en.ts); only existing tokens (--wait, --side, .cnt classes from Count.css)
- T017, T018, T019 ✓; plan decision 6 matches. Edits are local to the rail branch (plus RailBadge helper); no ordering/grouping changes.
Missing: none
Extra: none (the wrapper span .sb-railwrap is required by IconButton having no children).
Deviates: none. Note (LOW): Tareas count is tasks.length, matching the expanded Count; Inbox name "Bandeja, N pendientes" also applied to Tareas per spec wording.
Untested: 6px rail padding clipping check (T019 "verify") is visual only; not covered by a test. Tests not re-run by me (implementer reports tsc + vitest pass).
Findings: CRITICAL 0, HIGH 0, MEDIUM 0, LOW 1 (above).

VERDICT: ✅ COMPLIANT
