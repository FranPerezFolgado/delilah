## WP-01 — done
Tasks:    T001 ✓, T002 ✓, T003 ✓
Files:    app/src/tokens.test.ts — LIGHT_MEDIA_RE + LIGHT_FORCED_RE, identical-declarations test, color-scheme check on both
          app/src/styles.test.ts — both light blocks stripped as token blocks (no new ALLOW needed)
          app/src/styles.css — light tokens split into media `:root:not([data-theme="dark"])` and `:root[data-theme="light"]`, same values
Tests:    RED seen first (7 failed); now tokens/styles tests pass. tsc ok. Full `npx vitest run`: 3 failures outside my files (trayModel.test.ts "speaks English", i18n/coverage.test.ts x2), present before my css change (earlier run showed them among 10 failures, 7 mine).
Notes:    none
