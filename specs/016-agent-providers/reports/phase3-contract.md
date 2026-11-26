# Phase 3 contract review: API payloads vs contracts/http-api.md

Range 815a8d0..b1a6b37.

[OK] GET task payload (`agent`, `phase_agents?`, `agent_model?`) - api.rs:495-519 <-> app/src/api.ts Task
Problem: none. TaskDto serializes manually; `agent` is always inserted ("claude" for None), others skipped when None (core task.rs serde skip_serializing_if). A test checks the key appears once. AgentKind kebab-case gives "claude"/"antigravity", matching the TS union. PhaseAgents serialization matches the TS interface.
Fix: none.

[OK] GET session payload (`agent`) - session_api.rs SessionView <-> api.ts Session
Problem: none. SessionRecord.agent is `#[serde(skip)]`, so the flatten does not produce a duplicate key; SessionView.agent is never null. Tested.
Fix: none.

[RISK] TS `agent?` optional on Task/Session while the daemon always sends it - api.ts
Problem: harmless to old/new clients, but consumers must default it; with the spec saying "always present" a required field would be tighter. Optional is tolerant of older daemons, so this is a style choice.
Fix: optional; keep, or make it required once no older daemon is supported.

[RISK] Request-side and new endpoints not in this phase - contracts/http-api.md
Problem: NewTask `agent`/`agent_model`, PATCH fields, /preferences/default-agent, /preferences/antigravity, GET /agents, POST /tasks/{key}/agent, the 409 `chat_only_agent` and the `agent_unavailable` / `antigravity_not_allowed` / `busy` errors are absent from this diff (only payload output changed). Presumably later phases.
Fix: confirm they are scheduled; add contract tests (request and error shapes) when they land.

[OK] Other consumers: Task serde has `default`, so older stored/serialized Tasks still deserialize; no field removed or renamed; purely additive.

VERDICT: ✅ COMPATIBLE (0 critical, 0 high)
