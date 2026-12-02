# Research: Agent providers

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Date**: 2026-11-26

Part 1 is what the planning probe observed on `agy` 1.5.18 (macOS, logged in). It
answers the parts of US2 that the design depends on; the investigation task (US2)
completes it and writes the final findings to `docs/archive/spikes/`.
Part 2 is the design decisions.

## Part 1 — `agy` 1.5.18 observed headless (planning probe)

Commands run in an empty scratch folder with `agy -p "<prompt>" --output-format stream-json`.

### (a) Events: observed

One JSON object per line, tagged by `event`:

```jsonc
{"event":"init","conversation_id":"<uuid>","init":{"cwd":"…","tools":[…],"permission_mode":"request-review"}}
{"event":"step_update","step_update":{"conversation_id":"…","step_index":0,"state":"DONE","step_type":"user_input"}}
{"event":"step_update","step_update":{…,"step_index":1,"state":"DONE","step_type":"error_message","duration_seconds":0}}
{"event":"step_update","step_update":{…,"step_index":3,"state":"ACTIVE","step_type":"tool","tool_name":"write_file",
   "tool_info":{"name":"write_file","parameters":{"Path":"…/hello.txt"}}}}
{"event":"step_update","step_update":{…,"step_index":3,"state":"DONE","step_type":"tool","tool_name":"write_file","duration_seconds":0.04,"tool_info":{…}}}
{"event":"step_update","step_update":{…,"step_index":4,"state":"ACTIVE","step_type":"agent_response","text_delta":"Created ["}}
{"event":"step_update","step_update":{…,"step_index":4,"state":"DONE","step_type":"agent_response","text_delta":"…\n",
   "usage":{"input_tokens":2214,"output_tokens":87,"thinking_tokens":0,"cache_read_tokens":8238,"total_tokens":2301}}}
{"event":"result","result":{"conversation_id":"…","status":"SUCCESS","response":"…","duration_seconds":14.05,"num_turns":1,"usage":{…}}}
```

- A step is identified by `step_index`. It goes `ACTIVE` → `DONE`. Text comes as `text_delta` on `agent_response` steps.
- Tool steps carry `tool_name` and `tool_info.parameters`, but no tool output in the stream.
- Tool names are agy's own: `write_file`, `replace_file_content`, `multi_replace_file_content`, `sed_file`, `run_command`, `view_file`, `grep_search`, `find_by_name`, `list_dir`, `ask_question`, `ask_permission`, `invoke_subagent`, `manage_task`, `finish`, `search_web`, `read_url_content`, browser tools.
- An `error_message` step with no text showed up in two runs, and both turns still succeeded. It must not be treated as a failure on its own.
- There are no usage-window (five-hour/weekly) events. Usage is tokens only.

### (b) Turns and resume: per-process turns work

`agy -p "<text>" --conversation <id>` continues the conversation (the second turn remembered the first, `num_turns: 2`). A long-lived process (`--input-format stream-json`) exists but was not tried; the investigation task tries it.

### (c) Permissions: headless agy does not ask (design-changing)

