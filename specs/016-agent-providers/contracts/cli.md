# CLI changes (`delilah`)

- `delilah new …` / `delilah run …`: `--agent claude|antigravity`, `--agent-model <name>`.
- `delilah task agent <key> <claude|antigravity> [--model m]` → `POST /tasks/{key}/agent`.
- `delilah agents [--refresh]` → table of agent, available, version, reason.
Without the flags, behaviour is unchanged (default agent from Settings, then Claude).
`--agent` accepts only `claude` or `antigravity` (the CLI refuses anything else); the daemon answers 400 `unknown_agent` for other values on `POST /tasks/{key}/agent`.
