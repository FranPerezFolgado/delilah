## WP-02 — done
Tasks:    T004 ✓, T005 ✓, T011 ✓, T012 ✓
Files:    crates/delilah-daemon/migrations/0028_devices.sql — new (next free number here was 0028; 016 may collide on another branch)
          crates/delilah-daemon/src/auth/devices.rs — DeviceStore (create/get/find_by_token/touch/revoke/list, `_at` variants for time), tests
Tests:    6 tests in auth::devices; `cargo test -p delilah-daemon auth::devices` pass; full `cargo test -p delilah-daemon` run (see reply)
Notes:    Token = `dlh_` + 64 hex chars; hash = hex SHA-256. touch slides expires_at +30d and is throttled in memory per device (1/min). Device struct omits token_hash. DeviceStore::new(pool) is not wired anywhere (no mod.rs/AppState change; out of scope). Tests written with the impl in the same pass (no separate RED run).
