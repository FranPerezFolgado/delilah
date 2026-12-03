# WP-18 final security review (T078), feature 018-mobile-ui

Scope: `git diff main...HEAD`, security-relevant files (auth/*, api.rs guard, mobile.rs, push/*,
passkey.rs, attachments.rs, mac.rs, history.rs, run.rs, terminal/live/events sockets, migrations
0028-0030, app/src/mobile/*, app/public/m/sw.js). Known items in progress.md "Open findings" not repeated.

Verdict: NOT ready to ship until the HIGH below is fixed (small fix).

## Findings

[HIGH] crates/delilah-daemon/src/inbox.rs:1029-1042 (reply), session_api.rs:119-148 (open / open_in_project), run.rs:1756 (Shell spawn)
Problem: a paired device (stolen token) gets arbitrary shell command execution on the Mac, bypassing the
"runs things on the Mac: desktop only" rule. Chain: (1) `POST /api/v1/tasks/{key}/sessions` or
`POST /api/v1/projects/{name}/sessions` with `{"kind":"shell"}` is class Launch, so a device may call it, and
`OpenSession.kind` accepts `Shell`; this spawns a real user shell PTY in the workspace. (2) `POST /api/v1/sessions/{id}/reply`
is class Answer and `inbox::reply` has no session-kind check: it calls `type_prompt` -> `Runtime::send_prompt`,
which writes the text plus `\r` into the PTY, so the shell runs it. `conversation::send` (`/messages`) does refuse
Shell sessions (conversation.rs:53), `reply` does not. This is stronger than the known MEDIUM "Answer routes can prompt
the agent": no agent, no permission prompt, no Claude guard hook, no read-only plan mode. The device-only terminal
socket being read-only (FR-052) does not help, because the input goes through `reply`.
Fix: (a) in `inbox::reply` (and any other `type_prompt` caller reachable by a device) refuse `SessionKind::Shell`
with 409, as `conversation::send` does; (b) in `open_for`, if the caller is `Caller::Device` refuse
`kind == Shell` (extract `Option<Extension<Caller>>` in `open` and `open_in_project`, as `start_run_http` does);
(c) add route-level tests: a device gets 4xx for opening a shell and for replying to a shell session.

[MEDIUM] crates/delilah-daemon/src/session_api.rs:134-141, 180-181 (read_only), auth/class.rs:~37
Problem: `POST /projects/{name}/sessions` is Launch and takes `read_only: false`, so a device opens a Claude session
that can edit the project's own checkout at once. `allow-edits` is destructive-config on purpose (a device must not
lift read-only), but this param lifts it in one call.
Fix: for a device caller force `read_only = true` in a project session (ignore the field), or refuse `read_only:false`.

[MEDIUM] auth/class.rs (Launch/Answer set) taken together, stolen token
Problem: combined effect of the known "Answer routes prompt the agent" item with Launch routes: `POST /runs` and
`POST /tasks` (free `prompt`, `notes`, `from_session`, `in_checkout`), `/sessions/{id}/messages`, permission approve
(`/sessions/{id}/permissions/{ask}`, `/asks/{id}/answer`), keep-awake and the attachments upload mean a stolen token is
equivalent to code execution as the user through an agent, plus a sliding 30-day expiry (`touch` renews while used),
a token in localStorage with no CSP (known), and a passkey lock that is UI-only (known). Revoke does not close open
sockets (known), so a revoked token keeps terminal scrollback and the event feed until the socket drops, which
(with the HIGH above removed) is the remaining exposure. No new code defect; the docs should say plainly that a paired
phone is as trusted as the desktop, and `docs/usage.md` should tell the user to revoke a lost phone first.
Fix: documentation, plus close sockets on revoke (already tracked) before treating the risk as accepted.

[LOW] crates/delilah-daemon/src/api.rs:~357 (local classification) and tailscale serve
Problem: "local" is `no proxy marker && (no Host || loopback Host)`. This is safe only because `tailscale serve`
always adds `X-Forwarded-For` / `Tailscale-User-*` and the daemon binds 127.0.0.1 (config.rs DEFAULT_ADDR, still
overridable by `DELILAH_ADDR`). A different proxy, `tailscale serve --tcp`, or a bind to 0.0.0.0 would make a remote
caller with `Host: localhost` and no marker "Local" with no token. HTTP/2 requests carry no `Host`, which also counts as local.
Fix: refuse a non-loopback peer address (`ConnectInfo<SocketAddr>`) as Local; document that `DELILAH_ADDR` must stay loopback
while mobile is on, or warn at start-up.

[LOW] app/public/m/sw.js:30-40 (API cache)
Problem: cached `/api/` GET responses are keyed by URL only; a response for one token stays readable offline after
unpair/other device on the same browser profile. (Known: cache not cleared on unpair.) Combined with the fact that Read
routes include `/tasks/{key}/file` and `/terminal` scrollback, the cache can hold workspace file contents on the phone.
Fix: do not cache `/file`, `/image`, `/terminal`, `/conversation` responses; clear caches on 401/unpair.

## Checked, no issue

- Guard order: proxy marker -> Host -> Origin (must equal tailnet host if present) -> token; unknown/no token 401;
  Host not tailnet and not loopback 403; mobile off makes the tailnet host unknown (403). Origin userinfo trick refused.
- Class table fails closed (unmatched routes 403 for non-local, every route has a row, test walks the router); destructive
  rows cover hooks, devices, mobile, preferences PUT, projects, PR merge, file PUT, logs, runtime, archive.
- Sockets: events/live ignore inbound frames; terminal input and resize dropped for anything but `Caller::Local`; token via
  subprotocol, server selects `delilah.v1` only (token is not echoed back).
- Tokens: 256-bit random, SHA-256 stored, revoked/expired filtered per request; pairing: 5 wrong tries, 5 min TTL, constant
  time compare, 429 limits, body not logged, `start_pairing` local only.
- Push: https + allowlisted hosts, port 443, no userinfo, key sizes bounded, VAPID key in the secrets store, payload encrypted.
- Passkey: ceremonies per device, spent on finish, TTL and cap; RP id from configured tailnet name, not from the request.
- Attachments: magic-byte sniff (png/jpeg/webp/heic), 10 MB limit via route-level DefaultBodyLimit, uuid names, no client path.
- Markdown on the phone: no raw HTML, images dropped, links through `safeUrl` (http, https, mailto only), `rel=noopener`.
- Keep-awake: fixed `caffeinate -i -w <daemon pid>` arguments, no user input.
- Run: `TaskKey::parse` validates the key; `base_branch` must be a listed branch; device launches are logged with the name.
- Migrations 0028-0030: only hashes, public passkey data, push endpoint data; no secrets.
