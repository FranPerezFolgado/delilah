## Re-review of 87321e4 (T045/T046)
- CLI flags/agents: RESOLVED. `--agent/--agent-model` on new/run (main.rs:415-424), `delilah agents [--refresh]` (main.rs:274,1538); e2e tests in tasks.rs added.
- change_agent D9 handoff: RESOLVED. Types /save-session, waits for turn end (timeout -> 409), new session gets lang::continue_from_notes prompt (+autopilot prepare_step note). Tests: saves_notes_and_starts_new_session, on_autopilot_keeps_the_step (sessions.rs:1164,1260). 10 change_agent tests pass.
- Rollback: RESOLVED in effect (compensating: forget new session, reopen old as primary, restore agent; test sessions.rs:1225). Not one DB transaction, and the old process is already killed, so the old session resumes only on reopen. Acceptable, MEDIUM at most.
- setTaskAgent type: RESOLVED (`{ session: string }`, api.ts:1075).
- cli.md contract: updated (uncommitted working-tree change, not part of the commit).
Remaining CRITICAL/HIGH: none.
VERDICT: COMPLIANT
