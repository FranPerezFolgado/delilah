# Phase 5 Security Review — Agent Providers (016)

Diff range: `8ada087..b3299e1`
Review date: 2026-11-29
Reviewer: Claude Sonnet 4.6 (security mode)

---

## Verdict

**No critical or high findings.** Two medium findings and two low findings are
reported. The core security objectives for this phase (env isolation,
opt-in guard, sandbox flag, `--dangerously-skip-permissions` absence) are
correctly implemented.

Summary: 0 CRITICAL · 0 HIGH · 2 MEDIUM · 2 LOW

---

## Findings

---

### MEDIUM `crates/delilah-agents/src/turns.rs`:75–83

**Problem:** `signal_group` constructs the signal name by string interpolation
into a shell argument (`format!("-{sig}")`). Although all current call sites
pass only the literals `"INT"` and `"KILL"`, the function signature accepts any
`&str`. If a future call site passes a value that is not a pure signal name
(e.g., one containing a space or a flag like `9 --all`), the `/bin/kill`
invocation will misbehave. Because `/bin/kill` is not invoked through a shell
the risk is injection into `/bin/kill`'s own argument parser rather than a
shell, but the wrong signal could reach the wrong process group.

**Fix:** Restrict the type to an enum (`Signal { Int, Kill }`) or add an
`assert!`/panic at the top of `signal_group` that the value matches
`^[A-Z0-9]+$`. Either change closes the door permanently rather than relying
on discipline at call sites.

---

### MEDIUM `crates/delilah-agents/src/antigravity.rs`:100

**Problem:** `extra_args` is appended to the command line after `--sandbox` and
after `--settings` (the deny list). If agy honours the last `--settings` flag
when multiple are supplied, a future caller that populates `extra_args` with a
second `--settings` JSON blob could override the deny list or effectively add
`--dangerously-skip-permissions`. Right now `extra_args` is only used by the
test fake, so there is no live exploit path; but the field is `pub` on a `pub`
struct, which makes it reachable from outside the crate.

**Fix:** Either remove `extra_args` from the public API once the test fake no
longer needs it (use a separate test-only constructor), or document and enforce
(with a debug-assert) that the values must not begin with `--settings` or
`--dangerously-skip-permissions`.

---

### LOW `crates/delilah-daemon/src/agent_events.rs`:29–46

**Problem:** The conversation id written by `save_conversation` originates from
agy's stdout (the `SessionStarted` event). It is stored verbatim in the
settings table and later passed back to the process as `--conversation <id>`.
If a compromised or spoofed agy binary emits a crafted `conversation_id` (e.g.
containing a newline or a path component), it will be stored and echoed back on
the next turn. Because the value is passed via `Command::args` (not a shell),
there is no command injection, but a malicious id could confuse agy's own
argument parser or cause a session to resume the wrong conversation.

**Fix:** Validate the conversation id when it arrives from agy: reject values
that do not match the expected format (e.g., UUID or alphanumeric slug,
`^[A-Za-z0-9_-]{1,128}$`) and log a warning instead of storing them.

---

### LOW `crates/delilah-daemon/src/providers.rs`:97–102

**Problem:** The `model` and `effort` values written into `TurnLaunch` come
from the `agent_model` task field (set via the API by the user) and the
`pref:antigravity` settings key. Both are passed as `--model` / `--effort`
CLI arguments with no format validation beyond a whitespace-trim. An
arbitrarily long or specially crafted string will be forwarded to agy without
restriction. This is not a code-execution risk (tokio `Command::args` is
used), but it could cause unexpected agy behaviour or error messages that
leak internal state back to the user.

**Fix:** Add a length cap (e.g., 128 characters) and an allowlist regex
(printable ASCII, no control characters) when reading these fields from the
store before assigning them to `TurnLaunch`.

---

## Confirmed-safe items

| Concern | Location | Verdict |
|---|---|---|
| `--dangerously-skip-permissions` absent | `turn_command` | Never added; test asserts it |
| `--sandbox` always present | `turn_command` | Hardcoded; test asserts it |
| `allow_unattended` opt-in guard | `checked_agy_launch` | Returns `ApiError::unprocessable` when off; default is `false` |
| Env isolation (`env_clear`) | `turn_command` | `env_clear()` called; `ANTHROPIC_API_KEY` not in `KEPT_ENV`; test asserts it |
| Prompt sanitization | `run.rs`:123 | `sanitize_prompt` applied before `Spawned::send_first`; path unchanged for agy |
| Permission-answer guard (FR-021) | `permissions.rs`:326–331 | Skips card creation for agy sessions |
| agy binary path is not user-supplied | `config.agy_bin` | Read from daemon config / env at startup, not from API |
| `signal_group` pgid ≤ 0 guard | `turns.rs`:76 | Early return prevents signalling PID 0 (broadcast) |
| Interrupt recovery at restart | `sessions.rs` | Marks interrupted turns failed without re-running them |
| `DEFAULT_DENY` applied by default | `TurnLaunch::new` | Populated from the constant; empty deny skips `--settings` |
