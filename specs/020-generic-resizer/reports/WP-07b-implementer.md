## WP-07b — done
Tasks:    T031 ✓
Files:    app/e2e/screens.spec.ts — new per-theme test "arbol, dialogo y paleta (oscuro|claro)" before the Playground block; captures TareaArbol, Dialogo, Paleta, Paleta-filtrada, Paleta-vacia (-oscuro/-claro).
Tests:    `cd app && npx tsc --noEmit -p e2e` clean. Ran seed + new cases with DELILAH_SCREENS=despues DELILAH_SCREENS_OUT=<tmp> `-g "seed|arbol"`: 3 passed, 10 non-empty PNGs; output deleted. Needed `cargo build -p delilah-daemon -p delilah-cli -p delilah-e2e` first (no target/ in the worktree).
Notes:
- Run: `cd app && DELILAH_SCREENS=despues npx playwright test screens` (optionally DELILAH_SCREENS_ONLY=TareaArbol,Dialogo,Paleta,Paleta-filtrada,Paleta-vacia).
- PRE-EXISTING PROBLEM (not fixed, outside T031): the seed test fails on a fresh daemon at the "permission card in the inbox" poll (screens.spec.ts ~line 326: inbox has no "ls -la" item for LIBRE-5), and the `pantallas` test then fails at "Permitir una vez" (Bandeja). So the full `screens` run is red today independent of my change. I proved my cases by temporarily bypassing that poll locally (reverted; no trace left in the file). The ui-verifier full run will hit the same failure unless the seed is fixed; my new test does not need the card, so `-g "seed|arbol"` works only with that poll bypassed.
- Dialog = delete confirmation of LIBRE-2 via row context menu (cancelled), unfolding the "Backlog · 2" group if needed. Palette opened with ControlOrMeta+k; input is a combobox (not textbox). Filtered query "aju" (-> Ajustes), empty query "zzzqxjw". Tree: toggled via "Árbol de archivos" button only if the aside is not already visible.
- No stray app/src/node_modules; app/test-results left by Playwright (untracked/ignored per git status: not listed).