- The default mode reports `permission_mode: "request-review"` (log: `toolPermission=request-review`, `permissions=<nil>`). Even so, `write_file` and `run_command touch ran.txt` both **ran without any approval request** in print mode.
- `--mode plan` blocked the edit: the agent wrote a plan into `~/.gemini/antigravity-cli/brain/<id>/plan.md` instead of touching the folder.
- `--sandbox` ("terminal restrictions") **did not confine writes**: `touch /tmp/…` outside the working folder succeeded. Its restrictions (network? binaries? `trusted_escape` lists "escapable binaries") are unknown.
- Settings has a `permissionOverrides` key (example in agy's builtin skills: `["command(npm test)"]`). `--settings` takes a per-session JSON object and never saves it.
- Consequence: FR-009's premise ("off by default" means agy asks) does not hold for print mode. See decision D6.

### Still open

Nothing. The investigation task (US2) answered (a) to (g) on `agy` 1.5.18; the findings
and what could not be observed (no logged-in profile on the spike machine) are in
[docs/archive/spikes/2026-11-26-antigravity-headless.md](../../docs/archive/spikes/2026-11-26-antigravity-headless.md).
Corrections to this part: `permissionOverrides` is a `PreToolUse` hook output field, not
a settings key; `--settings` accepts `permissions` (`allow`/`deny`/`ask`), `toolPermission`
and `agentMode`, but not `hooks`.

## Part 2 — Decisions

### D1. Keep the Claude paths intact; add a provider seam in front of them
- **Decision**: add `AgentKind` (Claude | Antigravity) and per-agent capabilities. `spawn_session`, model resolution and prompts branch on `AgentKind`. Claude keeps today's `claude.rs` builders, hooks and stream parser untouched, and Antigravity's command line, parser and failure rules live in `antigravity.rs`. There is no shared `Provider` trait until a third agent needs one (architecture review).
- **Rationale**: FR-003/SC-001 parity is the highest risk. Rewriting the Claude hook and stream paths onto a new event model would touch everything US1 protects, for no user gain.
- **Alternatives**: (1) a full `AgentAdapter` trait with every Claude path ported to it, as in vision.md. Rejected for now: large regression surface, and only two providers exist. (2) `if agent == Antigravity` scattered across call sites. Rejected: Codex would multiply it.

### D2. The common event model is the existing `Signal`, plus a neutral `AgentEvent` for the stream
- **Decision**: the daemon's state machine already takes `claude::Signal` through `hooks::apply_signal` (hooks.rs:72), the one sink both hooks and the Claude stream use. The plan moves `Signal` into a neutral module `delilah_agents::events` (re-exported from `claude` so existing code compiles) and adds `AgentEvent`: SessionStarted{conversation}, TurnStarted, TextDelta, ToolStarted{name,input}, ToolDone, CodeEdited, PermissionRequested, QuestionAsked, Background{started|ended}, Usage{tokens}, LimitHit{resets_at}, TurnEnded, TurnFailed{reason}. Antigravity's parser emits `AgentEvent`s, and a daemon adapter (`agent_events.rs`) turns them into `apply_signal(signal, &hook)` calls with a minimal synthetic hook JSON (`hook_for`: the fields `apply_signal` reads, no `transcript_path`), and into conversation entries and progress. It reuses `stream_events::pause_on_limit`, the turn-interrupted path and `process_exit`, so there is a single turn-end path. The Claude stream keeps `StreamEvent` and its pump unchanged.
- **Rationale**: one sink for state (no duplicated status logic); Claude untouched; FR-002's list is met by `AgentEvent` plus capability flags.
- **Alternatives**: converting Claude's `StreamEvent` to `AgentEvent` too. Deferred: a later refactor once a third provider exists.

### D3. Antigravity runs one process per turn, resumed with `--conversation`
- **Decision**: a new runtime variant `Runtime::Turns(Arc<TurnSession>)` in `delilah-agents`. `send_prompt` spawns `agy -p <text> --output-format stream-json [--conversation <id>] …` in the worktree; Stop kills the process group; exit without a `result` is a failure (FR-012a, edge cases). The conversation id from `init` is stored on the session (`sessions.conversation`, already there).
- **Rationale**: observed to work; simplest crash and restart story (nothing long-lived to reattach); a timeout is just killing the turn.
- **Spike result**: the long-lived process takes `{"event":"user","message":{"content":"…"}}` lines, but a turn that hits `--print-timeout` ends as `SUCCESS` with an empty response, and agy does not exit by itself after a `result`; no gain for Delilah. Always pass `--print-timeout` (or enforce `turn_limit_minutes`), kill the process group after the `result`, and read `finished_reason`. SIGINT/SIGTERM give a partial `result` (`ERROR`, `interrupted`, exit 1) and the conversation id stays usable.
- **Alternatives**: a long-lived `--input-format stream-json` process (mirrors Claude's `StreamSession`). Not chosen after the spike (see above); it stays an option. ACP (`agy acp`) is richer (permission requests!) but heavier; noted as the route to real approvals.

### D4. Delilah stores the Antigravity conversation itself
- **Decision**: Antigravity text, tool steps and user prompts become `conversation_entries` rows (the table idea conversations use, migration 0014), so the conversation view and history work through the existing `conversation.rs` "stored entries" path with no transcript file. Raw stdout and stderr go to `<task folder>/sessions/<session-id>.agy.jsonl` / `.stderr` (FR-012).
- **Rationale**: agy's own store (`~/.gemini/.../conversations`) is a private format; Delilah must not depend on it or write into it.
- **Alternatives**: reading agy's conversation files. Rejected: undocumented format, and FR-009 keeps Delilah out of the agent's config.

### D5. Antigravity is chat-only and never runs idea or project sessions
- **Decision**: `runtime_kind` returns `Turns` for every Antigravity session. The chat/terminal switch is refused for it (409 "Antigravity only runs in chat"). Idea conversations, project sessions and setup stay Claude (spec assumptions).

### D6. Permissions: Antigravity needs an explicit opt-in (approved by the user 2026-11-26)
- **Finding**: in print mode agy runs edits and shell commands without asking, `--sandbox` does not confine writes, and there is no headless approval channel. So "off by default" can't mean "agy asks".
- **Proposed decision**: Antigravity is **disabled until the user turns on "Allow Antigravity to run without asking"** in Settings (one switch, off by default, with a short warning). When it is on, every run gets `--sandbox` (FR-009 as clarified) plus deny rules passed as `--settings '{"permissions":{"deny":[…]}}'` (spike: accepted and listed by `/permissions`, replaces the profile's `deny` array, whether it blocks a tool in print mode is unverified without a login). `permissionOverrides` is not a settings key; a hard deny needs a `PreToolUse` hook in `.agents/hooks.json`, which Delilah does not write into the worktree. `--dangerously-skip-permissions` is never passed unless the investigation shows the default mode blocks something that the opt-in should allow. Plan steps may use `--mode plan`, if the investigation confirms plan-mode output is usable.
- **Rationale**: keeps FR-009's intent (nothing runs unattended without consent) given the observed behaviour; recorded as a decision (FR-023, US2 scenario 2).
- **Alternatives**: (a) treat agy's default as "manual" (silently unattended: rejected); (b) use ACP to get real permission requests (a larger runtime; noted as future work).

### D7. Agent choice is stored as text; models stay typed per agent
- **Decision**: migration `0028_agent_provider.sql` adds `tasks.agent TEXT NULL`, `tasks.phase_agents TEXT NULL` (JSON `{plan,implement,review}`), `tasks.agent_model TEXT NULL`, `sessions.agent TEXT NULL`. NULL reads as Claude (FR-004). Claude keeps `tasks.model` / `sessions.model` (`AgentModel`) unchanged. Antigravity's model is a free string (from `agy models`), stored in `agent_model`, with a default in the preference `antigravity`.
- **Rationale**: no change to existing columns or the `AgentModel` contract the UI uses (parity); a free string because agy's model list changes monthly.
- **Alternatives**: one generic `model` string for both. Rejected: it breaks the typed `AgentModel` API and phase presets.

### D8. Settings as preferences, not new tables
- **Decision**: `pref:default-agent` (`"claude"|"antigravity"`) and `pref:antigravity` (JSON: `allow_unattended: bool`, `turn_limit_minutes: u32` default 120, `model: string|null`, `effort: string|null`), validated in `preferences.rs` like `agent-permissions`.

### D8b. Precedence and the task-creation contract
- **Decision**: `providers::agent_for(task, step) = phase_agents[step] ?? task.agent ?? pref default-agent ?? Claude`, computed when a session starts and stored in `sessions.agent` (so history shows what actually ran, FR-022).
- `NewTask` gains `agent?` and `agent_model?` (API, CLI `--agent`, `--agent-model`). Jira import and proposals take the global default (no per-ticket agent).

### D9. Agent change reuses the handoff
- **Decision**: `POST /api/v1/tasks/{key}/agent {agent, model?}` checks as `runtime_api` does (409 while working, ask waiting or background work), plus 409 when the target CLI is missing, the target is Antigravity without the opt-in, or saving-mode stages are mid-flight. Then it types the save-notes command into the live primary session (if any), waits for its turn to end, stops it, sets `tasks.agent`, resets the model, and starts a new primary session for the same step with a provider-neutral "continue from your notes at <path>" prompt (`lang.rs`). The old session stays as a finished tab.

### D10. CLI availability check
- **Decision**: `providers::detect()` runs `<bin> --version` with the agent's clean env (2 s timeout) at daemon start and on `GET /api/v1/agents?refresh=1` (Settings opens it). The result is cached in `AppState`. Binaries: `config.claude_bin` (existing), new `config.agy_bin` (`DELILAH_AGY_BIN`, default `agy` on the agent PATH).

### D11. Provider-neutral prompts
- **Decision**: audit the text Delilah writes (autopilot notes, autofix, limit resume, PR forwarding, handoff notes). Shared wording moves to neutral phrasing; anything Claude-only (`AskUserQuestion`, `TodoWrite`, "Claude") comes from `Provider::text(…)`, and the Claude provider returns exactly today's string (parity test per string). Workflow commands and `/save-session` are sent unchanged (FR-019).

### D12. Failure states
- **Decision**: `Provider::classify_failure(exit, stderr, last_result)` → `NeedsLogin | QuotaExhausted{resets_at?} | TimedOut | Crashed | Other`. NeedsLogin and QuotaExhausted map to existing flows: an attention item / Inbox (`Signal::NeedsUser` with a reason) and `Event::LimitReached{resume_at}` (resume_at = reset, or now + 1 h if unknown, retried by the scheduler). The patterns live in `antigravity.rs` with fixture tests (`fixtures/agy/login.jsonl|stderr`, `quota.jsonl`). Observed: logged out = no `init`, one `result` `ERROR` "authentication failed or timed out", exit 1 after ~60 s, OAuth URL on stderr (`Authentication required`) → `NeedsLogin`; interrupted = `ERROR` "interrupted", exit 1 → stop, not a crash; `print_timeout` (`finished_reason`, may be `SUCCESS` with empty response) → `TimedOut`; `init` then a silent hang → `TimedOut` by the turn limit. Quota is constructed from agy's changelog (`exhausted your quota`, `prepaid balance`, `RESOURCE_EXHAUSTED`); a reset time is not guaranteed, so the now + 1 h fallback stays.

### D13. Tests use a fake `agy`
- **Decision**: a `fake-agy` binary in the e2e crate's fake-agent package replays scripted stream-json (the observed shapes above, fixtures in `crates/delilah-e2e/fixtures/agy/`), including error cases (login, quota, crash, hang), behind `DELILAH_AGY_BIN`. A tripwire stops the real `agy` from running in tests.
