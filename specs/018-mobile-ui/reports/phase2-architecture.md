# Phase 1-2 architecture review (WP-01..06), range 3f1da41..HEAD

Verdict: sound shape, no CRITICAL or HIGH findings. Fail-closed design (route table + fallback + Caller extension) is coherent. Five MEDIUM and four LOW points below.

## MEDIUM

[MEDIUM] crates/delilah-daemon/src/api.rs:290-350 (guard, is_token_exempt, refusal)
Problem: the whole caller classifier (proxy marker, Host/Origin checks, token lookup, Caller insertion) lives in api.rs (3027 lines) while `auth/` exists for exactly this; auth::class and auth::api already import `crate::api::ApiError`, and api.rs imports auth, so the two modules depend on each other and the security core is split across both.
Fix: move `guard`, `forbidden`, `is_token_exempt`, `refusal`/APP_ORIGINS into `auth/guard.rs` (or caller.rs) exposing one `guard_layer(state, preview)`; api.rs only wires the layers. Move `ApiError` to a small `api_error.rs` so auth stops importing `api`.

[MEDIUM] crates/delilah-daemon/src/auth/class.rs:~215-260 (test registered_routes)
Problem: the completeness guarantee for a security table depends on text-scraping `include_str!("../api.rs")` for `.route(` between `pub fn router(` and `\n}\n`; routes added via `.merge`, `.nest`, a helper fn, a macro or another file silently escape the check, and any reformat can break it (only the >100 routes assertion guards it).
Fix: build routes from data, e.g. a single `ROUTES` table (method, path, class, handler) that api.rs iterates to register, or walk the real `Router` via a registration wrapper that records `(method, path)`. At minimum keep the sanity assertion plus a count equal to the `.route(` occurrences in the whole crate.

[MEDIUM] crates/delilah-daemon/src/auth/class.rs:38-160 vs api.rs:router
Problem: class lives apart from the route registration, so every new route is edited in two files and the only safety net is the scraping test; also `(method, pattern)` strings can drift from axum's MatchedPath (e.g. nested paths) with 403 as the only symptom.
Fix: same as above; one declaration site per route (handler plus class). Document in docs/architecture.md and docs/development.md the "new route => new row" rule.

[MEDIUM] crates/delilah-daemon/src/api.rs:332-340 (device.touch per request)
Problem: every authenticated remote request (including the polling mobile UI) does a SQLite write on the shared pool inside the guard; a hot path in the middleware couples request latency to store write contention with the desktop.
Fix: throttle `touch` (update only if last_used older than N seconds, held in memory in DeviceStore) or batch asynchronously.

[MEDIUM] crates/delilah-daemon/src/terminal.rs:40-60, events.rs, live.rs
Problem: read-only enforcement for devices is decided per handler (terminal passes `read_only`; events/live just never read inbound), so the invariant "a device cannot send input" is spread over three sockets and holds only by each handler's discipline; the route class allows `Read` for the terminal sockets.
Fix: one helper in `auth::caller` (`SocketMode::from(caller)`) used by all socket handlers, or a shared "drop inbound" pump; keep a test per socket (exists) and list the sockets in architecture.md.

## LOW

[LOW] crates/delilah-daemon/src/state.rs:93-99
Problem: `devices` is pub, `pairings` pub(crate), `mobile` private with accessor methods: three styles for the same feature; `set_mobile_config` has no non-test caller yet (phase 3), so the switch is dead in production until wired.
Fix: make fields consistent (private plus methods, or a single `auth: AuthState` struct holding devices, pairings, mobile); confirm the phase 3 setter exists before shipping.

[LOW] crates/delilah-daemon/src/auth/class.rs:171-190
Problem: `enforce` treats `Caller` absent and `Device` identically except via `is_device`; fine and fail closed, but `Class::Exempt` rows are excluded from the orphan check, so an Exempt row for a path with no handler (/m) is unverified.
Fix: add a test pinning the exempt rows to `is_token_exempt` so the two lists cannot diverge (they encode the same fact in two places: class table and `is_token_exempt`).

[LOW] crates/delilah-daemon/src/auth/api.rs
Problem: handlers live in `auth/api.rs` but the project's pattern is handlers in api.rs / api_*.rs (api_hierarchy) and feature modules (asks, hooks); acceptable, but name `auth::api` shadows `crate::api`.
Fix: rename to `auth/routes.rs` or `auth/handlers.rs`.

[LOW] crates/delilah-daemon/src/api.rs:345-350
Problem: a store error on token lookup returns 401, hiding a server fault from the client as an auth failure (logged as error, fine).
Fix: return 500/503 for `Err`, 401 only for `Ok(None)`.

## Consistent with existing patterns
Migration 0028 follows the numbered-migration rule; DeviceStore takes the pool like other stores; tests per behaviour; docs for architecture/decisions should be updated when WP docs land (check docs/architecture.md mentions auth/ and the class table).
