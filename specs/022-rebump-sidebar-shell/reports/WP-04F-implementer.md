## WP-04F — done
Tasks:    live drag feedback ✓, redundant CSS rule removed ✓
Files:
- app/src/components/SidebarShell.tsx — Resizer scope=".side-shell" (var written on the element holding the inline value); room = shell.parentElement.clientWidth − mainMin
- app/src/components/SidebarShell.test.tsx — drag test (RED first: stayed 248px): --side-w changes mid-drag, survives a re-render, setItem called once on release
- app/src/components/Sidebar.css — removed `.side-shell > .resizer.resizer-grows-right` (Resizer.css has it)
- app/e2e/sidebar.spec.ts — mouse drag asserts shell width grows before release
Tests:    tsc + vitest related: 83 passed; `npx playwright test sidebar`: both sidebar specs pass
Notes:    none
