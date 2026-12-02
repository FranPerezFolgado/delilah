# Phase 6 security review (b3299e1..HEAD)

Verdict: no CRITICAL or HIGH findings.

## Opt-in gate (antigravity_not_allowed)
Single choke point: `run.rs` launch_session -> `providers::checked_agy_launch` (checks `allow_unattended` and the binary) is the only caller of `agy_launch` outside tests, and the only `TurnSession::new`. Every path that starts an Antigravity session (PATCH then run, POST run, change-agent, Jira import / proposals (agent None, so the default-agent pref can resolve to Antigravity), autopilot, phase_agents, recovery) goes through it, so the gate cannot be bypassed by those routes. Early 409s (`check_agent`, change_agent) are UX only. `AgyPrefs` has `deny_unknown_fields`, and an unreadable pref falls back to the default (false).

## Process spawning
- `extra_args` is never set outside tests (always empty). `signal_group` uses fixed signal strings ("INT"/"KILL") and an i32 pgid, with `pgid <= 0` rejected. Args are passed without a shell.
- `probe_version` uses env_clear + agent_env, a 2 s timeout, and kill_on_drop. The binary comes from daemon config / DELILAH_AGY_BIN, not from the request.

## Findings
[LOW] crates/delilah-agents/src/antigravity.rs:77-82
Problem: `agent_model` (API) and `effort` (pref) are free strings with no validation, passed as `--model <m>` / `--effort <e>`. A value starting with "-" could be read as a flag by agy. There is no shell injection, and callers are already trusted local API clients.
Fix: reject values that start with "-" or contain control chars, and limit their length, at the PATCH/POST/pref boundary.

[LOW] crates/delilah-daemon/src/sessions.rs (change_agent)
Problem: `set_agents` is persisted and the old session is killed before the new launch. If the launch fails, the task keeps the new agent and the old session stays closed (a robustness issue, not a gate bypass).
Fix: restore the previous agent on failure, or launch first.

[LOW] providers.rs (opt-in revocation)
Problem: turning `allow_unattended` off does not stop already-running Antigravity sessions. Only new launches are refused.
Fix: document it, or stop the live Antigravity sessions when the pref is turned off.

## Settings/permissions, logs
No secrets are logged in the new code. The tracing warnings print session ids only. The diff shows no changes to permission handling (formatting only). `/agents` exposes the agy path and version only in the `reason` text.
