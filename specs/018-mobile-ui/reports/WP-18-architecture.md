# WP-18 final architecture review (T078), feature 018-mobile-ui

Scope: `git diff main...HEAD` (173 files, +16.6k). Known items in progress.md "Open findings" not repeated.

Verdict: ship-able. No CRITICAL, no HIGH. Four MEDIUM, five LOW.

## Checked and fine

- Guard order: `guard` (layer, outermost) classifies Caller, then `class::enforce` (route_layer), then `unmatched` fallback (fail closed). Hook routes (`/hooks/claude*`) are Dest, so a device cannot post them. Sockets (events, live, terminal) share `WS_PROTOCOL` from `auth::caller`.
- Module layout: auth/, push/ (keys, subscriptions, send), passkey, attachments, history, mac, mobile are each cohesive and sit beside the existing flat handler modules, as the codebase already does. Each file is under 540 lines.
- Phone bundle: `check-mobile-size.mjs` enforces 250 KB gzip and no terminal/editor code. No desktop file imports `src/mobile`, and `src/mobile` imports only `api`, `i18n` and its own tree, so there is no cycle.
- Decision numbers: main's last decision is 110 (`git show main:docs/decisions.md`). The branch adds 111 (CI, already in its base), 112 to 115. No clash today. `docs/architecture.md` cites 112, 114, 115 and 110 correctly.

## Findings

[MEDIUM] docs/architecture.md (no `mac.rs` row), crates/delilah-daemon/src/mac.rs
Problem: `mac.rs` (keep-awake, spawns `caffeinate`, held in `AppState.mac`) is the one new daemon module with no row in architecture.md. The "Daemon modules" table is the stated map and `rg 'mac.rs'` finds nothing. Keep-awake is also a Mac side effect that any device can set (class.rs:104, known).
Fix: add a `mac.rs` row (what it spawns, `kill_on_drop`, the env override `caffeinate_from`, who may toggle it).

[MEDIUM] crates/delilah-daemon/src/auth/class.rs:238-240
Problem: Known "route test scrapes api.rs" is worse than recorded. The routes added by this feature are registered only in `api.rs::router()` (about 30 lines of `crate::auth::api::*`, `crate::mobile::*` and so on). The table is therefore a second hand-kept list of 120 routes. `include_str!("../api.rs")` ties the auth module to that file's formatting. Any route that moves to a sub-router (as `pr_api`, `autopilot::api` and `api_hierarchy` do) is invisible to the test while `unmatched` still fails closed. That is safe but opaque: a new route in a sub-router is 403 for devices, with no failing test to say why.
Fix: keep the table, but build the completeness check from the live router. Walk `Router` with a test-only route enumeration, or have a small `route!(method, path, class, handler)` helper in api.rs that registers and records at once. At minimum, make the scrape fail if it finds `.merge(` or `.nest(`.

[MEDIUM] app/src/mobile/live.ts vs app/src/live.ts
Problem: Two feed implementations with separate reconnect and backoff (500 ms to 5 s doubling in both) and separate topic fan-out. `live.ts` desktop is the module-level singleton `on/connect`. The mobile one is a factory with a context. The `Topic` list and the `resync` semantics are duplicated, so a new daemon topic must be added in two places. This is a drift risk, not a bug today. Merging them is more than one WP, so record it.
Fix: extract `app/src/feed.ts` (`createFeed({url, protocols, onState})`, with backoff, topic coalescing and `Topic`), and make both files thin wrappers (desktop: no protocols, mobile: subprotocol, stale state, resume rules).

[MEDIUM] docs/decisions.md (112 to 115) vs main on rebase
Problem: Main has no 111 to 115 yet, but the branch carries 111 (a decision outside this feature) and spec 016 is already merged with 110. If another branch lands a decision before this one, 111 to 115 will collide and the `decision 112/114/115` and `#112` references in architecture.md, usage.md, status.md, code comments (`caller.rs`, `class.rs`) and the specs will point at the wrong text.
Fix: at merge time re-run `git show main:docs/decisions.md | grep -n '^\*\*11'` and renumber with one search-and-replace over `docs/`, `crates/` and `specs/018-mobile-ui/`. Add this to the PR checklist.

[LOW] crates/delilah-daemon/src/state.rs (new fields)
Problem: AppState gained 8 fields, of which `mac`, `devices`, `mobile_dir` and `mobile` are `pub`/private-with-accessors and `push`, `passkeys`, `pairings` are `pub(crate)`. Visibility is not uniform, and `push_subscriptions()` builds a store per call while `devices` is a stored `Arc`. State is still a flat bag, but it is not yet unmanageable.
Fix: if one more subsystem is added, group the remote-access fields (`devices`, `pairings`, `mobile`, `passkeys`, `push`) into one `Remote` struct. For now, make visibility `pub(crate)` throughout and pick one pattern (stored store or per-call).

[LOW] crates/delilah-daemon/src/lib.rs:51-52
Problem: `mod passkey; mod push;` are private while `mac`, `mobile` and `auth` are `pub`. This is inconsistent, and the crate-wide use of `crate::api::ApiError` from 9 new modules (the known cycle) is now the main coupling.
Fix: move `ApiError` to `crate::error` (re-exported from `api` to keep paths). This removes the api to auth to api cycle in one mechanical commit, and the 9 `use crate::api::ApiError` lines go with it.

[LOW] app/src/i18n/en.ts:3 and the mobile entry
Problem: The phone bundle eagerly loads the whole `en/*.ts` glob, so it carries every desktop string (known). It stays under budget today (the check passes), but the margin is not reported anywhere.
Fix: have `check-mobile-size.mjs` print the number, and set an alert threshold (for example 80 percent of the limit).

[LOW] crates/delilah-daemon/src/mobile.rs
Problem: The module mixes two jobs: the settings API (`GET/PUT /mobile`) and a static file server for `/m`. Both change for different reasons (the server's headers, CSP and canonicalisation are already open findings).
Fix: split into `mobile.rs` (settings) and `mobile_static.rs` (serve) when the CSP findings are fixed.

[LOW] docs/status.md
Problem: The status entry lists the known limits, but the architecture-relevant ones (class table scrape, duplicate live feed, `ApiError` cycle) are only in progress.md, which is not read after merge.
Fix: add three lines under "known problems" in docs/status.md.
