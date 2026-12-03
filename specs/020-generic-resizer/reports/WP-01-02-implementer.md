## WP-01 + WP-02 — done
Tasks:    T001 ✓, T002 ✓, T003 ✓
Files:    specs/020-generic-resizer/progress.md — baseline section filled (all green) and tresize/treeWidth users listed
          app/src/components/ui/storedWidth.test.ts — new, 14 tests (readWidth, writeWidth, clampWidth)
          app/src/components/ui/storedWidth.ts — new: readWidth(key, {min,max,default}), writeWidth(key, w), clampWidth(w, min, max, room?)
Tests:    RED confirmed first (import of ./storedWidth failed). Then `cd app && npx tsc --noEmit && npx vitest related --run src/components/ui/storedWidth.test.ts`: pass, 14/14. Baseline `npx vitest run`: 1434/1434 pass.
Notes:    The worktree had no app/node_modules; I used a temporary symlink to the main checkout's and removed it, so run the checks with deps available. readWidth treats empty/whitespace as invalid (Number("") would be 0, below min anyway). session.ts untouched.
