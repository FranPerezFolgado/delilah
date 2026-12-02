## WP-08 — done
Tasks:    T026 ✓, T027 ✓, T028 ✓, T030 ✓, T031 ✓
Files:    crates/delilah-agents/src/antigravity.rs (new) — TurnLaunch, turn_command(l, prompt), parse_line, classify_failure (Crashed/Interrupted/Other), DEFAULT_DENY
          crates/delilah-agents/src/turns.rs — real TurnSession (new(launch, logs), take_events, conversation, send_prompt, stop, kill, has_exited, wait)
          crates/delilah-agents/src/runtime.rs — only the Turns stub test updated for the new constructor
          crates/delilah-agents/src/lib.rs — `pub mod antigravity`
          crates/delilah-agents/Cargo.toml — tokio feature "time" (no new dependency)
Tests:    parser over every fixture, command line, TurnSession with an inline sh fake (order, resume with --conversation, log tee, crash, deadline, linger after result, SIGINT stop, SIGKILL escalation, delta latency, kill/wait). cargo test -p delilah-agents: 177 pass; cargo test -p delilah-daemon: pass; clippy clean.
Notes:    - Fake is an inline shell script, not fake-agy (no cross-crate dep).
          - No `unsafe` allowed by workspace lints, so groups are signalled with `/bin/kill -SIG -- -pgid` (no libc).
          - API for WP-10/11: TurnLaunch{bin,cwd,conversation,model,effort,json_schema,turn_limit,deny,env,extra_args,stop_grace}; TurnLogs{stdout,stderr}; events via take_events() (unbounded mpsc of AgentEvent). Terminal event per turn is decided by the session: TurnEnded, TurnFailed{TimedOut} on deadline, {Interrupted} after stop/kill, else classify_failure. parse_line itself emits TurnEnded/TurnFailed from `result` lines.
          - CodeEdited is emitted right after ToolDone (not on ToolStarted) for tools whose name has a write/replace/sed/edit token.
          - After `result` the process gets 2s to exit, then the group is killed. wait() resolves only after kill() AND the turn process is reaped.
          - Text delta "\n" (DONE step) is forwarded like any delta.
          - TurnLaunch.deny defaults to DEFAULT_DENY (rm -rf, git push, sudo); caller may override.
