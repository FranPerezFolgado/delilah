# Progress — 018-mobile-ui

Branch: 018-mobile-ui · Base: 3f1da41 · Started: 2026-12-02
Mode: format=markdown commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | 1A | done | 1 | 917a3bd | |
| WP-02 | 2 | 2A | done | 1 | 7205648 | |
| WP-03 | 2 | 2A | done | 1 | c3c86a7 | |
| WP-04 | 2 | 2A | done | 1 | 2590243 | |
| WP-05 | 2 | 2B | done | 1 | 2d248df | |
| WP-06 | 2 | 2C | done | 1 | f0ee9f6 | decision 112 may clash with 016's at merge | |
| WP-07 | 3 | 3A | done | 1 | 892ed86 | T023 unverified (tailscale stopped); mobile_dir in AppState | |
| WP-08 | 3 | 3B | done | 1 | aa24704 | fix 08F d4cc718 | |
| WP-09 | 4 | 4A | done | 1 | 50e8a0d | fix 09F 3794928 | |
| WP-10 | 5 | 5A | done | 1 | 6910bcc | CSS 10F f6c23ef | |
| WP-11 | 6 | 6A | done | 1 | 51bd113 | |
| WP-12 | 7 | 7A | done | 1 | 6b0c189 | |
| WP-13 | 8 | 8A | done | 1 | ec38ec6 | fix 13F 55d8d2e | |
| WP-14 | 9 | 9A | done | 1 | d66f79e | fix 14F 3789030 | |
| WP-15 | 9 | 9B | done | 1 | a75bb45 | |
| WP-16 | 9 | 9C | done | 1 | 7f5c7d0 | |
| WP-17 | 10 | 10A | done | 2 | 8df13b6 | |
| WP-18 | 10 | 10B | done | 0 | | |

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 2 | security | MEDIUM | Open sockets keep streaming after revoke/expiry (token checked only at upgrade) | api.rs, events.rs, live.rs, terminal.rs |
| 2 | security | MEDIUM | Answer-class routes let a device prompt the agent / approve permissions: by design, document it | auth/class.rs |
| 2 | security | LOW | Pairing rate-limit source key from client headers; any tailnet host can burn the 5 tries; no Host header counts as local | auth/api.rs, pairing.rs, api.rs |
| 2 | architecture | MEDIUM | guard lives in api.rs (api<->auth cycle on ApiError); route completeness test scrapes api.rs; class table apart from routes; socket read-only decided per handler | api.rs, auth/class.rs, sockets |
| 2 | architecture | LOW | AppState field visibility, duplicated exempt list, `auth::api` name, store error → 401 | various |
| 2 | contract/spec | LOW | device name max 80 vs 60 in data-model; lang default en vs column 'es'; GET /devices/me in contract has no route; no test for "redeem body never logged" | auth/api.rs |
| 3 | spec | MEDIUM | FR-072: last_remote_at only reflects paired devices' last_seen, so "No remote request yet" shows during setup before pairing | mobile.rs:100, Mobile.tsx:83 |
| 3 | spec | LOW | extra /m 301 redirect; preview.sh passthrough untested | mobile.rs:150 |
| 3 | security | LOW | /m responses lack nosniff, CSP, frame-ancestors, Referrer-Policy; mobile dir not canonicalised (symlinks) | mobile.rs:189, :160 |
| 4 | security | MEDIUM | No CSP / Referrer-Policy / no-store on /m while token sits in localStorage | auth.ts:12, mobile.html, mobile.rs |
| 4 | security | LOW | any 401 (incl. failed pairing) clears stored token; skip onUnauthorized for /devices/pair; WS subprotocol header must not be logged; link previews could consume the QR secret | api.ts:912, live.ts:50, auth.ts:44 |
| 4 | architecture | MEDIUM/LOW | api.ts pulled whole into phone bundle with eager i18n glob; live.ts duplicates reconnect logic of src/live.ts; MobileApp navigates during render | api.ts, live.ts, MobileApp.tsx |
| 4 | spec | LOW | FR-015 stale-disables-actions: only mechanism so far, recheck in US1-US4 screens | live.ts |
| 5 | spec | LOW | no route-level test for stop-all; stop-all count can differ client vs server; PermissionCard gives no hint when buttons disabled (stale) | actions.rs, PermissionCard.tsx |
| 5 | contract | LOW | stop-all always 200 even if some stops fail (no `failed` count); contracts/api.md:51 still says "ships in step 2" | actions.rs:50, contracts/api.md:51 |
| 6-7 | impl | MEDIUM | Backlog does not persist base_branch (POST /tasks validates only; "Guardar en backlog" doesn't send it); agents list absent on this branch (Claude-only fallback; spec 016 on main) | tasks api, New.tsx |
| 6-8 | security | LOW | attachments: no per-task upload cap (disk fill by a paired device); symlinked .delilah/attachments in agent-writable workspace is followed; any paired device can set keep-awake indefinitely (confirm intended) | attachments.rs:97,99-104, class.rs:104 |
| 6-8 | spec | MEDIUM | FR-012 composer has no attach in Conversation.tsx (T049 doesn't list it) | Conversation.tsx |
| 6-8 | spec | MEDIUM | New.tsx sends `agent` to /runs; RunRequest has no such field (ignored; Claude-only for now) | New.tsx, run.rs |
| 6-8 | spec | LOW | phase-change sheet only offered for non-queued, non-done tasks | Task.tsx |
| 9 | migration | LOW | revoke is soft delete so cascade never fires (harmless); subscriptions get() filters in Rust; corrupt `kinds` JSON silently = all on | 0029:4, subscriptions.rs:93,178 |
| 9 | contract | LOW | contract doc silent on: 422 for invalid PUT body; /push/test 409 also for expired subscription; quiet hours use daemon local time; no GET for push settings (PUT replaces all) | contracts/api.md |
| 9 | decision | NOTE | Push endpoints are allowlisted push-service hosts only (decision to record in docs/decisions.md in WP-17); VAPID sub is mailto:delilah@example.com (Apple may reject) | push/subscriptions.rs |
| 9 | security | LOW | push subscriptions stored before the allowlist fix aren't re-validated on send; sw inboxUrl could force /m/#/inbox prefix; API cache not cleared on unpair | send.rs, sw.js |
| 9b | migration | MEDIUM | passkey register_start sends excludeCredentials so the phone refuses to re-register (FR-051 "replace") | passkey.rs:130-133 |
| 9b | migration | LOW | data-model.md omits PK on device_id; contract lacks 409/400; corrupt credential = "no passkey"; counter update can race re-registration | data-model.md, passkey.rs |
| 9b | security | MEDIUM | Lock.tsx:164 any 409 permanently drops the lock (mobile off, restart, expired ceremony, junk finish by token holder) | Lock.tsx:164 |
| 9b | security | MEDIUM | passkey register_finish replaces an existing passkey without an assertion (token holder can lock owner out of the UI lock; not an access bypass) | passkey.rs:141 |
| 9b | security | LOW | lock is UI-only (disclosed; copy "asked on opening" slightly over-promises); counter update not atomic; Cargo.lock adds 65 crates + 17 duplicate versions: run `cargo audit` | Lock.tsx, Cargo.lock |
| 18 | architecture | MEDIUM | mac.rs has no row in docs/architecture.md | docs/architecture.md |
| 18 | architecture | MEDIUM | route completeness test uses include_str!(api.rs): blind to sub-routers; build the list from the live router | auth/class.rs:240 |
| 18 | architecture | MEDIUM | app/src/mobile/live.ts duplicates backoff/topic handling of app/src/live.ts | app/src/mobile/live.ts |
| 18 | architecture | LOW | api<->auth cycle (move ApiError to crate::error); mixed AppState visibility; mobile.rs does settings + static serving; decisions 111-115 may clash after a rebase onto main | various |
| 18 | security | MEDIUM | stolen token + Launch/Answer routes is equivalent to running an agent as the user; sockets outlive a revoke; say it plainly in docs | docs, ws |
| 18 | security | LOW | local classification relies on no proxy marker + loopback Host; also check peer address | api.rs ~357 |
