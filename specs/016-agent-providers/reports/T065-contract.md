# T065 final contract review (origin/main..HEAD)

Sources: contracts/http-api.md, cli.md; api.rs, run.rs, sessions.rs, session_api.rs, providers.rs; app/src/api.ts, NewTaskDialog.tsx; fixtures/agent-payloads.json.

[HIGH] POST /tasks and POST /runs drop `phase_agents` — app/src/components/NewTaskDialog.tsx:130,339,380 + api.ts:286,345 -> api.rs NewTask (api.rs:~385) / run.rs RunRequest
Problem: the UI sends `phase_agents` in the create and run bodies (and api.ts types it), but neither NewTask nor RunRequest has the field (only UpdateTask has it). Serde ignores it, so per-phase agents picked in the New Task dialog are silently lost; run.rs:503 even states phase_agents is "kept as is". Only the later PATCH from TaskHeader sets it.
Fix: add `phase_agents: Option<PhaseAgents>` to NewTask/RunRequest, store it in new_task()/run.rs (saving mode only, with the same validation each agent gets), and add a test; or stop sending it from the dialog and send a PATCH after create. Update http-api.md either way (it lists phase_agents only on PATCH).

[MEDIUM] "agent always present" holds only for GET task (TaskDto) and SessionView — api.rs:516
Problem: ~20 handlers return a raw `Json<Task>` (POST /tasks, /runs, start, actions, handoff, autopilot, phases, branching, PATCH...). Task skips `agent` when None, so a Claude task from these responses has no `agent`. api.ts types it optional and the contract only names GET, so no break, but the TS comment ("the daemon always sends it") overstates it.
Fix: serialise `agent` in Task itself (drop skip_serializing_if, or a custom Serialize shared with TaskDto), or soften the comment and make the client use `task.agent ?? "claude"`. Check the UI never reads `agent` from a mutation response without a fallback.

[MEDIUM] Contract fixture is tested on the TS side only — app/src/fixtures/agent-payloads.json used by app/src/api.test.ts:254
Problem: no Rust test deserialises or compares the fixture against TaskDto/SessionView, so the two sides can drift. Rust tests (task_payload_always_carries_agent, session_payload_agent_is_never_null) check shape on their own, not the fixture.
Fix: add a Rust test that serialises a matching Task/SessionView and compares it to the fixture JSON (or deserialises the fixture into Task).

[MEDIUM] Omitting `agent` stores None, not the default-agent preference — api.rs:732, run.rs:262 vs contract "absent: default-agent preference"
Problem: the preference is resolved at launch (providers::agent_for), so it works dynamically, but check_agent(None) skips the 409 `antigravity_not_allowed` / `agent_unavailable` check at create time when the default is Antigravity. The 409 comes later, on start.
Fix: run check_agent on the resolved agent (agent_for) in create/run, or document that the default is checked at start.

[LOW] Known open: unknown `agent` in POST /runs, /tasks, PATCH -> axum 422 (non-{error,reason} body) instead of 400. POST /tasks/{key}/agent and the preferences give 400 `unknown_agent`. Old clients are unaffected. Fix: a Json rejection mapper, or document it. The CLI is limited to claude|antigravity, so only raw HTTP callers see it.

[LOW] PATCH cannot clear `agent_model` / `phase_agents`, and `agent` may 409 before the backlog guard (carried from phase6-contract; undocumented, not a break).

[OK] Old-client compatibility: every new request field is `#[serde(default)]` Option; Task skips agent/phase_agents/agent_model when None; `/agents` and `/tasks/{key}/agent` are new routes; TS fields are optional.
[OK] SessionView: `agent` is never null (unwrap_or Claude); SessionRecord.agent is not serialized, so there is no duplicate key under flatten; TaskDto injects `agent` once (test counts the key).
[OK] POST /tasks/{key}/agent: returns `{session: "<id>"}`, matches api.ts `{ session: string }`; 400 `unknown_agent`, 409 busy/agent_unavailable/antigravity_not_allowed, rollback tested; Claude target is checked via check_switch_target.
[OK] `chat_only_agent` 409 in runtime_api.rs:107; preferences 400 on bad values.
[OK] CLI: `--agent/--agent-model` on new/run, `task agent`, `agents [--refresh]` are present (phase6-rereview) and match cli.md.

VERDICT: ⚠️ NEEDS CARE (one HIGH: phase_agents dropped on create/run)
