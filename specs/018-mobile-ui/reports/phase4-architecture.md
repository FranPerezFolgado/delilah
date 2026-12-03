# Phase 4 (mobile shell) architecture review, d4cc718..HEAD

Verdict: sound structure; one HIGH, a few MEDIUM. Bundle is isolated (build:mobile + check:mobile-size: 93.8 KB gzip of 250, no xterm/CodeMirror). No import cycles; mobile imports desktop (api, i18n), never the reverse.

[HIGH] app/src/api.ts:994, 1132, 1145, 1160, 1166, 1172, 1208
Problem: configureApi only redirects `request()`. Seven other call sites still use the raw `DAEMON_URL` with no bearer header and no 401 hook, so any mobile screen using them (setupLogUrl, file, image, diff, spec file, terminal, liveSocket) will hit 127.0.0.1:7420 unauthenticated. The new config is a half-abstraction that is easy to bypass.
Fix: route those fetches through one `apiFetch(path, init)` helper that reads apiConfig (baseUrl, authHeaders, 401 hook), and build the URL helpers from `apiConfig.baseUrl`. Alternatively, document and lint that mobile screens may only use `request`-based api methods.

[MEDIUM] app/src/api.ts:896-907
Problem: configureApi mutates a module-level singleton; initAuth() runs as an import side effect in MobileApp.tsx:10. Ordering and test isolation depend on import order, and nothing resets the config between tests.
Fix: call initAuth() from main.tsx (the entry) before render, and export a `resetApi()` for tests.

[MEDIUM] app/src/mobile/* imports ../api and ../i18n
Problem: the phone bundle pulls in the whole 1270-line desktop api.ts (one `api` object, so no tree-shaking) and i18n's eager `import.meta.glob("./en/*.ts")`, which loads every desktop dictionary. The bundle is under budget, but the cost grows with every desktop feature and desktop types become the mobile contract.
Fix: when the budget tightens, split api.ts into core (`request`, config, errors) and per-domain modules, and make the i18n glob lazy or scoped. Until then, keep the size check in CI (it is not wired into `build`).

[MEDIUM] app/package.json (build script)
Problem: `check:mobile-size` is not part of `build` or CI, so the isolation guarantee is manual.
Fix: append it to `build` after `vite build -c vite.mobile.config.ts`.

[LOW] app/src/mobile/live.ts
Problem: duplicates the reconnect/backoff logic of src/live.ts, with a different auth transport. Acceptable (two callers, different semantics), but divergence risk.
Fix: leave; revisit if a third consumer appears.

[LOW] app/src/mobile/MobileApp.tsx:31-47
Problem: navigates (a side effect) during render and uses a `setTick` re-render hack to notice the new token. Auth state is not modelled.
Fix: hold `token` in a small store or state and derive the route guard from it; do redirects in an effect.

[LOW] app/src/mobile/auth.ts:57
Problem: any 401 clears the token, including a 401 from `api.pair` (wrong code) or a transient proxy 401.
Fix: skip onUnauthorized for the pair request, for example a `noAuth` flag on request.

[LOW] app/vite.mobile.config.ts
Problem: the `VITE_DELILAH_URL` fallback `http://127.0.0.1:7420` stays in the phone bundle through DAEMON_URL. It is harmless but leaks the desktop default.
Fix: no action unless the HIGH is fixed by routing everything through apiConfig.
