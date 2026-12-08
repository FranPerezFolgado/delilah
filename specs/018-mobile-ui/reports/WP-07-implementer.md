## WP-07 — done
Tasks:    T023 ✓ (recorded as unverified), T024 ✓, T025 ✓, T026 ✓, T027 ✓ (with a deviation, see Notes)
Files:    crates/delilah-daemon/src/mobile.rs (new) — validate(), load(), GET/PUT /api/v1/mobile (serve_command, last_remote_at), /m serving (404 off, 503 not built, ServeDir, SPA fallback, Cache-Control), tests
          crates/delilah-daemon/src/api.rs — routes /api/v1/mobile, /m, /m/, /m/{*path}; dropped the stale `GET /m/../api/v1/tasks` => 403 case (now a real route; traversal covered in mobile tests)
          crates/delilah-daemon/src/auth/class.rs — rows: GET/PUT /api/v1/mobile Dest; /m, /m/, /m/{*path} Exempt
          crates/delilah-daemon/src/config.rs — `mobile_dir_from()` (DELILAH_MOBILE_DIR) + test
          crates/delilah-daemon/src/state.rs — `mobile_dir()` / `set_mobile_dir()` (RwLock, initialised from env)
          crates/delilah-daemon/src/lib.rs — `pub mod mobile`; main.rs — `mobile::load(&app)` at startup
          specs/018-mobile-ui/research.md — T023 note under R2 rule 0
Tests:    mobile: validation_accepts_a_tailnet_name_and_refuses_the_rest, put_updates_the_snapshot_at_once_and_get_reads_it, put_rejects_invalid_input_and_keeps_the_old_value, the_saved_switch_is_loaded_at_startup, a_device_cannot_read_or_change_the_switch, mobile_off_is_a_404_for_m, a_missing_build_is_a_503, m_serves_the_app_without_a_token_with_the_right_caching, m_does_not_leave_the_folder; config: the_mobile_dir_comes_from_its_variable.
          `cargo test -p delilah-daemon`: 1223 + 8 passed, 0 failed; router-walk completeness tests green. clippy: no warnings in my files.
Notes:
- T023: `tailscale` is installed but "Tailscale is stopped", so nothing was faked; research.md says "unverified: no Tailscale available" and keeps the marker list.
- DEVIATION: `mobile_dir` is NOT a field of `Config`. `tests/parent_tasks.rs:111` builds `Config { .. }` by hand (no `..test_defaults()`), so a new field breaks that file, which is outside my allowed list. I kept it in `AppState` (initialised from the env via `config::mobile_dir_from`). If you prefer the field: add it to Config and `mobile_dir: None,` after line 123 of tests/parent_tasks.rs.
- Tests and impl were written together (no separate RED run).
- Tailnet name validation: lowercase, `*.ts.net` with at least 4 labels (`machine.tailnet.ts.net`), no scheme/port/path; empty allowed only while off. PUT is persisted (settings key `mobile`) before the snapshot swap; an invalid saved value is ignored at startup (mobile stays off).
- `/m` is served by routes in `router()` (needed for the class walk); `/m` redirects 308 to `/m/`. Cache: index/SPA fallback/other files `no-cache`; `/m/assets/*` `public, max-age=31536000, immutable`. SPA fallback only for paths whose last segment has no `.`; a missing asset is 404. tower-http ServeDir rejects `..` (tested incl. encoded). `serve_command` = `tailscale serve --bg <daemon port>`.
- Mobile off + tailnet Host on `/m/` is 403 by the guard (not 404); loopback caller gets 404.
- `last_remote_at` = max `last_seen_at` of the non-revoked devices (throttled to a minute by the store).
- `cargo fmt` reorders unrelated code (lib.rs, auth/*); I reverted those (only `pub mod mobile;` remains in lib.rs).
