## WP-06 — done
Tasks:    T010 ✓, T018 ✓, T022 ✓
Files:    crates/delilah-daemon/src/auth/api.rs — handlers start_pairing/pair/list/revoke + 9 tests
          crates/delilah-daemon/src/api.rs — 4 routes registered
          crates/delilah-daemon/src/auth/class.rs — rows: pairing/list/revoke Dest, pair Exempt
          crates/delilah-daemon/src/state.rs — `pairings: Arc<Mutex<Pairings>>`
          docs/decisions.md (#112), docs/architecture.md (auth/ row), docs/status.md
Tests:    pairing_gives_code_qr_and_expiry, pairing_needs_mobile_on, redeem_by_code_then_the_token_works_and_the_code_is_spent, redeem_by_secret, redeem_rejects_bad_input_and_wrong_credentials, redeem_is_rate_limited_per_source, list_and_revoke_from_the_desktop, a_device_cannot_pair_list_or_revoke, the_redeem_body_is_not_logged. cargo test -p delilah-daemon: pass (1213 + 8).
Notes:    Tests and impl were written together (no separate RED run). Pairing returns 400 if mobile is off or tailnet host unset (qr_url needs the host); qr_url = https://<tailnet>/m/#pair=<secret>. lang accepts en|es (default en). name 1-80 chars. GET /devices/me not done (not in this WP).
