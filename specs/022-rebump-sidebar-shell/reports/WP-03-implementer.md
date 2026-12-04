## WP-03 — done
Tasks:    T007 ✓, T008 ✓, T009 ✓
Files:    app/src/components/Sidebar.tsx — .sb-top row (toggleBtn) first in both navs; removed the bottom Plegar Row and the rail foot toggle; layout effect keyed on `rail` restores focus to the new top button
          app/src/components/Sidebar.css — .sb-top (wide padding-left 4px + nav 8px + 16 = centre 28; rail 0 + 6 + 10... centred in 56)
          app/src/components/Sidebar.test.tsx — new tests: fold button first and absent from .sb-foot (both modes, Ajustes kept, click calls onToggleRail, tooltip hint); focus kept across flip
Tests:    npx tsc --noEmit + npx vitest related --run Sidebar/SidebarShell/App tests: pass (76)
Notes:    Tests and implementation were written together, so no separate RED run. Focus test may pass partly because React reuses the button; the effect covers the case where it does not.
