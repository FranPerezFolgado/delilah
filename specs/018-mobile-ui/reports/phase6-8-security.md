# Security review, phases 6-8 (WP-11, WP-12, WP-13), f6c23ef..ec38ec6

Verdict: no CRITICAL or HIGH findings. 3 LOW.

## Checked and fine
- attachments.rs: type decided by magic bytes (png/jpg/webp/heic), client name and content type ignored; stored name is `<uuid>.<ext>` with a fixed extension, so no traversal or filename injection. 10 MB cap enforced twice (DefaultBodyLimit on the route plus explicit check before sniffing). The path comes from the store (`ws.path`), not from the request. `exclude_from_git` uses argv (no shell), fixed args. Class `Launch`: right for a device.
- base_branch / branches (branching.rs `checked_base`, projects.rs `list_branches`): the value must be exactly one of the project's listed branches (400 otherwise), and git-side `resolve_base` builds `refs/remotes/origin/<branch>` (a full ref path, so it can't be read as an option) after its own name validation. All git calls use `Command` argv, no shell. A subtask's parent branch wins over the request. Route class `Read` (lists names only).
- history.rs: no filesystem path involved; `key` is checked against the store, SQL is parameterised (`?` binds), `limit` clamped to 1..100, `before` is i64. Returns only kind and a 200-char summary built from a fixed list of short fields. Class `Read`.
- mac.rs: `caffeinate -i -w <own pid>` with fixed args, no user input reaches argv. The binary comes from `DELILAH_CAFFEINATE_BIN` in the daemon's own environment (not reachable by a device). `kill_on_drop`, output nulled. `GET /mac` is `Read`, `POST /mac/keep-awake` is `Answer` with `deny_unknown_fields`.
- Class table: every new route has a row; none is `Dest`. `/usage` response gained `agents` only (public rate-limit numbers).
- Conversation.tsx: react-markdown without rehype-raw (raw HTML is not rendered, test covers `<img onerror>`); `urlTransform` is identity but links are rendered only if `safeUrl` is http, https or mailto (control chars stripped, `//` and `\` blocked), with `rel="noopener noreferrer"`; images are replaced by their alt text (no tracking requests). Details.tsx PR link uses `p.url` from the daemon with the same rel.
- TerminalTab.tsx: client has `disableStdin` and sends nothing. More importantly the server enforces it: terminal.rs `read_only()` is true for any caller other than `Local` (and for no caller), so binary input frames and `resize` are dropped for devices. The `GET` class `Read` therefore does not grant input.

## Findings

[LOW] crates/delilah-daemon/src/attachments.rs:97
Problem: A device can upload up to 10 MB repeatedly to any task's workspace (no per-task count or total cap, no task-state check), so a paired phone could fill the Mac's disk.
Fix: Cap attachments per task (count or total bytes) and refuse uploads for finished tasks.

[LOW] crates/delilah-daemon/src/attachments.rs:99-104
Problem: `.delilah/attachments` lives in the agent-writable workspace; if it is a symlink the write follows it (content limited to image magic bytes, uuid name) and the same applies to the `info/exclude` write.
Fix: Create the directory and reject symlinked components (`symlink_metadata`), or open with O_NOFOLLOW; canonicalize and check the prefix is the workspace.

[LOW] crates/delilah-daemon/src/auth/class.rs:104
Problem: `POST /mac/keep-awake` is `Answer`, so any paired device can keep the Mac awake indefinitely (battery drain), while the spec describes it as phone-intended; acceptable if intended, but it is a device-reachable change to Mac state.
Fix: Confirm this is the intended class; optionally auto-expire keep-awake after a bound, or require `Launch`-level confirmation.
