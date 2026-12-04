## WP-01 — done
Tasks:    T001 ✓ (reuse brief below), T002 ✓
Files:
- app/e2e/screens.spec.ts: new `rail (claro|oscuro)` test capturing `Rail1100` (1100x760, auto rail since rail < 1300) and `Barra1440` (wide default); seed/pantallas skips extended so `DELILAH_SCREENS_ONLY=Rail1100,Barra1440` bypasses the permission-card wait (same as Playground).
- specs/022-rebump-sidebar-shell/captures/before/{Rail1100,Barra1440}-{claro,oscuro}.png
Tests:    `cd app && npx tsc --noEmit` pass. Capture run: `DELILAH_SCREENS=antes DELILAH_SCREENS_ONLY=Rail1100,Barra1440 DELILAH_SCREENS_OUT=../specs/022-rebump-sidebar-shell/captures/before npx playwright test screens` -> 3 passed, 7 skipped.
Notes:
- The screens spec starts its own isolated daemon + Vite (e2e/setup.ts), so scripts/preview.sh was not needed. The worktree had no node_modules nor target/: I temporarily symlinked app/node_modules and target/debug to the main checkout's and removed both afterwards (nothing installed/built). Re-running needs the same.
- Rail in the capture shows the nav icons, project initials (D, S with hot dots), foot with Ajustes + toggle; no Count badges on nav icons.

### Reuse brief (T001)
- Resizer (app/src/components/ui/Resizer.tsx): props {width,min,max,defaultWidth,grows:"left"|"right",controls(panel id),label,title?,fallbackFocus?,scope(selector; closest() of handle),cssVar,room?(scopeEl)=>number|undefined,onChange(w) once per commit,className?}. Drag only sets `scope.style[cssVar]=Npx`; commit on drag end/keys (16px, Shift 48, Home/End=min/max)/dblclick->defaultWidth. grows="right" adds class `resizer-grows-right` (sidebar edge). Renders role=separator, `.resizer`. Imports Resizer.css.
- TreeResizer (components/TreeResizer.tsx) is the model: wraps Resizer with className "tresize", TREE_WIDTH {min,max,default,mainMin} from editor/session, scope ".tscreen", cssVar "--tree-w", room = screen.clientWidth - mainMin, onChange calls prop + setTreeWidth(w) (persist).
- storedWidth.ts: `type WidthLimits={min,max,default}`; `readWidth(key, limits): number` (default if missing/invalid/out of range/throws); `writeWidth(key, width): void` (rounds, swallows errors); `clampWidth(width,min,max,room=max): number` (min wins if room too small).
- Sidebar.tsx: props include `rail?: boolean`, `onToggleRail?`, `waiting`. navItems array (Bandeja count=waiting hot, Tareas count=tasks.length, Jira, Proyectos, Playground). `toggleBtn` = IconButton icon "rail", label "Plegar/Desplegar barra lateral", title via tip(label,"toggle-sidebar"). Rail branch (line ~276): `<nav className="sidebar rail" aria-label={t("Navegación")}>` with IconButton.sb-railbtn per nav item (aria-current), `.sb-rail-sep`, `button.sb-initial` per project group (data-n, `.sb-hot`), then `<div className="sb-foot">` with Ajustes IconButton (aria-current when view==="settings") + toggleBtn. Wide branch: `<nav className="sidebar" ref={navRef} {...keptFocus}>` with Row.sb-nav (leading Icon, trailing `<Count n hot/>` when count != null), `.sb-sec` heading + "Añadir proyecto" IconButton, search input.sb-filter, project groups.
- Rail state: App.tsx `RAIL_KEY="delilah:rail"`, `railPref ?? bp.rail`; useWidth.ts RAIL_BELOW 1300, overlays 1200.
- Imports from ui index: Count, Icon, IconButton, Menu, Row, ConfirmDialog.
- i18n: `t("Spanish text", {vars})` in app/src/i18n.ts; English in app/src/i18n/en/<Component>.ts exporting `EN: Record<string,string>` keyed by the Spanish text (auto-merged via import.meta.glob("./en/*.ts")); a coverage test (src/i18n/coverage.test.ts) checks them, so new t() strings need an en/ entry.
