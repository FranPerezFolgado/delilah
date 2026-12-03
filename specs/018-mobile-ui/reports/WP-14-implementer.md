## WP-14 — done
Tasks:    T066 ✓, T067 ✓, T068 ✓, T069 ✓
Files:    crates/delilah-daemon/Cargo.toml — `web-push` 0.11 (default-features off, `hyper-client`, so no curl/isahc) + `ct-codecs` 1 (already in tree via web-push; base64url for keys); Cargo.lock
          migrations/0029_push_subscriptions.sql — new table (devices.digest_seen_at already existed in 0028)
          src/push/{mod,keys,subscriptions,send}.rs — new: VAPID key (private key in Secrets/Keychain, public derived), store + PUT/DELETE subscription + GET vapid, sender + POST /push/test, `Deliver` trait (real = hyper client, fake in tests)
          src/inbox.rs — `pending()` (list minus dismissed), `InboxItem::new` pub(crate), GET /inbox/digest, POST /inbox/digest/seen
          src/api.rs — 6 routes + `push::spawn` at the top of `router()`; src/auth/class.rs — 6 rows; src/lib.rs — `mod push;`; src/state.rs — `push` field + `push_subscriptions()`
Tests:    keys (3), subscriptions (5), send (8: quiet hours, titles, kinds, push once/no content, before-subscription silent, toggles+quiet, 404/410 delete + revoked, failed keeps row), mod (message built encrypted+signed; 5 route tests incl. test push 409/204 and dead sub), inbox::digest (3). `CARGO_INCREMENTAL=0 cargo test -p delilah-daemon`: 1265 + 8 passed, 0 failed. Router-walk tests pass.
Notes:
- Disk was full (rustc "No space left on device"); I deleted target/debug/incremental. Tests ran with CARGO_INCREMENTAL=0.
- Hook point: main.rs is not allowed, so the sender is spawned from `api::router` (once per AppState, only in a runtime, never under cfg(test)). It follows `Events` Topic::Inbox/Resync, re-reads the inbox (`inbox::pending`) and pushes items whose id was not seen before. Seen set is primed when a subscription is PUT and cleared when there are no subscriptions, so old items never push.
- Mapping to the 5 kinds (my call): Permission; Question (with ask.proposal = plan); Error/Failed/PrFailed = failed; Review/SuggestReview = done. Waiting, TurnDone, PrOpened etc. do not push. Badge = count of blocking inbox items.
- Payload `{title, tag, url, badge}`; title has the task key only (per research R10), tag = inbox item id, url = `/m/#/inbox/<item id>` unencoded (ids hold ':'; WP-15 must decode).
- Security: PUT subscription accepts only public https hosts (no IP literals, localhost, dotless or .local/.internal/.lan) since the daemon POSTs there; keys length-capped; push send has a 15 s timeout. A VAPID `sub` of mailto:delilah@example.com is used; Apple may be picky, not verifiable here.
- No real push service or Keychain was touched; real `Real` deliverer only covered through `build_message` (offline).
- Test push on a Failed delivery returns 502; on 404/410 deletes the row and returns 409.
- Pre-existing warning in run.rs:2582 (unused must_use), not mine.
