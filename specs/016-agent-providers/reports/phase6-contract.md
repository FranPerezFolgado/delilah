# Phase 6 contract review (b3299e1..HEAD)

Sources: contracts/http-api.md, contracts/cli.md; api.rs, sessions.rs (change_agent), providers.rs, preferences.rs, run.rs; app/src/api.ts; delilah-cli main.rs.

[HIGH] CLI missing from contracts/cli.md — crates/delilah-cli/src/main.rs
Problem: only `delilah task agent` was added. `--agent` / `--agent-model` on `delilah new` / `delilah run` and `delilah agents [--refresh]` do not exist (no "agents" command, no agent flags in the file). Spec'd CLI cannot create an Antigravity task or list agent availability.
Fix: add the flags to the new/run args (pass `agent`, `agent_model` in the body) and an `agents` command printing agent/available/version/reason from GET /api/v1/agents.

[HIGH] POST /tasks/{key}/agent response shape — sessions.rs:change_agent (returns `{"session": "<id>"}`) <-> app/src/api.ts setTaskAgent (`{ session: Session }`)
Problem: daemon returns a string id; the TS type claims a Session object. The spec says "{session} (the new primary session)", ambiguous. The CLI reads it as a string. TaskHeader ignores the value today, so no runtime failure yet, but any `.session.id` use would break.
Fix: pick one. Cheapest: type it `{ session: string }` in api.ts and tighten the spec line.

[HIGH] change_agent is not atomic — sessions.rs:547-615
Problem: `set_agents` writes the task, the old primary is killed and closed, and the old primaries are demoted BEFORE launch_session. On launch failure only the new record is forgotten: the task keeps the new agent, the old session stays closed, and the task has no primary session. The 409 `busy` check also has a window between the check and the kill.
Fix: launch first or restore the agent and old session on failure; at least restore task.agent/agent_model. Also validate the Claude target (no availability check when switching to claude, so `agent_unavailable` is never returned for a missing claude).

[RISK] Error codes — verified OK
409 `agent_unavailable` / `antigravity_not_allowed` come from the shared providers::check_agent on POST /tasks, /runs, PATCH, and are duplicated in change_agent (same reasons and order). `busy` covers handoff Saving/Starting, background work, Working and ask/permission waiting. `chat_only_agent` is in runtime_api.rs:107. The same-agent request returns 400, as specified. Gap: `busy` text says working but does not distinguish the cases (fine for the spec).

[RISK] Invalid agent value — an unknown `agent` string (the CLI passes a free String) fails serde in axum's Json extractor as 422 with a non-`{error,reason}` body, not 400. For preferences it is 400. Fix: in the CLI use clap value_enum for claude|antigravity, or map the rejection.

[RISK] PATCH semantics — api.rs update_task: `agent_model` and `phase_agents` cannot be cleared (Option, not present-style double Option, unlike `model`). Switching to Antigravity with no model keeps the old model; switching to Claude clears it. `agent` with the same value is still validated (check_agent) and may 409 on an unchanged task. api.ts matches (no null). Acceptable but undocumented. check_agent also runs before the backlog guard, so a non-backlog task gets 409 agent_* instead of NotInBacklog first.

[OK] Backward compat for old clients: all new request fields are `#[serde(default)]` Options; the task payload always carries `agent` (test task_payload_always_carries_agent); `agent`/`agent_model`/`phase_agents` are skipped when absent. `/api/v1/agents` is a new route. GET /agents returns `[{agent, available, version?, reason?}]`, matching the AgentStatus type.
[OK] Preferences: default-agent and antigravity validate with 400 (unknown fields rejected). AntigravityPrefs in api.ts matches (allow_unattended, turn_limit_minutes, model?, effort?). DEFAULT turn_limit_minutes 120 in TS: confirm it equals the Rust AgyPrefs default.
[OK] RunRequest.agent is Option<Option<AgentKind>> in Rust; TS `agent?: AgentKind` never sends null (cannot clear to Claude via /runs, minor).

VERDICT: ⚠️ NEEDS CARE
