# Phase 9 contract review: WP-14 (d66f79e), server vs contracts/api.md

Scope: server only; WP-15 client not checked.

[OK] PUT /api/v1/push/subscription: crates/delilah-daemon/src/push/subscriptions.rs (put, SubscriptionBody) vs contracts/api.md:53
Body {endpoint, keys:{p256dh,auth}, kinds, quiet_from, quiet_to} -> 204. kinds fields default to true individually; quiet_* are Option (a missing key is fine); both-or-neither HH:MM enforced. Device-only through DeviceCaller (non-device gets 404, tested for digest). Class Answer in auth/class.rs.

[OK] DELETE /api/v1/push/subscription: subscriptions.rs delete: 204, idempotent.

[OK] GET /api/v1/push/vapid: subscriptions.rs vapid: {public_key}; class Read, as the contract says "(read)".

[OK] POST /api/v1/push/test: push/send.rs:221: 204; 409 with no subscription; 502 when the push service refuses. Sent whatever toggles/quiet hours say.

[OK] Push payload {title, tag, url, badge}: push/mod.rs:29 Payload (Serialize), built in send.rs:139 and :233. tag = inbox item id (test: "test"), url = /m/#/inbox/{id} (test: /m/#/inbox), badge = count of blocking items. No task content. The contract does not define the payload, so the client has to follow this shape.

[OK] 404/410 deletes the row: mod.rs:100 maps EndpointNotValid/EndpointNotFound to Gone; send.rs:111 deletes the row; tested (send.rs:421). Migration 0029 has ON DELETE CASCADE, and the sender joins on non-revoked, non-expired devices.

[OK] GET /api/v1/inbox/digest and POST /inbox/digest/seen: inbox.rs. {since, items:[{task,title,kind,outcome,at}]} matches contract field by field. seen -> 204. Device-only, tested. since falls back to the device's created_at. Uses devices.digest_seen_at from migration 0028.

[RISK] Invalid PUT body returns 422, not 400
Producer: subscriptions.rs put (ApiError::unprocessable). The contract lists no error code for this route; PUT /mobile uses 400 for invalid input.
Problem: A client that assumes 400 for validation errors will not match. Axum's own JSON rejection for a malformed body also gives 400 or 422, depending on the cause.
Fix: Document 422 in api.md (or switch to 400), and have WP-15 treat any 4xx as "invalid subscription".

[RISK] POST /push/test returns 409 for an expired subscription as well as for none
Producer: send.rs:248 (Delivery::Gone -> conflict). The contract says 409 only if no subscription.
Problem: The meaning widens. The row has also been deleted by then, so the client's state is stale. 409 is still a sensible code, and the client should handle it the same way.
Fix: Add "or the subscription expired (row removed)" to api.md; WP-15 should re-subscribe on 409.

[RISK] Quiet hours are evaluated in the daemon's local time
Producer: send.rs scan(now: NaiveTime) and in_quiet_hours. The contract says nothing about the time zone.
Problem: A phone in another time zone than the Mac reads quiet_from/quiet_to differently from the server.
Fix: Document "Mac local time" in api.md and the UI copy.

[RISK] Subscription settings cannot be read back
There is no GET for the stored kinds and quiet hours (the contract has none). The client must keep them locally or re-PUT the full body. A PUT replaces everything, so a partial update resets omitted kinds to true and the quiet hours to null.
Fix: Note the replace semantics in api.md; WP-15 must always send the full state.

No CRITICAL or HIGH findings.

VERDICT: ✅ COMPATIBLE (four documentation-level risks)
