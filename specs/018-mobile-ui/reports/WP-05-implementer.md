## WP-05 — done
Tasks:    T007 ✓, T008 ✓, T009 ✓, T014 ✓, T015 ✓, T016 ✓, T017 ✓
Files:    crates/delilah-daemon/src/api.rs — `guard` is now a stateful classifier (proxy markers, local, tailnet+token, 401/403); route_layer + fallback wired; `ApiError::new` made pub(crate); tests
          .../auth/caller.rs — Caller, DeviceCaller (404 for local), MobileConfig, proxy-marker/host/origin/token helpers
          .../auth/class.rs — CLASSES table (one row per method), `enforce` route layer, `unmatched` fallback, router-walk tests
          .../state.rs — `devices: Arc<DeviceStore>`, mobile `watch` snapshot (default off), `mobile_config()` / `set_mobile_config()`
          .../events.rs, live.rs, terminal.rs — echo `delilah.v1`; terminal drops binary input and `resize` for non-Local callers; socket tests
Tests:    api: mobile_off_keeps_every_refusal_case, a_proxy_marker_makes_a_request_never_local, the_tailnet_host_needs_a_valid_device_token, a_foreign_origin_with_the_tailnet_host_is_refused, a_device_is_refused_what_is_destructive_or_unclassified, every_read_row_matches_a_real_route; class: the_walk_finds_the_routes, every_route_has_a_class_and_every_class_a_route, the_classes_follow_the_008_scope_table; caller: 3 unit tests; events/live/terminal: a_device_token_in_the_subprotocol_opens_the_socket, a_device_gets_the_subprotocol_and_its_messages_are_ignored, a_device_watches_but_cannot_type_or_resize, a_terminal_without_a_token_from_the_tailnet_is_a_401.
          `cargo test -p delilah-daemon`: 1204 + 8 passed, 0 failed. clippy: only a pre-existing warning in auth/devices.rs.
Notes:
- Tests and implementation were written in one pass, so there was no separate RED run; the router-walk is a source walk of `router()` in api.rs (axum cannot list routes), so it covers `.route(` calls in that fn only. WP-06/07 rows and routes must be added in api.rs `router()` or the walk needs extending.
- Behaviour change with mobile off: a request with a proxy marker is now 403 even with a loopback Host (R2 rule 0); other refusal() cases unchanged (existing guard tests + new golden test).
- Callers with no `Caller` extension (token-exempt remote requests: POST /api/v1/devices/pair, GET /m*) pass the guard without a token but the class layer lets them through only on a `Class::Exempt` row; none exist yet, so WP-06/07 must add `Exempt` rows (`("POST","/api/v1/devices/pair",Exempt)`, `/m` routes) — until then they are 403. Orphan check skips Exempt rows.
- Unmatched paths: local gets 404 as before, devices/no caller 403. Terminal treats a missing Caller as read-only.
- Class choices beyond the brief's examples (PATCH task, preview, PR open/merge, logs, file PUT, hooks = destructive; resume/phase/sessions open/import = launch) are my call; review.
- `cargo fmt` touched devices.rs/pairing.rs/lib.rs; reverted (out of scope).
- Device `touch` is called on each authenticated request (store throttles to once a minute).
