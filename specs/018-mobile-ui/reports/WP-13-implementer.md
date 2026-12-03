## WP-13 — done
Tasks:    T061 ✓, T062 ✓, T063 ✓, T064 ✓, T065 ✓
Files:    crates/delilah-daemon/src/actions.rs — `usage` answers old fields (flattened, absent before first reading) + `agents: [{agent:"claude",label,windows|null}]`; test
          crates/delilah-daemon/src/mac.rs (new) — `Mac` (caffeinate -i -w <pid>, kill_on_drop, exited child = off), GET /mac, POST /mac/keep-awake; 4 tests with a fake script
          crates/delilah-daemon/src/state.rs — `AppState.mac` (program from `DELILAH_CAFFEINATE_BIN`, not a Config field); lib.rs `mod mac;`; api.rs routes; auth/class.rs GET Read, POST Answer
          app/src/api.ts, api.test.ts — AgentUsage, UsageAnswer, MacState, `api.usageAgents`, `api.mac`, `api.setKeepAwake`; `api.usage` still returns UsageReport|null (null when no rate_limits)
          app/src/mobile/screens/More.tsx (+test), MobileApp.tsx mount, mobile.css, i18n/en/mobile.ts, Shell.test.tsx (stale across screens: data kept, last seen shown, actions disabled)
Tests:    cargo test -p delilah-daemon: 1239 + 8 passed; tsc ok; vitest run 1567 passed; build:mobile ok (150.0 KB gzip)
Notes:    - Usage bars use <progress> + CSS ::after for the 80 % mark (inline styles and extra font sizes are blocked by repo style tests).
          - Avisos / Face ID links are plain `#/notices` and `#/face-id`; router.ts (not in my files) has no such routes yet, so they fall back to Bandeja until WP-15/16 add them.
          - Stale mode needed no wiring beyond the existing LiveContext; More uses useActionsEnabled.
          - Gotcha: after adding a new source file, i18n coverage test failed on a stale cache; `rm -rf app/node_modules/.vitest-cache` fixed it.
          - Stop-all sheet duplicated in More (Inbox's is not exported; Inbox.tsx not in scope).
