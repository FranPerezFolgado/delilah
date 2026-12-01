# T065 security review (origin/main..HEAD, code only)

Verdict: no CRITICAL or HIGH findings.

## Checked
- Spawn (antigravity.rs turn_command, turns.rs): no shell; prompt is the value of `-p`; env_clear + agent_env; `--sandbox` always, never `--dangerously-skip-permissions`; deny rules via `--settings`; `extra_args` empty outside tests; binary comes from daemon config / DELILAH_AGY_BIN, not requests.
- Process group: `process_group(0)`, `/bin/kill -SIG -- -pgid` with fixed signal strings and pgid > 0 guard; kill after stop grace and on timeout/linger.
- Opt-in gate: `allow_unattended` checked in providers::checked_agy_launch (single launch choke point) and at early 409s; pref struct rejects unknown fields; default false.
- Input validation: `validate_arg` (no leading "-", no whitespace/control) now applied to model/effort prefs (preferences.rs, providers.rs) and agent_model (api.rs:580, 853). Phase-6 LOW 1 is fixed.
- Logs: tracing warns print session/task ids only; no prompts or env logged.

## Findings
[LOW] crates/delilah-agents/src/turns.rs:286-290
Problem: the final `signal_group(pgid, "KILL")` runs after `child.wait()` has reaped the leader, so if the group is empty the pgid could in theory be reused by an unrelated process group (very small window).
Fix: only signal while a group member is known to exist, or accept the risk (same pattern as the pty path).

[LOW] crates/delilah-agents/src/turns.rs:76-82
Problem: raw agy stdout/stderr logs (may contain prompts, file contents, tokens echoed by tools) are created with default umask (usually 0644) in dirs created with default perms.
Fix: create with mode 0600 / dirs 0700 (OpenOptionsExt::mode), as for other session logs if those are restricted.

[LOW] (carried from phase 6, still open) providers.rs: turning `allow_unattended` off does not stop running Antigravity sessions; only new launches are refused. Fix: document, or stop live sessions.

[LOW] (carried, partly addressed) sessions.rs change_agent: sessions.rs:670-681 now logs restore attempts for failed new-agent sessions; confirm the previous agent is restored on launch failure.
