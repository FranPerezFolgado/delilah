## WP-22F — done
Tasks:    1 preview.sh env ✓ (fake-agy --version left as is), 2 agy = chat ✓, 3 Change agent enabled when idle + chain lists both sessions ✓, 4 login/timeout i18n and task page ✓
Files:
- scripts/preview.sh, docs/development.md — DELILAH_AGY_BIN in the env whitelist; noted in docs.
- crates/delilah-daemon/src/session_api.rs — `runtime_name`: a live Turns runtime (agy) reported `pty`; now only a real terminal is pty. Root cause of the empty Terminal / "already in that mode".
- crates/delilah-daemon/src/sessions.rs — change_agent: the old session no longer closes; it steps aside (not primary, step NULL, attention cleared) so it stays listed with its agent and can be reopened; rollback restores its step. Tests updated.
- crates/delilah-e2e/tests/antigravity.rs — asserts agent/runtime/effective_runtime of the live agy session.
- app/src/history.ts, i18n/en/history.ts, components/TaskView.tsx — history lines and session rows name the task's agent (was always "Claude").
- app/src/components/TaskHeader.tsx (+i18n en) — Change agent only disabled when running or in a handoff, not when waiting for the user.
- app/src/agentFailure.ts (new), InboxView.tsx, TaskView.tsx — login/timeout texts are localised for question/error/waiting items (the daemon raises them as question/error, which the old check missed); the task page shows them instead of "finished its turn".
- Tests: TaskHeader, TaskView, InboxView, history tests.
Tests:    cargo test --workspace --features e2e: 1856 passed; npx tsc + vitest run: 1470 passed; cargo fmt --check, clippy: clean.
Notes:    fake-agy --version not changed (cosmetic, e2e risk). The e2e needs a fresh `cargo build -p delilah-daemon` (stale binary otherwise). Quota page body "Claude reached its usage limit" (TaskView) not touched. History labels use the task's current agent, so past events after a change are labelled with the new agent.
