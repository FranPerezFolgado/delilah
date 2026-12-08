## WP-08F — done
Tasks:    null-host test ✓, type `string | null` ✓, `?? ""` in Mobile.tsx ✓, contract doc ✓
Files:    app/src/api.ts — MobileSettings.tailnet_host is string | null
          app/src/settings/Mobile.tsx — `?? ""` on both setHost calls and the blur comparison
          app/src/settings/Mobile.test.tsx — 2 tests with tailnet_host: null (render + save; no resave on blur)
          specs/018-mobile-ui/contracts/api.md — GET field documented as nullable
Tests:    cd app && npx tsc --noEmit (clean) && npx vitest related --run src/settings/Mobile.test.tsx (18 passed)
Notes:    The tests were written before the fix, but I did not run them red. Under vitest the old code would not have thrown, because trim() is only called on the local `host` string, and the null case only fails the type check.
