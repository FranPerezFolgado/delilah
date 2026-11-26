# CLI changes (`delilah`)

- `delilah new …` / `delilah run …`: `--agent claude|antigravity`, `--agent-model <name>`.
- `delilah task agent <key> <claude|antigravity> [--model m]` → `POST /tasks/{key}/agent`.
- `delilah agents [--refresh]` → table of agent, available, version, reason.
Without the flags, behaviour is unchanged (default agent from Settings, then Claude).
