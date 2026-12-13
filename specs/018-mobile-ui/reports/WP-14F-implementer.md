## WP-14F — done
Tasks:    1 SSRF allowlist ✓, 2 generic /push/test error ✓, 3 rate limit + parallel sender + 5 s timeout ✓
Files:
  crates/delilah-daemon/src/push/subscriptions.rs — `PUSH_HOSTS` allowlist (one const): fcm.googleapis.com, *.push.services.mozilla.com (+ apex), *.push.apple.com (+ apex), *.notify.windows.com; https only, port 443/default, no userinfo, parsed lowercased host; same 422. Tests: 127.1, localhost., nip.io, http, :8443, userinfo, uppercase, trailing dot, lookalike suffixes, each service accepted.
  crates/delilah-daemon/src/push/send.rs — /push/test: 429 within 10 s per device (counted only once a subscription exists); Failed -> generic 502 "the push service refused it" (detail already logged in `deliver`); notify_new delivers per item in JoinSet batches of 8. Tests: 429, no leak, parallel with a slow endpoint.
  crates/delilah-daemon/src/push/mod.rs — SEND_TIMEOUT 15 s -> 5 s; `last_test` map in PushState; test fixtures moved to allowed hosts.
Tests:    CARGO_INCREMENTAL=0 cargo test -p delilah-daemon: 1268 + 8 passed, 0 failed.
Notes:    Decision note for docs/decisions.md (orchestrator): push endpoints are an allowlist of real push-service hosts (not a hostname-text filter), so internal addresses/DNS-rebinding names can't be reached; add new browsers' services to `PUSH_HOSTS`. Test fixtures changed from push.example.com to fcm.googleapis.com. DNS resolving to a private IP on an allowed host is out of scope (hosts are third-party public).
