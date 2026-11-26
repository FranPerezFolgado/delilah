# Tasks: Agent providers (Claude Code and Antigravity)

**Input**: `specs/016-agent-providers/` (plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md)
**Tests**: required. The user's rules are test-first, with one failing test per rule before its implementation, and a test for every existing behaviour the work touches.
**Format**: `- [ ] T### [P?] [US?] description with path`. `[P]` means it touches different files and does not depend on an unfinished task.

Crate prefixes: `agents/` = `crates/delilah-agents/src/`, `daemon/` = `crates/delilah-daemon/src/`,
`core/` = `crates/delilah-core/src/`, `e2e/` = `crates/delilah-e2e/`, `cli/` = `crates/delilah-cli/src/`.
Try changes only with `scripts/preview.sh`; never use the installed daemon (7420).

**Phase order**: Setup, then US1 (pins Claude's behaviour before any code changes), then
Foundational, then US2 to US7, then Polish. US2 is documents and probes only, so it can run in
parallel with US1 and Foundational. Its findings gate T042 onwards.

---

## Phase 1: Setup

- [X] T001 Create the folder `e2e/fixtures/agy/` with the observed stream-json samples from research.md Part 1: `ok.jsonl`, `write_file.jsonl`, `run_command.jsonl`, `resume.jsonl`, and `error_step_success.jsonl` (an `error_message` step inside a successful turn)
- [X] T002 [P] Add the `fake-agy` binary in `e2e/src/bin/fake-agy.rs`. It replays a scenario file (`--fake-dir`) as stream-json on stdout and records argv, cwd and env into `records/`. The scenarios are `ok`, `tools`, `login`, `quota`, `crash` (exit without `result`) and `hang` (never ends). Register it in `e2e/Cargo.toml`
- [X] T003 [P] Add a tripwire for the real `agy` and the env var `DELILAH_AGY_BIN` (pointing at `bin/agy-fake`) to the e2e environment in `e2e/src/env.rs`, following the `claude-fake` pattern (env.rs:140-177)

---

## Phase 2: User Story 1, Claude works exactly as before (P1) 🎯 baseline

**Goal**: pin today's Claude behaviour before anything changes (FR-003, FR-004, SC-001).
**Independent test**: the whole suite and these new snapshot tests pass on `main`'s behaviour, and they still pass at the end of the feature without being edited.

- [X] T004 [P] [US1] Snapshot tests of the full Claude command line (program, args, env keys, cwd) for every session kind: terminal task, chat task, idea, project session, setup, saving-mode step with model per phase, resume. Put them in `daemon/run.rs` tests (`launch_flags`, `spawn_session` command building)
- [X] T005 [P] [US1] Golden tests pinning the exact Claude prompt text in `daemon/lang.rs` (builtin_start, feature_preset, review_text, handoff notes) and `daemon/autopilot/notes.rs` (plan note, step notes, recheck, nudge), in both ES and EN
- [X] T006 [P] [US1] Golden tests for the Claude text in the autofix prompt (`daemon/autofix/mod.rs`), the limit-resume prompt, and PR-comment forwarding (`daemon/pr_loop/`)
- [X] T007 [P] [US1] Tests that `hooks::apply_signal` keeps doing what it does today for each Claude hook (`SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Notification`, `Stop`, `StopFailure`, `SessionEnd`): the live state, the task event, the Inbox and the activity record. Put them in `daemon/hooks.rs` tests
- [X] T008 [US1] Run `cargo test --workspace`, `cargo test -p delilah-e2e` and `cd app && npx vitest run`, and record the baseline counts in `specs/016-agent-providers/progress.md`

---

## Phase 3: Foundational (blocks US3 to US7)

- [X] T009 Move `Signal` from `agents/claude.rs:668` to the new `agents/events.rs`, with `pub use` from `claude.rs` and `lib.rs`. This is a mechanical move in a commit of its own, with no other change, and US1's tests stay green
- [X] T010 (FR-002) Add `AgentEvent`, `FailureKind` (NeedsLogin, QuotaExhausted{resets_at}, TimedOut, Crashed, Interrupted, Other) and `Capabilities` to `agents/events.rs`, with unit tests
- [X] T011 [P] Add `AgentKind { Claude, Antigravity }` to `core/` (serialized as kebab-case `claude`/`antigravity`, with `FromStr` that rejects unknown values) and `PhaseAgents` (plan?, implement?, review?), with tests. Re-export them from `agents/lib.rs`, and add `agents/provider.rs` with `capabilities(kind)`
- [X] T012 Write a migration test first (a NULL `agent` reads as Claude), then the migration `crates/delilah-daemon/migrations/0028_agent_provider.sql`: it adds `tasks.agent`, `tasks.phase_agents`, `tasks.agent_model` and `sessions.agent`, all nullable (data-model.md)
- [X] T013 Add `Task.agent`, `Task.phase_agents` and `Task.agent_model` (in `core/task.rs`) and `SessionRecord.agent` (in `core/store_sessions.rs`), and read and write them in `daemon/store.rs` (insert_task, get_task, update) and `daemon/store_sessions.rs`, with round-trip tests
- [X] T014 Add the `Runtime::Turns(Arc<TurnSession>)` variant in `agents/runtime.rs`, with a stub `TurnSession` in `agents/turns.rs`. Give every match site a `Turns` arm (`daemon/` session_api, conversation, terminal, runtime_api, run, hooks, stream_events, archive, permissions, live, setup); `as_pty()`/`as_stream()` return `None` for it. Add a test that builds a `Turns` runtime and runs each public `Runtime` method, checking that none panics
- [X] T015 [P] Add `agy_bin` to `daemon/config.rs` (`DELILAH_AGY_BIN`, default `agy`), with tests like `claude_bin_from`
- [X] T016 [P] Add task and session `agent`, `phase_agents` and `agent_model` to the API payloads in `daemon/api.rs` (`agent` is always present, `"claude"` when NULL). Add the optional fields to `app/src/api.ts` (`AgentKind`, `PhaseAgents`). Add a contract test that serializes a daemon task and session and type-checks them against `api.ts` (fixture JSON plus a `vitest` type test in `app/src/api.test.ts`)

**Checkpoint**: US1's tests are green and the baseline counts are unchanged.

---

## Phase 4: User Story 2, learn how Antigravity behaves headless (P1)

**Goal**: an observed answer to each of (a) to (g), with the `agy` version (US2, FR-023).
**Independent test**: every item in the spike doc has an observed answer, and `research.md` "Still open" is empty.
Run the probes in a scratch folder outside the repo; never write into `~/.gemini`.

- [ ] T017 [P] [US2] (d) Capture the not-logged-in output by running with an empty `HOME` (or `--settings` pointing at an empty profile): stdout, stderr, exit code and the `result` status. Save the sample to `e2e/fixtures/agy/login.jsonl` plus `login.stderr`
- [ ] T018 [P] [US2] (d) Find the quota-exhausted output: look in the agy logs, the docs and `agy --help` for its error shape. If it can't be reproduced, write down where the shape came from. Save `e2e/fixtures/agy/quota.jsonl`, and record whether a reset time is given
- [ ] T019 [P] [US2] (e) Send SIGINT and then SIGTERM mid-turn, and record whether a partial `result` arrives, the exit code, and whether the conversation can be resumed afterwards
- [ ] T020 [P] [US2] (f) Run `--json-schema` with a small schema and record where the structured output lands in `result`
- [ ] T021 [P] [US2] (g) Check slash-command and skill expansion in print mode (`/save-session`, a project workflow command), where agy looks for them, and what `--disable-slash-commands` changes
- [ ] T022 [P] [US2] (c) Find out whether `--settings '{"permissionOverrides":…}'` and `toolPermission` can deny or limit `run_command` and file writes in print mode, and what `--sandbox` restricts (network, binaries). This decides the deny rules in D6
- [ ] T023 [P] [US2] (b) Try the long-lived process with `--input-format stream-json`: several turns, interrupting, and what happens at exit. Record whether it beats one process per turn (D3)
- [ ] T024 [P] [US2] Record the `agy models` output, the `--effort` values and `agy --version`
- [ ] T025 [US2] Write `docs/archive/spikes/2026-11-26-antigravity-headless.md` (findings (a) to (g) and the version), update `research.md` (empty "Still open"; adjust D3, D6 and D12 if needed), and add decisions D1 to D13 to `docs/decisions.md`, with anything cut and why

**Checkpoint**: D6's deny rules and D12's patterns are known, so T042 and later can start.

---

## Phase 5: User Story 3, run a task on autopilot with Antigravity (P1) 🎯 MVP

**Goal**: a phased fixture task with saving mode and autopilot reaches a draft PR on Antigravity (SC-002).
**Independent test**: the e2e test `e2e/tests/antigravity.rs::autopilot_to_draft_pr` passes with `fake-agy`.

Tests first:
- [ ] T026 [P] [US3] (FR-006) Parser tests in `agents/antigravity.rs` over every fixture in `e2e/fixtures/agy/`. They check the conversation id, text deltas, tool start and done with their parameters, `CodeEdited` for write, replace and sed tools, usage, that an error step inside a successful turn is ignored, that unknown events are ignored, and the result status
- [ ] T027 [P] [US3] (FR-005, FR-007, FR-009) Command-line tests in `agents/antigravity.rs`: `-p`, `--output-format stream-json`, `--conversation` when resuming, `--model`, `--effort`, `--json-schema`, `--print-timeout` (the turn limit plus 60 s, or 0), `--sandbox` always present, `--settings` inline with the D6 rules, and `--dangerously-skip-permissions` never present. cwd is the worktree and the env is the clean env from `agents/env.rs`
- [ ] T028 [P] [US3] `TurnSession` tests in `agents/turns.rs` using `fake-agy`: one process per turn, events in order, a raw log tee to the session's `.agy.jsonl`/`.stderr`, Stop (SIGINT, then SIGKILL after 5 s), the deadline killing a `hang` turn, an exit without a `result` reported as a crash, and each text delta reaching the events channel within 1 s of the fake writing it (SC-003)
- [ ] T029 [P] [US3] `hook_for` tests in `daemon/agent_events.rs`: each row of the table in contracts/provider.md produces the expected `(Signal, hook)`, and `apply_signal` with that hook gives the expected state change (reusing T007's harness)

Implementation:
- [ ] T030 [US3] Implement `agents/antigravity.rs` (`turn_command`, `parse_line`, `classify_failure` for Crashed and Other; login and quota come in US5)
- [ ] T031 [US3] Implement `agents/turns.rs` `TurnSession` (spawn per `send_prompt` in its own process group, events channel, log tee, deadline, stop, `has_exited`, `wait`) and wire it into `Runtime::Turns` in `agents/runtime.rs`
- [ ] T032 [US3] Implement `daemon/agent_events.rs`: the pump from `AgentEvent` to `hook_for`, then `hooks::apply_signal`. Live text goes to `live`, progress to `progress`, and the session's conversation id is saved on `SessionStarted`. Make `stream_events::pause_on_limit`, the turn-interrupted path and `process_exit` `pub(crate)` and reuse them
- [ ] T033 [US3] Add `daemon/conversation_stored.rs`: write user prompts, agent text (when a step is DONE) and tool steps as `conversation_entries`, and read them back. Call it once from `daemon/conversation.rs` for Antigravity sessions, with tests that the conversation API returns them after a restart
- [ ] T034 [US3] Add `daemon/providers.rs` with `agent_for(task, step)` (phase, then task, then the `default-agent` pref, then Claude), with tests for every level, and `agy_launch(app, session)` (env, model and effort from the task, `agent_model` or the pref, turn limit, settings, sandbox)
- [ ] T035 [US3] (FR-001, FR-009) In `daemon/run.rs`, `spawn_session` resolves `agent_for` and stores it in `sessions.agent`. `runtime_kind` reads `session.agent` first and returns `Turns` for Antigravity. The Antigravity branch spawns `TurnSession` and the `agent_events` pump. Spawning is refused (with a clear error) when the opt-in is off or the CLI is missing. The Claude branch is unchanged, so T004 stays green
- [ ] T036 [US3] Restart recovery (FR-012a) in `daemon/sessions.rs` (startup reconcile): an Antigravity session marked working with no live process becomes `TurnFailed` "interrupted" and can be resumed with `sessions.conversation`. Add a test
- [ ] T037 [US3] In `daemon/runtime_api.rs`, `POST /sessions/{id}/runtime` with `terminal` returns 409 `chat_only_agent` for Antigravity sessions. Add a test
- [ ] T038 [US3] Check capabilities in `daemon/autopilot/ask.rs` and `daemon/permissions.rs`: with no `questions` or `permission_answers`, the flow carries on (FR-021) without waiting for a card. Add a test
- [ ] T039 [US3] (FR-013, SC-003) Add the e2e tests in `e2e/tests/antigravity.rs`. A chat task on Antigravity shows live text and tool steps and stops on Stop. A phased saving-mode task on autopilot goes through plan, implement and review handoffs (the save-notes command is typed unchanged, FR-019) and reaches a draft PR. A session resumed after a daemon restart works
- [X] T040 [US3] Make the session tab name and the conversation-view strings neutral. In `app/src/chain.ts:21`, "Claude principal" becomes "<agent> principal". In `app/src/components/ConversationView.tsx` (lines 273, 329, 417), the strings use the session's agent name, and unknown agy tools fall back to the generic card in `ToolCard`. Add ES/EN entries to `app/src/i18n/en/ConversationView.ts`, and tests in `ConversationView.test.tsx` and `SessionChain.test.tsx`

**Checkpoint**: MVP; the Antigravity autopilot reaches a draft PR with the fake agent.

---

## Phase 6: User Story 4, choose the agent (P2)

**Goal**: the default agent, per-task choice, the CLI check and changing the agent (FR-014, FR-015, FR-017, FR-018, FR-022, FR-024).
**Independent test**: create a task with each agent from the UI and the CLI; change an idle task's agent and see a new session continue from the notes.

- [ ] T041 [P] [US4] Validate the `default-agent` and `antigravity` preferences in `daemon/preferences.rs` (data-model.md; `turn_limit_minutes` defaults to 120 and 0 means none), with 400 tests
- [ ] T042 [P] [US4] Add `providers::detect()` in `daemon/providers.rs`: `<bin> --version` with the agent's clean env and a 2 s timeout, cached in `daemon/state.rs`, run at startup. Add `GET /api/v1/agents[?refresh=1]` in the new `daemon/agent_api.rs`, with tests using a missing binary and the fake one
- [ ] T043 [US4] `NewTask.agent`/`agent_model` in `daemon/api.rs` (`POST /tasks`, `POST /runs`) and `PATCH /tasks/{key}` (agent, agent_model, phase_agents while in the backlog), returning 409 `agent_unavailable`/`antigravity_not_allowed`. Jira import (`daemon/jira_import.rs`) and proposals (`daemon/proposals.rs`) leave `agent` unset. Add tests
- [ ] T044 [US4] Model choice per agent in `daemon/models.rs` (`for_session`): Claude is unchanged; Antigravity takes `task.agent_model`, then the pref model, then none. Add tests (FR-018)
- [ ] T045 [US4] `POST /api/v1/tasks/{key}/agent` in `daemon/agent_api.rs` (D9). It refuses when the task is working, an ask is waiting, background work is running or a handoff is mid-stage, when the CLI is missing, when the opt-in is off, and when the agent is the same. Otherwise it types the save-notes command, waits for the turn to end, stops the session, sets the agent, resets the model (unless one is given), and starts a new primary session for the same step with the neutral "continue from your notes at <path>" prompt from `daemon/lang.rs`. Add tests, including on autopilot
- [ ] T046 [P] [US4] CLI in `cli/main.rs`: `--agent`/`--agent-model` on `new`/`run`, `delilah task agent <key> <agent> [--model]`, and `delilah agents [--refresh]` (contracts/cli.md), with tests in `e2e/tests/tasks.rs`
- [ ] T047 [P] [US4] UI api client in `app/src/api.ts`: `AgentsStatus`, `getAgents()`, `setTaskAgent()`, the new pref types, and `NewTask` fields
- [ ] T048 [US4] Agent picker in `app/src/components/NewTaskDialog.tsx`: missing CLIs and Antigravity without the opt-in are disabled with the reason, the model picker follows the agent, and the default agent is preselected. Add ES/EN entries to `app/src/i18n/en/NewTaskDialog.ts` and tests in `NewTaskDialog.test.tsx`
- [ ] T049 [US4] (FR-009) Settings in `app/src/components/SettingsView.tsx`: the default agent; an Antigravity section with "Allow Antigravity to run without asking" (off by default, with a warning), turn limit, model and effort; and the CLI status, refreshed when Settings opens. Add ES/EN entries to `app/src/i18n/en/SettingsView.ts` and tests in `SettingsView.test.tsx`
- [ ] T050 [US4] (SC-004) Agent badge and "Change agent…" in `app/src/components/TaskHeader.tsx` (refused states greyed out with the reason), and the agent shown per session in `SessionChain.tsx` (FR-022). Add ES/EN entries to `app/src/i18n/en/TaskHeader.ts` and tests

---

## Phase 7: User Story 5, clear states for login and quota (P2)

**Goal**: "needs login", "quota exhausted" and "timed out" are their own states (FR-008, FR-010, FR-011, SC-005).
**Independent test**: the `fake-agy` scenarios `login`, `quota` and `hang` each show their state, Inbox item and notification, and autopilot pauses.

- [ ] T051 [P] [US5] Tests in `agents/antigravity.rs` for `classify_failure` over T017's and T018's fixtures (login and quota, with and without a reset time) and the deadline (TimedOut)
- [ ] T052 [US5] Implement the login and quota patterns in `agents/antigravity.rs` from the spike's observed output
- [ ] T053 [US5] Map failures in `daemon/agent_events.rs`. NeedsLogin becomes a `Notification` attention with the fix ("run `agy` and log in"), resumable. QuotaExhausted becomes `stream_events::pause_on_limit` with `resume_at` (the reset time, or now + 1 h) so the scheduler retries it. TimedOut becomes a resumable "timed out" failure
- [ ] T054 [US5] Add e2e tests in `e2e/tests/antigravity.rs` for the login, quota and hang scenarios: their state, Inbox item, notification event, autopilot pause, and resume after the fix
- [ ] T055 [P] [US5] UI texts for the three states in `app/src/components/` (the task's status line and Inbox item), with ES/EN entries and tests

---

## Phase 8: User Story 6, different agents per phase (P3)

**Goal**: on a saving-mode task, plan, implement and review can each use a different agent (FR-016).
**Independent test**: plan on Claude and implement on Antigravity; the handoff starts the implement session with `fake-agy`.

- [ ] T056 [US6] Tests in `daemon/handoff.rs`: each step session uses `agent_for(task, step)`. Turning saving mode off clears `phase_agents` (`daemon/store.rs` update)
- [ ] T057 [US6] Implement per-phase agent resolution in the handoff start path (`daemon/handoff.rs` step launch through `run.rs spawn_session`), and the clearing when saving mode goes off
- [ ] T058 [US6] Phase agent selectors in `app/src/components/TaskHeader.tsx` (saving-mode tasks only) and in NewTaskDialog's saving-mode section, with ES/EN entries and tests
- [ ] T059 [US6] An e2e test in `e2e/tests/antigravity.rs` where plan runs on the Claude fake and implement and review on `fake-agy`

---

## Phase 9: User Story 7, prompts any agent can follow (P3)

**Goal**: the text Delilah writes names no Claude-only tool outside Claude (FR-020, SC-006).
**Independent test**: a test greps every text Delilah writes for an Antigravity session and finds no `AskUserQuestion`, `TodoWrite` or "Claude"; T005 and T006 stay green for Claude.

- [ ] T060 [US7] Add a test in `daemon/lang.rs` tests that renders every prompt Delilah writes (autopilot notes, autofix, limit resume, PR forwarding, handoff and agent-change notes) for Antigravity and checks that it has no Claude-only words
- [ ] T061 [US7] Make the shared wording neutral in `daemon/lang.rs`, `daemon/autopilot/notes.rs`, `daemon/autofix/mod.rs` and `daemon/pr_loop/`. Where Claude's text must stay as it is (T005 and T006), choose the text by the session's agent in one place (`lang.rs`)

---

## Phase 10: Polish and docs

- [ ] T062 [P] Update `docs/architecture.md` (the agent seam, the `Turns` runtime, `agent_events`, stored conversation, migration 0028), `docs/status.md` (Antigravity provider, the opt-in), `docs/usage.md` (choosing and changing the agent, the Antigravity settings and states) and `docs/vision.md` (what is now built) (FR-023)
- [ ] T063 [P] Update `docs/development.md`: `fake-agy`, `DELILAH_AGY_BIN`, and trying Antigravity in a preview
- [ ] T064 Run the quickstart in a preview (`scripts/preview.sh --fresh`), steps 1 to 6, with `ui-verifier` for the UI steps. Then run the full suite again (`cargo test --workspace`, the e2e crate, `cargo test --manifest-path app/src-tauri/Cargo.toml`, and `cd app && npx tsc --noEmit && npx vitest run`) and compare it with T008's baseline (SC-001)
- [ ] T065 High-risk review (migration, contract, process spawning, permissions): save the diff and run `security-reviewer`, `architecture-reviewer`, `contract-reviewer` and `migration-reviewer` on it, then do one round of fixes

---

## Dependencies

- Setup (T001 to T003), then US1 (T004 to T008), then Foundational (T009 to T016), then US3. US2 (T017 to T025) runs in parallel with US1 and Foundational and must finish before T030, T042 and T052.
- US3 must be done before US4 and US5. US4 and US5 touch different files (US4: preferences, api, agent_api, models, cli, UI pickers; US5: the failure paths in antigravity and agent_events, and status texts) and can run in parallel. They overlap only at T053/T032 in `agent_events.rs`, so do T053 after T045.
- US6 depends on US4 (`phase_agents` in the API and UI). US7 depends only on US1's goldens and can run any time after Foundational.
- Polish comes last.

## Parallel examples

- US1: T004, T005, T006 and T007 together (different test files).
- US2: T017 to T024 together (independent probes), then T025.
- US3 tests: T026, T027, T028 and T029 together, before T030 to T033.
- Once US3 is done: the US4 track (T041 to T050) runs alongside the US5 track (T051 to T055); US7 (T060 and T061) can also run alongside.

## Implementation strategy

1. **MVP** = Setup, US1, Foundational, US2 and US3: Antigravity runs a saving-mode autopilot task end to end, with Claude provably unchanged.
2. Then US4 (choosing the agent in the UI and CLI) and US5 (failure states) in parallel.
3. Then US6, US7 and Polish. Each phase ends with the full suite still at the baseline.
