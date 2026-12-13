# Phase 5 (WP-10 US1 Bandeja) contract review, 3794928..6910bcc

[OK] POST /api/v1/sessions/stop-all: producer crates/delilah-daemon/src/actions.rs:50-70, route api.rs:112, consumer app/src/api.ts:1161
Response `{stopped: usize}` matches `{ stopped: number }` and contracts/api.md:51 (`{stopped: n}`). No body, no query. No route clash: `/sessions/stop-all` has a different segment count than every `/sessions/{id}/...` route.

[OK] Permission class: auth/class.rs:122 `("POST", "/api/v1/sessions/stop-all", Answer)`. Consistent with the per-session stop (Answer, class.rs:121) and with contracts/api.md:46 ("Answer additions"). Devices may call it. The table-vs-router test (class.rs:285) covers the new row.

[RISK, LOW] stop-all semantics: actions.rs:57 reuses `conversation::stop`, which only rejects closed sessions (ensure_conversation). The Claude-only and Working filters are in stop_all itself, so Shell and Waiting are untouched (covered by the test; `cargo test -p delilah-daemon stop_all` passes). A session that stops between the check and the call is skipped and logged, not an error. Response is always 200, even when one or more stops failed (only `stopped` shows the count).
Fix (optional): add `failed` to the response if the phone needs to tell "nothing was working" from "all failed". The contract does not require it.

[RISK, LOW] contracts/api.md:51 still says "(ships in step 2)". It now ships in WP-10. Update the note.

[OK] app/src/api.test.ts covers the stopAll call. There is no daemon HTTP-level test of the 403/200 for a device token on this route, but the class table test plus the existing enforce tests cover it.

No CRITICAL or HIGH findings.
VERDICT: ✅ COMPATIBLE
