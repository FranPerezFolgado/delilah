## WP-23F — done
Tasks:    (a) task page shows login/timeout text ✓, (b) quota banner and Inbox item name the agent ✓
Files:
- app/src/App.tsx, app/src/agentFailure.ts (+ test) — root cause of (a): App passed the task page only inbox items with `ask`/`permission`; the login (question) and timeout (error) items have neither, so the page never saw them (WP-22F's unit test passed the item directly). New `tasksAsks` keeps those notices too.
- app/src/components/TaskView.tsx (+ test), app/src/i18n/en/legacy.ts — banner "{agent} llegó al límite de uso..." (agent = primary session's, else task's); ES and EN.
- crates/delilah-daemon/src/inbox.rs — the paused inbox item now has text "<Agent> reached its usage limit" / ES (primary session's agent, Claude if unset).
- crates/delilah-e2e/tests/antigravity.rs — quota scenario asserts the paused item text names Antigravity, not Claude.
Tests:    cargo test --workspace --features e2e pass; cargo fmt --check, clippy clean; app tsc + vitest run 1472 pass.
Notes:    The Inbox row sub-line for paused items now shows the daemon text (daemon language) instead of the "Pausada por límite" label.
