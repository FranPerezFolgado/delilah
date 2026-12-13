## Spec compliance — Phase 3 (US0b, WP-07 + WP-08, T023-T030)

Covered: T024-T030 and FR-070, FR-071, FR-001 (route only), US0b scenarios 1-2, 8 of 9 checked items.
- FR-070 ✓ one switch + tailnet name in one `MobileConfig` (crates/delilah-daemon/src/mobile.rs:29-68, 130-147); test `put_updates_the_snapshot_at_once_and_get_reads_it` (:285) shows host accepted and token enforced together (401 on, 403 off). Validation test :262.
- FR-071 / SC-002 ✓ off: `/m` 404 (mobile.rs:157, test :368), tailnet host 403 (:299). Saved state loaded at start (main.rs:68, test :338).
- US0b-2 ✓ `/m` same-origin, no token for static (class.rs Exempt), API still 401 (test :427). Cache-Control, SPA fallback, 503, traversal tests present (:393, :377, :432).
- Device callers 403 on GET/PUT /mobile (class Dest; test :350).
- T027 ✓ `mobile_dir_from` (config.rs:53) + routes (api.rs:253-258). T028 ✓ tauri resource (tauri.conf.json:43), sidecar env (app/src-tauri/src/daemon.rs, test), preview.sh. T029 ✓ Mobile.tsx + test + api.ts + en/mobile-settings.ts. T030 ✓ docs/usage.md, docs/status.md.
- T023 ✓ as allowed: recorded unverified (Tailscale stopped), marker list kept (research.md).

Missing: none.

Deviates:
- MEDIUM FR-072: spec says Settings show "whether the tailnet host has been seen". `last_remote_at` is the max `last_seen_at` of non-revoked paired devices (mobile.rs:100-108), so a request with the tailnet Host that is refused or has no token (e.g. first setup, before pairing, which is when the user needs this) is never shown. Mobile.tsx:83 shows "No remote request yet" in that case. Weak as a setup check.

Extra:
- LOW api.rs:253-269 and test removal: reformatting of the devices routes, and removal of the `("GET","/m/../api/v1/tasks")` case from the cors_tests list (api.rs ~2983). Unrequested, but consistent with `/m` now being a real route (traversal covered by `m_does_not_leave_the_folder`).
- LOW `/m` permanent redirect (301) to `/m/` (mobile.rs:150) not in spec; a cached 301 persists after the switch goes off (the redirect itself exposes nothing).

Untested:
- LOW Mobile.tsx blur-save path and error display (check Mobile.test.tsx covers; not verified in depth).
- LOW preview.sh DELILAH_MOBILE_DIR passthrough has no test (shell script).
- Out of this phase: FR-001's "mobile bundle not loaded on desktop" and FR-002..006 belong to later phases (mobile app not built yet).

Other: the i18n key set exists only for EN (the project's convention: Spanish source keys, `en/` the only translation dir; `coverage.test.ts` is present), so FR-004 appears met for this phase.

No CRITICAL or HIGH findings.

VERDICT: ⚠️ GAPS (one MEDIUM: FR-072 "tailnet host seen" indicator)
