## WP-02 — done
Tasks:    T003 ✓, T004 ✓, T005 ✓, T006 ✓
Files:
- app/src/components/SidebarShell.test.tsx — new: wrapper/id, valid stored width, fallback 248 (missing/invalid/out of range/storage throws), rail class + no separator
- app/src/components/SidebarShell.tsx — new: SIDEBAR_WIDTH, SIDEBAR_WIDTH_KEY, SidebarShell (readWidth in useState, inline --side-w)
- app/src/App.tsx — Sidebar wrapped in <SidebarShell rail={rail}> (props unchanged)
- app/src/components/Sidebar.css — .sidebar merged (flex:1; width:auto; min-width:0; gap 2px from old nav.sidebar rule), 248px rule removed, 56px rail rule kept, .side-shell and .side-shell.rail added
- app/src/inline-style.test.ts — ALLOWED entry for components/SidebarShell.tsx (1, --side-w)
Tests:    tsc pass; related vitest (incl. inline-style.test.ts): 6 files, 74 passed.
Notes:    inline-style entry added after coordinator extended the allowed files. No preview run (not needed for this package).
