# Phase 2 security review (018-mobile-ui, WP-01..06, 3f1da41..HEAD)

Verdict: no CRITICAL or HIGH findings. 2 MEDIUM, 3 LOW.

Checked and found sound:
- Classifier (api.rs guard ~L294-360): proxy marker (x-forwarded-for/-host, forwarded, tailscale-user-*) forces non-local; local needs loopback Host and no marker, then the old refusal() rules. Tailnet Host needs the switch on; Origin must match tailnet host (userinfo rejected); anything else 403. Daemon refuses non-loopback bind (config.rs:74).
- Tokens: 256-bit random, only SHA-256 stored, UNIQUE hash lookup (no timing issue at this entropy), revoked/expired filtered, touch guarded by revoked_at IS NULL, sliding 30d expiry.
- Class table: enforce is a route_layer + fallback; unknown routes and tokenless callers fail closed; /hooks/*, /logs, /devices*, file PUT, config are Dest. A test cross-checks router vs table.
- WS: token in Sec-WebSocket-Protocol only, delilah.v1 echoed (token never echoed), terminal read-only for any non-Local caller (fail closed), events/live ignore input.
- Logging: only uri and login are logged; tokens/bodies/codes are not.
- Pairing: 6-digit code + 32-char secret, ct_eq, 5 wrong tries kill the pairing, 5-min TTL, single use, per-source 5/min and global 20/min.

[MEDIUM] crates/delilah-daemon/src/api.rs:328 (and live.rs, events.rs, terminal.rs upgrades)
Problem: the token is checked only at the upgrade; an open events/live/terminal WebSocket keeps streaming after DELETE /devices/{id} or expiry.
Fix: have the socket loops subscribe to a revoke signal (or re-check the device every N seconds) and close on revoke.

[MEDIUM] crates/delilah-daemon/src/auth/class.rs (Answer rows: sessions/{id}/reply, messages, permissions/{ask}, asks/{id}/answer)
Problem: a paired device can send arbitrary prompts and approve permission asks, which is remote command execution through the agent; token theft equals that capability.
Fix: accepted by design if the spec says so; document it in decisions.md/auth docs, consider a per-device scope or confirmation for permission approvals.

[LOW] crates/delilah-daemon/src/auth/api.rs:~84 (source_key)
Problem: the rate-limit key comes from client-supplied Tailscale-User-Login / X-Forwarded-For, so per-source limiting can be dodged by rotating the header; only the global 20/min and the 5-wrong-try cap remain (guess odds still about 5e-6 per pairing).
Fix: key on the proxy's trusted value if it overwrites it, otherwise treat the global limit as the real control and say so.

[LOW] crates/delilah-daemon/src/auth/pairing.rs:~140
Problem: any tailnet host can burn the 5 wrong tries and kill the open pairing (DoS of pairing).
Fix: acceptable; optionally count wrong tries per source before the shared counter.

[LOW] crates/delilah-daemon/src/api.rs:~303
Problem: a request with no Host header counts as local (is_none_or); unreachable through a proxy (HTTP/1.1 needs Host, markers also apply) but worth documenting.
Fix: none required.

Note: Read-class GET /tasks/{key}/file, /tree and /image give a device read access to worktree files; confirm those handlers already reject path traversal (pre-existing code, not in this diff).
