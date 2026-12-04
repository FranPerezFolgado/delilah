## WP-11 — done
Tasks:    T021 ✓ (sidebar ordering, "Ver las N tareas…", App wiring)
Files:    app/src/components/Sidebar.tsx — urgency() sort (wait, run, rest) + "Ver las {n} tareas…" row (opens board via onView("board")) when tasks are hidden past the cap
          app/src/i18n/en/Sidebar.ts — EN string
          app/src/components/Sidebar.test.tsx — 3 tests
          app/src/App.tsx — onOpenInbox on BoardView only
          Sidebar.css untouched (reuses .sb-more)
Tests:    RED first: the "Ver las 3 tareas…" test failed before implementing (ordering test already passed; ORDER put waiting first). Now vitest run: 130 files, 1628 tests pass. tsc --noEmit fails only on StatusBar.test.tsx (onSettings, other agent's work).
Notes:    N = tasks hidden per project group (hiddenNow); row hidden while filtering or expanded. "Mostrar N más" kept. needsYou helpers not needed (no count rule involved). No new Sidebar prop. app/node_modules symlink created by me and left.
