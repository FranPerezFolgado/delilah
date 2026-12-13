## WP-18F — done
Tasks:    1 ✓ (HIGH shell), 2 ✓ (MEDIUM read_only), 3 ✓ (LOW sw cache)
Files:
- crates/delilah-daemon/src/inbox.rs — `reply` refuses a Shell session with 409 (any caller); test `a_reply_to_a_shell_session_is_refused`
- crates/delilah-daemon/src/session_api.rs — `open`/`open_in_project` read `Option<Extension<Caller>>`; a device opening `kind: shell` gets 403 (before the task lookup); a device's Claude session is always read_only (allow-edits is desktop-only); tests for device shell refusal, local shell still opens, device read_only forced / local keeps choice
- app/public/m/sw.js — never caches /file, /terminal, /conversation API answers; `message` `clear-api-cache` deletes the API cache
- app/src/mobile/auth.ts — `clearToken` posts `clear-api-cache` to the controlling service worker
- app/src/mobile/auth.test.ts, sw.test.ts — tests for both
- specs/018-mobile-ui/contracts/api.md — documents the 403 / forced read-only / reply 409
Tests:    cargo test -p delilah-daemon: pass (1279 lib + 8). cd app: tsc, vitest run (1595), build:mobile: pass (one unrelated vitest failure under load on the first run; the rerun passed).
Notes:    The read_only force applies to device-opened Claude sessions in tasks too, not only projects (simpler, safer). The /reply refusal covers local callers too, mirroring conversation::send.
