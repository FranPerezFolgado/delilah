## WP-03 — done
Tasks:    T006 ✓, T013 ✓
Files:    crates/delilah-daemon/src/auth/pairing.rs — in-memory `Pairings` (start/redeem), `Credential`, `RedeemOutcome {Paired, Invalid, RateLimited}`, `source_key()`, constant-time `ct_eq`, 11 unit tests
Tests:    code_is_six_digits_and_secret_is_long, code_and_secret_each_redeem_once, expires_after_five_minutes, no_open_pairing_is_invalid, dies_after_five_wrong_tries, four_wrong_tries_still_allow_the_right_one, new_pairing_replaces_the_open_one, per_source_limit_is_five_per_minute, global_limit_is_twenty_per_minute, source_key_prefers_login_then_forwarded_for, ct_eq_compares_whole_strings. `cargo test -p delilah-daemon auth::pairing`: pass; full `cargo test -p delilah-daemon`: see reply.
Notes:    Tests and code written in one pass (no separate observed RED run).
 - Time is injected as `now: Instant`; `start` returns `expires_in` (Duration), the API layer must compute the wall-clock `expires_at`.
 - Caller (WP wiring route) holds `Pairings` behind a Mutex and builds the key with `source_key(Tailscale-User-Login, X-Forwarded-For)`; HTTP mapping: Paired->200, Invalid->401, RateLimited->429.
 - Every redeem attempt (even successful) counts toward the limits; rate-limited attempts do not count as wrong tries. Requests with neither header share one "unknown" bucket (5/min) plus the global 20/min.
 - Code is a random 000000-999999 (zero padded); secret is 32 alphanumeric chars. No `subtle` dependency added; own constant-time compare.
