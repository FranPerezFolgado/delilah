## WP-06 — done
Tasks:    T017 ✓, T018 ✓, T019 ✓
Files:    app/src/components/Sidebar.tsx — RailBadge, rail nav buttons wrapped in span.sb-railwrap, aria-label/title with counts
          app/src/components/Sidebar.css — .sb-railwrap/.sb-railcnt, avatar .sb-hot at -2px/-2px with 2px --side ring
          app/src/components/Sidebar.test.tsx — new "Sidebar rail badges" tests; existing rail test updated to the new names
          app/src/i18n/en/SidebarRail.ts — English entries for the two new strings
          specs/022-rebump-sidebar-shell/tasks.md — T017-T019 ticked
Tests:    4 new tests; npx tsc --noEmit + npx vitest run Sidebar.test.tsx src/i18n: pass (116)
Notes:    Waiting project avatar name only becomes "{name}, {n} tareas, espera respuesta" when something waits; otherwise plain name. n = g.allTasks.length ("1 tareas" per spec wording, no plural). Badge is a sibling in a wrapper because IconButton has no children. Stale vitest cache caused one spurious i18n failure.
