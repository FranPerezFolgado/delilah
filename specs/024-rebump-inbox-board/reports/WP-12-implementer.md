## WP-12 — done
Tasks:    T022 ✓
Files:    app/src/components/StatusBar.tsx — new optional onSettings prop; Logs, Settings and children wrapped in .sb-pinned
          app/src/components/StatusBar.css — .sb-pinned flex:none; @media (max-width: 860px) folds .sb-counts/.sb-usage
          app/src/components/StatusBar.test.tsx — 4 tests added
Tests:    pinned group; no Settings without onSettings; counts kept; CSS contract (media query + pinned never hidden/shrunk). RED first (2 failed), then GREEN. tsc + vitest run: 130 files, 1628 passed.
Notes:    The status bar had no Settings entry at all. App.tsx must pass onSettings={() => setView("settings")} (outside my files; needs wiring by the App.tsx owner). No en i18n change: "Ajustes" is already in legacy.ts. jsdom can't evaluate media queries, so the CSS is checked by reading the stylesheet. app/node_modules symlink created and left.
