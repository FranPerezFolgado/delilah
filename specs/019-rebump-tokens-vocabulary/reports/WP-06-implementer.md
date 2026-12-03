## WP-06 — done
Tasks:    T019 ✓
Files:    app/src/useWidth.ts — FILTERS_COLLAPSE_BELOW=1024, exported BREAKPOINTS, doc comment per entry, query() exported; app/src/useWidth.test.ts — BREAKPOINTS tests with boundaries 1299/1300, 1199/1200, 1023/1024, main 960 inclusive; app/src/components/JiraView.tsx — imports FILTERS_COLLAPSE_BELOW and query() instead of the local const/inline media string.
Tests:    useWidth.test.ts "BREAKPOINTS" (values, boundaries, compact inclusive). vitest related: 9 files, 180 passed. Written alongside the implementation in one pass (not observed RED).
Notes:    tsc --noEmit fails only in src/components/SettingsView.test.tsx (prop `theme` missing; another implementer's concurrent work), none in my files. Behaviour unchanged.
