# Implementation Plan: Agent providers (Claude Code and Antigravity)

**Branch**: `016-agent-providers` | **Date**: 2026-11-26 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `specs/016-agent-providers/spec.md`

## Summary

Put a provider seam in front of every agent session. Claude Code becomes the
"Claude provider", a thin wrapper over today's code paths, which stay as they are.
Antigravity (`agy`) is added as a second provider that runs headless only: one
`agy -p … --output-format stream-json` process per turn, resumed with
`--conversation`. Its events are mapped to the daemon's existing signal sink
(`hooks::apply_signal`), so status, saving-mode handoffs, autopilot and the Inbox
work unchanged. Delilah stores the conversation itself, because agy has no
transcript Delilah may read.

The agent is chosen per phase, then per task, then from the global default, then
Claude. It can be changed later through a handoff. Startup checks which CLIs are
installed. Login, quota and timeout get their own states. The investigation (US2)
runs first. The planning probe already found that headless `agy` never asks for
approval, which changes FR-009 (research D6, **needs the user's decision**).

## Technical Context

**Language/Version**: Rust 2021 (workspace), TypeScript 5 + React 18 (app/)
**Primary Dependencies**: tokio, axum, sqlx (SQLite), serde_json; Vite/Vitest in app/
**Storage**: SQLite, migration `0028_agent_provider.sql` (4 nullable columns); preferences in `settings`; raw agy logs in the task folder
**Testing**: `cargo test --workspace`, e2e crate with a new `fake-agy`, `npx vitest`
**Target Platform**: macOS (daemon + Tauri app)
**Project Type**: desktop app + local daemon (HTTP API) + CLI
**External tool**: `agy` 1.5.18 (tested version, no minimum enforced, FR-017)
**Performance Goals**: live text shows up within 2 s of the agent emitting it (SC-003); the CLI check takes ≤ 2 s per agent
**Constraints**: zero behaviour change for Claude (FR-003, SC-001); never touch the installed daemon (7420), only previews; never write into `~/.gemini` or the worktree (FR-009)
**Scale/Scope**: 2 providers, about 35 files touched (including ~36 Runtime match arms in 11 files), 1 migration, ~6 endpoints added or changed

## Constitution Check

`.specify/memory/constitution.md` is still the unfilled template, so there are no
ratified gates. The project's rules in `CLAUDE.md` and `docs/development.md` act as
the gates instead:

| Gate | Status |
|---|---|
| Migrations are new files, never edited (`0028`) | ✅ |
| API ↔ `app/src/api.ts` stay in sync (contracts/http-api.md) | ✅ planned per change |
| Agent hooks/settings outside the worktree, clean env | ✅ agy gets `--settings` inline JSON, no files written |
| Try changes only in `scripts/preview.sh` | ✅ quickstart.md |
| No version bump | ✅ |
| Tests first per rule (user CLAUDE.md) | ✅ each task group starts with its failing tests |

Re-checked after Phase 1 design: no violations.

## Inventory: what depends on Claude, what is generic

This inventory is asked for in the notes. **Bold** marks the places that change.

| Area | File | Claude-specific today | Plan |
|---|---|---|---|
| Command lines | `agents/claude.rs:195-234` | yes | unchanged; called by `ClaudeProvider` |
| Launch flags, permissions | `daemon/run.rs:112-136`, `claude.rs:57-100` | yes | unchanged for Claude; **agy flags in `antigravity.rs`** |
| Spawn | **`daemon/run.rs:1653 spawn_session`, `:1350 runtime_kind`, `:726 start_agent`** | branches on Claude | **ask the provider for command + runtime** |
| Runtime | **`agents/runtime.rs:23-29`** | Pty/Stream | **+ `Turns` variant** |
| Stream parser | `agents/stream.rs` | Claude's stream-json | unchanged |
| Hook signals | `agents/claude.rs:668 Signal`, `daemon/hooks.rs:72 apply_signal(signal, hook: &Value)` | the enum is generic; the `hook` JSON is Claude's | **`Signal` moves to `agents/events.rs`** (re-exported, a mechanical commit of its own); `apply_signal` stays the shared sink, called unchanged by Claude |
| Stream pump | **`daemon/stream_events.rs`** (`handle`, `turn_result`, `pause_on_limit`, `process_exit`) | Claude's `StreamEvent` | **`pause_on_limit`, the turn-interrupted path and `process_exit` become `pub(crate)` and are reused by the agy pump**: one turn-end and limit path |
| Runtime match sites | **session_api, conversation, terminal, runtime_api, run, hooks, stream_events, archive, permissions, live, setup** (~36 arms) | Pty/Stream | **a `Turns` arm in each**; `as_pty()`/`as_stream()` return `None` for Turns |
| Session kind | `SessionKind::Claude` (~125 uses; `runtime_kind` run.rs:1350) | means "an agent session" | **kept as "agent session"**; *which* agent is `sessions.agent` (NULL = Claude). `runtime_kind` reads `session.agent` first |
| Transcript | `agents/transcript.rs` (`~/.claude/projects`, tool names) | yes | unchanged; agy uses stored entries |
| Conversation API | **`daemon/conversation.rs`** | reads the transcript or stored entries | **agy → stored entries** |
| Limits | `agents/limits.rs`, `hooks.rs:110` | Claude windows | unchanged; **agy quota → `Event::LimitReached`** |
| Models | **`daemon/models.rs for_session`**, `core/model.rs AgentModel` | Claude model names | **per agent; agy is a free string** |
| Prompts | **`daemon/lang.rs`, `autopilot/notes.rs`, autofix, limit resume, PR forwarding** | some name Claude tools | **neutral, or from the provider** |
| Permissions UI/asks | `daemon/permissions.rs`, `asks.rs` | Claude hooks | unchanged; agy reports "can't ask" (capability) |
| Config | **`daemon/config.rs:25`** | `claude_bin` | **+ `agy_bin` (`DELILAH_AGY_BIN`)** |
| UI | **`app/src/api.ts`, NewTaskDialog, SettingsView, chain.ts:21, ConversationView strings** | "Claude" literals | **agent picker, badges, neutral strings** |
| Generic already | handoff.rs, autopilot/, phases.rs, scheduler.rs, inbox, workflow.rs | — | consume `Signal`; untouched beyond prompts |

## Design

### Crate `delilah-agents`
- `events.rs` (new): `Signal` (moved from claude.rs, re-exported there), `AgentEvent`, `FailureKind`, `Capabilities { terminal, hooks, questions, permission_answers, usage_windows }`.
- `provider.rs` (new): `AgentKind { Claude, Antigravity }` (lives in `delilah-core` so `Task` can hold it, re-exported here) and `fn capabilities(kind) -> Capabilities`. **No shared trait for now** (review item 5): spawning branches on `AgentKind` in `spawn_session`. Claude keeps `claude::` + `write_settings`, and Antigravity calls `antigravity::turn_command`/`parse_line`/`classify_failure`. A trait is extracted when a third provider (Codex) needs it.
- `antigravity.rs` (new): flags (`-p`, `--output-format stream-json`, `--conversation`, `--model`, `--effort`, `--print-timeout` set to the turn limit plus a margin as a backstop, `--sandbox`, `--settings <inline>`, `--json-schema`); the stream parser (research Part 1); failure patterns; fixture tests.
- `turns.rs` (new): `TurnSession`, one process per turn in its own process group: `send_prompt`, `stop` (SIGINT, then SIGKILL after 5 s), `has_exited`, an events channel, a raw log tee, and a turn deadline (FR-008).
- `runtime.rs`: `Runtime::Turns(Arc<TurnSession>)` + match arms.
- `claude.rs`: only the `Signal` re-export; no behaviour change.

### Crate `delilah-core`
- `task.rs`: `Task.agent: Option<AgentKind>`, `Task.phase_agents: Option<PhaseAgents>`, `Task.agent_model: Option<String>`; `SessionRecord.agent: Option<AgentKind>`. Missing means Claude.

### Crate `delilah-daemon`
- `migrations/0028_agent_provider.sql`, plus store reads and writes (`store.rs insert_task/get_task/update`, `store_sessions.rs`).
- `providers.rs` (new): `agent_for(task, step)`, `detect()` with the cache in `AppState`, `agy_launch(app, session)` (env from `env.rs`, model and effort, settings, sandbox).
- `agent_events.rs` (new): the agy pump. Each `AgentEvent` that changes state becomes `hooks::apply_signal(signal, &hook)`, with `hook` a **minimal synthetic hook JSON** built in one function, `agent_events::hook_for(event)`. It carries only the fields `apply_signal` reads: `hook_event_name`, `prompt` for PromptSubmitted, `last_assistant_message`, and `error` for TurnFailed. It has no `transcript_path`, so `trusted_transcript` and `limits::limit_reset` see nothing and do nothing. Quota uses `stream_events::pause_on_limit`, interruption uses the same path `turn_result` uses, and exit uses `process_exit`. Text, tool and usage events go to stored entries, `progress` and `live` text. Unit tests pin `hook_for` against each `apply_signal` branch. Claude never goes through `hook_for`.
- `conversation_stored.rs` (new, called once from `conversation.rs`): the agy entry writer and reader, so the 2,500-line `conversation.rs` does not grow (review item 8).
- `run.rs`: `runtime_kind` returns `Turns` for Antigravity; `spawn_session` asks the provider; the Antigravity path refuses when the opt-in is off (D6) or the CLI is missing.
- `agent_api.rs` (new): `GET /api/v1/agents`, `POST /api/v1/tasks/{key}/agent` (handoff, D9).
- `runtime_api.rs`: refuses terminal mode for Antigravity sessions.
- `preferences.rs`: validates `default-agent` and `antigravity`.
- `api.rs` / `NewTask`: `agent`, `agent_model`; `PATCH /tasks/{key}` takes `agent`, `agent_model`, `phase_agents` while the task is in the backlog.
- Restart recovery (FR-012a): at start, any Antigravity session marked working with no live process → `Signal::TurnFailed` "interrupted", resumable from `sessions.conversation`.
- Prompts: `lang.rs`, `autopilot/notes.rs`, autofix, limit-resume, PR forwarding: **golden tests pin today's Claude text first**, then the wording goes neutral. A per-agent text hook is added only where a real difference remains (no `TextKey` up front).
- Jira import (`jira_import.rs`) and proposals (`proposals.rs`) leave `agent` unset, so the default agent applies at spawn (FR-015). An explicit `agent` on the proposal API is accepted.

### CLI `delilah-cli`
- `new`/`run` take `--agent claude|antigravity` and `--agent-model <m>`; `delilah task agent <key> <agent>`; `delilah agents` lists them and whether they are available.

### UI `app/`
- `api.ts`: `AgentKind`, task and session `agent`, `phase_agents`, `agent_model`, `AgentsStatus`, `setTaskAgent()`.
- NewTaskDialog: agent picker (missing CLIs disabled, with the reason) and a model picker per agent.
- SettingsView: default agent, an "Antigravity" section (the unattended opt-in with its warning, turn limit, model, effort), and CLI status.
- Task header: an agent badge with a "Change agent…" action (refused states greyed out with the reason). Saving-mode phase agent selectors.
- `chain.ts` / SessionChain: the agent per session (FR-022), with "Claude principal" → "<Agent> principal".
- ConversationView: neutral strings using the session's agent name; tool cards for agy tool names fall back to a generic card.
- i18n ES/EN for the new strings.

### Docs (FR-023)
`docs/archive/spikes/2026-11-26-antigravity-headless.md` (the findings), decisions.md (D1–D13, especially D6), architecture.md (provider seam, Turns runtime), status.md, usage.md.

## Phasing (for tasks.md)

1. **US2 investigation**: finish the open items in research.md and write the spike doc. Gates D6 and D12's patterns. **US3 does not start until the user has settled D6.**
2. **Foundation**: US1 parity tests first (the command line per session kind, prompt goldens, and the `apply_signal` behaviour for Claude hooks). Then the `Signal` move as its own mechanical commit, the migration, core fields, `AgentKind`, the `Turns` arm at every match site (a test that none panics), and an api.rs ↔ api.ts contract test for the new optional fields.
3. **US3 Antigravity runtime**: TurnSession, parser, the agent_events pump, conversation entries, stop/timeout, restart recovery; fake-agy e2e to a draft PR on autopilot.
4. **US4 selection**: preferences, NewTask/CLI/API, detection, UI pickers and badges, agent-change handoff.
5. **US5 failure states**: login, quota, timeout (tests from the investigation's fixtures).
6. **US6 per-phase agents** (saving mode).
7. **US7 neutral prompts**, then docs.

Phases 4 and 5 touch different files and can run in parallel after phase 3. Phase 6 depends on phase 4.

## Project Structure

### Documentation (this feature)

```text
specs/016-agent-providers/
├── spec.md
├── plan.md            # this file
├── research.md        # probe findings + decisions D1–D13
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── provider.md    # Provider trait, AgentEvent, agy flag/event mapping
│   └── cli.md
├── checklists/
└── tasks.md           # /speckit-tasks
```

### Source Code (repository root)

```text
crates/delilah-agents/src/{events.rs,provider.rs,antigravity.rs,turns.rs}   # new
crates/delilah-agents/src/{claude.rs,runtime.rs,lib.rs}                      # changed
crates/delilah-core/src/task.rs, store_sessions.rs                           # fields
crates/delilah-daemon/migrations/0028_agent_provider.sql                     # new
crates/delilah-daemon/src/{providers.rs,agent_events.rs,agent_api.rs}        # new
crates/delilah-daemon/src/{run.rs,runtime_api.rs,preferences.rs,api.rs,config.rs,
  store.rs,store_sessions.rs,models.rs,conversation.rs,lang.rs,state.rs,
  autopilot/notes.rs,autofix/*,hooks.rs (re-export only)}                     # changed
crates/delilah-cli/src/main.rs
crates/delilah-e2e/ (fake-agy, fixtures/agy/, tripwire)
app/src/{api.ts,i18n/*}, app/src/components/{NewTaskDialog,SettingsView,SessionChain,
  ConversationView,…}.tsx, app/src/chain.ts
docs/{decisions,architecture,status,usage}.md, docs/archive/spikes/
```

**Structure Decision**: the existing workspace layout. New modules sit next to their
Claude counterparts, and there is no new crate.

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| A third runtime variant (`Turns`) | agy has no hooks or PTY state; one process per turn is its observed model | reusing `StreamSession` would assume Claude's control protocol (interrupt, permission replies) |
| Delilah-stored conversation for agy | the conversation view and history need entries; agy's store is private | reading `~/.gemini` breaks FR-009 and depends on an undocumented format |

## Open decision for the user

**D6, Antigravity permissions.** Headless `agy` ran a file write and a shell
command without asking, and `--sandbox` did not stop a write outside the folder.
Proposal: Antigravity stays unavailable until the user turns on "Allow Antigravity
to run without asking" in Settings. When it is on, every run adds `--sandbox` plus
whatever deny rules the investigation proves work. This replaces FR-009's
"Delilah permission preference maps to an Antigravity mode".
