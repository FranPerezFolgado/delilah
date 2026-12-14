# WP-05 contract review (a60ec33): expires_at on GET /api/v1/inbox

## Findings

[RISK] include_expired history vs dismissal purge — inbox.rs:367 (purge_if_due uses live `collect`, include_expired=false) <-> list_query
Problem: purge_dismissals keeps only dismissals whose id is in the live list, so a dismissed notice that expires is purged from `dismissed`; with `?include_expired=1` it then reappears in the 7-day history as if not dismissed.
Fix: purge with `collect_at(.., include_expired=true)` ids (or keep dismissals for EXPIRED_WINDOW_DAYS), or accept and document. Also dismiss/clear/restore of an already-expired id go through live `collect` (inbox.rs:421,444) and will not find it; check that this is the intended 404/no-op.

[RISK] Paused item expiry — inbox.rs:640,665 <-> inbox_policy.rs life(): Paused = 24 h
Problem: `paused` is status-derived and `since = last_event(.., "limit-reached")`; it expires 24 h after the last event even while the task is still PausedByLimit (consistent with FR-015 / audit.md / data-model.md, so OK as designed). If last_event returns None, no expires_at and it never expires (silent fallback, matches "stable since only" rule).
Fix: none required; make sure the UI does not rely on the task still being paused to show the notice. Note it in docs.

[RISK] Contract example vs life() — contract says `kind: "merged"`; no such ItemKind exists. life() covers Paused, PrOpened, TurnDone (2d), ParentTaskLive/Ready (7d); FR-015 "merged" notices have no kind. Fix: correct the example (use pr-opened), and confirm "merged" is not a missing kind.

[RISK] TS InboxKind (app/src/api.ts:538) lacks "parent-task-live"/"parent-task-ready" which now carry expires_at (preexisting gap, not WP-05). Unknown kinds must render as plain notices (contract test noted; not in this commit).

[OK] Serialization: `Option<DateTime<Utc>>` + `skip_serializing_if` -> RFC 3339 `...Z`, omitted when None; unit test expires_at_is_omitted_when_none_and_parsed_when_present covers both. TS `expires_at?: string` (api.ts:720) agrees (absent, never null, so `?: string` is right).
[OK] Query: `include_expired` as Option<String>, only "1"|"true" enable; anything else (0, false, yes, empty) = default; no 400 on odd values. Default response unchanged except lapsed notices vanish (intended, FR-013). Old clients ignore the new field; no removed/renamed fields; dismiss/clear/restore routes unchanged.
[OK] Needs-you kinds never get expires_at (FR-012); Review and Autopilot have life None. Boundary: now >= at drops; window 7 d inclusive.
[OK] Callers: `list` kept as a wrapper (default query), so handoff.rs:1681,1687,1792 and the inbox.rs tests are unaffected; `collect` kept, delegates with include_expired=false, so purge (367), dismiss/clear (421,444) behave as before apart from expired notices now absent. Only api.rs:180 route changed to `list_query`.
[RISK, minor] Clients cannot tell which returned items are expired except by comparing expires_at to their clock (clock skew); no `expired` flag. Acceptable; mention in contract.

VERDICT: ⚠️ NEEDS CARE (no breaking change; two behavioural risks above)
