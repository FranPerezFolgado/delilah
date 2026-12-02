# Quickstart: trying agent providers

Never use the installed daemon (7420). Use a preview of this worktree.

```bash
cargo build -p delilah-daemon -p delilah-cli
scripts/preview.sh --fresh           # prints UI http://localhost:150N and API http://127.0.0.1:750N
export DELILAH_URL=http://127.0.0.1:750N
target/debug/delilah agents --refresh # claude ✓, antigravity ✓ 1.5.18 (or "not found")
```

1. **Claude parity**: create a task without `--agent` → the session runs exactly as before; `cargo test --workspace` and the e2e suite pass.
2. **Antigravity opt-in**: Settings → Antigravity → turn on "Allow Antigravity to run without asking".
3. **Chat task with Antigravity**: `delilah new --agent antigravity …` on a fixture project; watch the live text and steps in the conversation view; Stop cancels it.
4. **Autopilot**: on a phased fixture project with saving mode and autopilot, reach a draft PR (fake `agy` in e2e: `DELILAH_AGY_BIN=<fake>`).
5. **Change agent**: on an idle task, header → Change agent → Antigravity; the old session ends after its save-notes turn, and a new one carries on from the notes.
6. **Failure states**: run with the fake `agy` scenarios `login`, `quota`, `hang`, `crash`, and check the Inbox items and states.
