# HTTP API changes (daemon `api.rs` ↔ `app/src/api.ts`)

All additive. Old clients ignore the new fields; omitting them means today's behaviour.

## Changed
- `POST /api/v1/tasks`, `POST /api/v1/runs` (`NewTask`): optional `agent: "claude"|"antigravity"`, `agent_model: string`, `phase_agents: {plan?, implement?, review?}` (each `"claude"|"antigravity"`; kept only when the task ends up in saving mode, silently ignored otherwise; each named agent gets the same checks as `agent`). An omitted `agent` is resolved to the default-agent preference before the check, so a default of Antigravity gives the 409 at creation too. 409 `agent_unavailable` when its CLI is missing; 409 `antigravity_not_allowed` when the opt-in is off.
- `PATCH /api/v1/tasks/{key}` (backlog): optional `agent`, `agent_model`, `phase_agents` (its agents are checked like `agent`).
- `GET` task and session payloads: `agent` (always present, `"claude"` for NULL), `phase_agents?`, `agent_model?`.
- `PUT /api/v1/preferences/default-agent`: body `"claude"|"antigravity"`. `PUT /api/v1/preferences/antigravity`: body as data-model.md; 400 on bad values.
- `POST /api/v1/sessions/{id}/runtime` (`terminal`): 409 `chat_only_agent` for Antigravity sessions.

## New
- `GET /api/v1/agents[?refresh=1]` → `[{agent, available, version?, reason?}]`.
- `POST /api/v1/tasks/{key}/agent` body `{agent, model?}` → 202 `{"session": "<id>"}`, the id (a string) of the new primary session.
  409 `busy` (working, ask waiting, background work, handoff mid-stage), 409 `agent_unavailable`,
  409 `antigravity_not_allowed`, 400 when the agent is already the task's, is not `claude`/`antigravity` (reason `unknown_agent`) or `model` starts with `-` or has spaces.
  Types the save-notes command, waits for the turn to end, stops the session and starts the new one with a "continue from your notes" prompt; if the new session cannot start the task keeps its agent, model and old session, and the error is returned.
