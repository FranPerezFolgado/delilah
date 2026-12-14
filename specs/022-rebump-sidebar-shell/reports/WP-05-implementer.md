## WP-05 — done
Tasks:    T014 ✓ (saw 2 RED: "Sin proyecto" + Ajustes lacked title), T015 ✓, T016 ✓
Files:
- app/src/components/Sidebar.test.tsx — new describe "Sidebar single-line titles" (4 tests)
- app/src/components/Sidebar.css — .sb-title gets min-width:0; trailing (.row-trail, .sb-count, .sb-lock, .sb-dot) flex:none; nav overflow-x:hidden
- app/src/components/Sidebar.tsx — 2 hunks (below)
Tests:    cd app && npx tsc --noEmit && npx vitest related --run Sidebar.tsx Sidebar.test.tsx i18n/coverage.test.ts -> 72 passed
Sidebar.tsx hunks:
1. "Sin proyecto" head Row: title={t("Sin proyecto")} -> <span className="sb-title" title={name}>{name}</span> (name is already t("Sin proyecto"))
2. Footer "Ajustes" nav Row: title wrapped in <span className="sb-title" title={t("Ajustes")}>
Notes:
- Nav items, project heads, sessions, tasks, subtasks, ideas already had sb-title+title; no new i18n strings.
- Task tooltip is "KEY · title · state" (existing), contains the full title; idea tooltip is the existing ideasLabel, unchanged.
- overflow-x:hidden added: rail buttons are 32px centred in a 56px nav with 6px padding, so the avatar marks (.sb-hot at top/right 2px, count ::after) sit inside the button, and a -2px offset would still be 10px inside the nav edge; focus outlines use negative offsets. Nothing clipped. (Not verified visually at 180 px; reasoned from CSS.)
- "Mostrar N más" and "Backlog · N" rows still have plain string titles (short, not in the listed kinds); left untouched.
