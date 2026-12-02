# Work packages — Agent providers (Claude Code and Antigravity)

Source: specs/016-agent-providers/tasks.md · 65 pending tasks · 21 packages

Path prefixes as in tasks.md: agents/ = crates/delilah-agents/src/, daemon/ = crates/delilah-daemon/src/, core/ = crates/delilah-core/src/, e2e/ = crates/delilah-e2e/, cli/ = crates/delilah-cli/src/.

## WP-01 Setup: fake agy and fixtures
- Phase: 1 Setup
- Tasks: T001, T002, T003
- Files: e2e/fixtures/agy/ok.jsonl, e2e/fixtures/agy/write_file.jsonl, e2e/fixtures/agy/run_command.jsonl, e2e/fixtures/agy/resume.jsonl, e2e/fixtures/agy/error_step_success.jsonl, e2e/src/bin/fake-agy.rs, e2e/Cargo.toml, e2e/src/env.rs
- Depends on: —
- Parallel group: 1A
- Acceptance: FR-005, FR-006 — fixtures and a `fake-agy` binary (scenarios ok, tools, login, quota, crash, hang) exist, `DELILAH_AGY_BIN` points at `bin/agy-fake` in the e2e env, and the real `agy` is tripwired
- Checks: cargo test -p delilah-e2e
- Reviewers: —

## WP-02 Pin Claude behaviour (baseline)
- Phase: 2 User Story 1
- Tasks: T004, T005, T006, T007, T008
- Files: crates/delilah-daemon/src/run.rs (tests), crates/delilah-daemon/src/lang.rs (tests), crates/delilah-daemon/src/autopilot/notes.rs (tests), crates/delilah-daemon/src/autofix/mod.rs (tests), crates/delilah-daemon/src/pr_loop/ (tests, guess: mod.rs), crates/delilah-daemon/src/hooks.rs (tests), specs/016-agent-providers/progress.md
- Depends on: —
- Parallel group: 2A
- Acceptance: FR-003, FR-004, SC-001 — snapshot and golden tests pin today's Claude command lines, prompt texts (ES and EN) and hook handling, pass without code changes, and baseline counts are recorded in progress.md
- Checks: cargo test --workspace, cargo test -p delilah-e2e, app (npx vitest run)
- Reviewers: —

## WP-03 Foundational: events and provider types
- Phase: 3 Foundational
- Tasks: T009, T010, T011
- Files: agents/events.rs, agents/claude.rs, agents/lib.rs, agents/provider.rs, core/ (AgentKind and PhaseAgents; file guess: core/agent.rs plus core/lib.rs)
- Depends on: WP-02
- Parallel group: 3A
- Acceptance: FR-002 — `Signal` moved with no behaviour change (WP-02 tests green), `AgentEvent`, `FailureKind`, `Capabilities`, `AgentKind` (kebab-case, FromStr rejects unknown) and `PhaseAgents` exist with tests, `capabilities(kind)` works
- Checks: cargo test -p delilah-agents, cargo test -p delilah-core, cargo test --workspace
- Reviewers: contract, architecture

## WP-04 Foundational: migration 0028 and store
- Phase: 3 Foundational
- Tasks: T012, T013
- Files: crates/delilah-daemon/migrations/0028_agent_provider.sql, core/task.rs, core/store_sessions.rs, daemon/store.rs, daemon/store_sessions.rs
- Depends on: WP-03
- Parallel group: 3B
- Acceptance: FR-001, FR-004 — nullable `tasks.agent`, `tasks.phase_agents`, `tasks.agent_model`, `sessions.agent` exist, NULL reads as Claude, and the new fields round-trip through the store
- Checks: cargo test -p delilah-core, cargo test -p delilah-daemon
- Reviewers: migration, contract

## WP-05 Foundational: Runtime::Turns variant
- Phase: 3 Foundational
- Tasks: T014
- Files: agents/runtime.rs, agents/turns.rs, daemon/session_api.rs, daemon/conversation.rs, daemon/terminal.rs, daemon/runtime_api.rs, daemon/run.rs, daemon/hooks.rs, daemon/stream_events.rs, daemon/archive.rs, daemon/permissions.rs, daemon/live.rs, daemon/setup.rs
- Depends on: WP-03
- Parallel group: 3B
- Acceptance: FR-002 — every `Runtime` match site has a `Turns` arm, `as_pty()`/`as_stream()` return None for it, and a test calls each public `Runtime` method on a Turns runtime without a panic
- Checks: cargo test -p delilah-agents, cargo test -p delilah-daemon
- Reviewers: architecture

## WP-06 Foundational: config and API payloads
- Phase: 3 Foundational
- Tasks: T015, T016
- Files: daemon/config.rs, daemon/api.rs, app/src/api.ts, app/src/api.test.ts
- Depends on: WP-04
- Parallel group: 3C
- Acceptance: FR-001, FR-009 — `agy_bin` is read from `DELILAH_AGY_BIN`, task and session payloads always carry `agent` ("claude" when NULL) plus the optional fields, and a contract test type-checks the payload against `api.ts`
- Checks: cargo test -p delilah-daemon, app (cd app && npx tsc --noEmit && npx vitest related --run src/api.test.ts)
- Reviewers: contract

## WP-07 Antigravity headless spike
- Phase: 4 User Story 2
- Tasks: T017, T018, T019, T020, T021, T022, T023, T024, T025
- Files: e2e/fixtures/agy/login.jsonl, e2e/fixtures/agy/login.stderr, e2e/fixtures/agy/quota.jsonl, docs/archive/spikes/2026-11-26-antigravity-headless.md, specs/016-agent-providers/research.md, docs/decisions.md
- Depends on: WP-01
- Parallel group: 4A
- Acceptance: FR-023 — every probe (a) to (g) has an observed answer with the `agy` version, `research.md` "Still open" is empty, and D1 to D13 are in decisions.md
- Checks: none (docs and fixtures; probes run in a scratch folder outside the repo, never in ~/.gemini)
- Reviewers: —

## WP-08 Antigravity adapter and TurnSession
- Phase: 5 User Story 3
- Tasks: T026, T027, T028, T030, T031
- Files: agents/antigravity.rs, agents/turns.rs, agents/runtime.rs, agents/lib.rs, e2e/fixtures/agy/ (read)
- Depends on: WP-01, WP-05, WP-07
- Parallel group: 5A
- Acceptance: FR-005, FR-006, FR-007, FR-009, SC-003 — parser, command line (sandbox always, never skip-permissions, clean env), and per-turn process with log tee, stop, deadline and crash detection pass against `fake-agy`
- Checks: cargo test -p delilah-agents
- Reviewers: security, architecture

## WP-09 Neutral session names in the UI
- Phase: 5 User Story 3
- Tasks: T040
- Files: app/src/chain.ts, app/src/components/ConversationView.tsx, app/src/components/ToolCard.tsx (guess), app/src/i18n/en/ConversationView.ts, app/src/i18n/es/ConversationView.ts (guess), app/src/components/ConversationView.test.tsx, app/src/components/SessionChain.test.tsx
- Depends on: WP-06
- Parallel group: 5A
- Acceptance: FR-013 — the tab name and conversation strings use the session's agent name and unknown agy tools fall back to the generic card
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: —

## WP-10 Daemon event pump, stored conversation, provider resolution
- Phase: 5 User Story 3
- Tasks: T029, T032, T033, T034
- Files: daemon/agent_events.rs, daemon/stream_events.rs, daemon/hooks.rs, daemon/live.rs, daemon/conversation_stored.rs, daemon/conversation.rs, daemon/providers.rs
- Depends on: WP-08, WP-04, WP-06
- Parallel group: 5B
- Acceptance: FR-001, FR-006, FR-009, FR-012 — `AgentEvent` maps to `(Signal, hook)` per contracts/provider.md and applies state, conversation entries survive a restart, and `agent_for` resolves phase, task, pref, Claude
- Checks: cargo test -p delilah-daemon
- Reviewers: architecture

## WP-11 Spawn wiring, recovery, e2e for Antigravity
- Phase: 5 User Story 3
- Tasks: T035, T036, T037, T038, T039
- Files: daemon/run.rs, daemon/sessions.rs, daemon/runtime_api.rs, daemon/autopilot/ask.rs, daemon/permissions.rs, e2e/tests/antigravity.rs
- Depends on: WP-10, WP-02
- Parallel group: 5C
- Acceptance: FR-001, FR-009, FR-012a, FR-013, FR-019, FR-021, SC-002, SC-003 — an Antigravity session spawns (refused without opt-in or CLI), terminal runtime returns 409 `chat_only_agent`, restart marks interrupted sessions resumable, and the phased autopilot e2e reaches a draft PR; WP-02 snapshots still green
- Checks: cargo test -p delilah-daemon, cargo test -p delilah-e2e, cargo test --workspace
- Reviewers: contract, security, architecture

## WP-12 Agent choice backend
- Phase: 6 User Story 4
- Tasks: T041, T042, T043, T044
- Files: daemon/preferences.rs, daemon/providers.rs, daemon/state.rs, daemon/agent_api.rs, daemon/api.rs, daemon/jira_import.rs, daemon/proposals.rs, daemon/models.rs
- Depends on: WP-11
- Parallel group: 6A
- Acceptance: FR-014, FR-015, FR-018, FR-024 — validated prefs, `GET /api/v1/agents`, `agent`/`agent_model`/`phase_agents` accepted on create and PATCH with 409 `agent_unavailable`/`antigravity_not_allowed`, model choice per agent
- Checks: cargo test -p delilah-daemon
- Reviewers: contract, security

## WP-13 Change agent endpoint and CLI
- Phase: 6 User Story 4
- Tasks: T045, T046
- Files: daemon/agent_api.rs, daemon/lang.rs, daemon/run.rs, cli/main.rs, e2e/tests/tasks.rs
- Depends on: WP-12
- Parallel group: 6B
- Acceptance: FR-017, FR-022, SC-004 — `POST /tasks/{key}/agent` refuses the listed states and otherwise saves notes, stops, switches and starts a new session from the notes; CLI `--agent`, `task agent` and `agents` work
- Checks: cargo test -p delilah-daemon, cargo test -p delilah-e2e, cargo test -p delilah-cli
- Reviewers: contract, architecture

## WP-14 Agent choice UI
- Phase: 6 User Story 4
- Tasks: T047, T048, T049, T050
- Files: app/src/api.ts, app/src/components/NewTaskDialog.tsx, app/src/components/SettingsView.tsx, app/src/components/TaskHeader.tsx, app/src/components/SessionChain.tsx, app/src/i18n/en/NewTaskDialog.ts, app/src/i18n/en/SettingsView.ts, app/src/i18n/en/TaskHeader.ts, app/src/components/NewTaskDialog.test.tsx, app/src/components/SettingsView.test.tsx, app/src/components/TaskHeader.test.tsx (guess)
- Depends on: WP-12
- Parallel group: 6B
- Acceptance: FR-009, FR-014, FR-015, FR-018, FR-022, SC-004 — agent picker, Settings (default agent, opt-in with warning, CLI status), agent badge and "Change agent…" with disabled reasons
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: contract

## WP-15 Failure states backend
- Phase: 7 User Story 5
- Tasks: T051, T052, T053, T054
- Files: agents/antigravity.rs, daemon/agent_events.rs, daemon/stream_events.rs, e2e/tests/antigravity.rs, e2e/fixtures/agy/login.jsonl, e2e/fixtures/agy/quota.jsonl
- Depends on: WP-11, WP-07, WP-13
- Parallel group: 7A
- Acceptance: FR-008, FR-010, FR-011, SC-005 — login, quota and timeout classify correctly and surface as their own state, Inbox item and notification; quota pauses autopilot with `resume_at`; e2e covers login, quota and hang scenarios
- Checks: cargo test -p delilah-agents, cargo test -p delilah-daemon, cargo test -p delilah-e2e
- Reviewers: security

## WP-16 Failure states UI
- Phase: 7 User Story 5
- Tasks: T055
- Files: app/src/components/TaskHeader.tsx (guess), app/src/components/InboxView.tsx (guess), app/src/i18n/en/TaskHeader.ts (guess), app/src/i18n/en/InboxView.ts (guess), matching .test.tsx files (guess)
- Depends on: WP-15, WP-14
- Parallel group: 7B
- Acceptance: FR-008, FR-010, FR-011 — status line and Inbox item show needs-login, quota-exhausted and timed-out in ES and EN
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: —

## WP-17 Per-phase agents backend
- Phase: 8 User Story 6
- Tasks: T056, T057, T059
- Files: daemon/handoff.rs, daemon/store.rs, daemon/run.rs, e2e/tests/antigravity.rs
- Depends on: WP-12, WP-11
- Parallel group: 8A
- Acceptance: FR-016 — each handoff step session uses `agent_for(task, step)`, turning saving mode off clears `phase_agents`, and e2e runs plan on Claude fake and implement/review on `fake-agy`
- Checks: cargo test -p delilah-daemon, cargo test -p delilah-e2e
- Reviewers: —

## WP-18 Per-phase agents UI
- Phase: 8 User Story 6
- Tasks: T058
- Files: app/src/components/TaskHeader.tsx, app/src/components/NewTaskDialog.tsx, app/src/i18n/en/TaskHeader.ts, app/src/i18n/en/NewTaskDialog.ts, app/src/components/TaskHeader.test.tsx (guess), app/src/components/NewTaskDialog.test.tsx
- Depends on: WP-14, WP-16
- Parallel group: 8A
- Acceptance: FR-016 — phase agent selectors appear only on saving-mode tasks, in TaskHeader and NewTaskDialog
- Checks: app (cd app && npx tsc --noEmit && npx vitest related --run <files>)
- Reviewers: —

## WP-19 Agent-neutral prompts
- Phase: 9 User Story 7
- Tasks: T060, T061
- Files: daemon/lang.rs, daemon/autopilot/notes.rs, daemon/autofix/mod.rs, daemon/pr_loop/ (guess: mod.rs)
- Depends on: WP-02, WP-11, WP-13
- Parallel group: 9A
- Acceptance: FR-020, SC-006 — no `AskUserQuestion`, `TodoWrite` or "Claude" in any text written for an Antigravity session; WP-02 goldens still pass for Claude
- Checks: cargo test -p delilah-daemon
- Reviewers: —

## WP-20 Docs
- Phase: 10 Polish
- Tasks: T062, T063
- Files: docs/architecture.md, docs/status.md, docs/usage.md, docs/vision.md, docs/development.md
- Depends on: WP-19, WP-16, WP-18, WP-17
- Parallel group: 10A
- Acceptance: FR-023 — docs describe the agent seam, Turns runtime, migration 0028, choosing and changing the agent, Antigravity opt-in and states, `fake-agy` and `DELILAH_AGY_BIN`
- Checks: none (docs)
- Reviewers: —

## WP-21 Final verification and review
- Phase: 10 Polish
- Tasks: T064, T065
- Files: specs/016-agent-providers/progress.md, specs/016-agent-providers/quickstart.md (read)
- Depends on: WP-20
- Parallel group: 10B
- Acceptance: SC-001 — quickstart steps 1 to 6 pass in a preview, the full suite matches WP-02's baseline, and one round of fixes follows the four reviewers
- Checks: cargo test --workspace, cargo test -p delilah-e2e, cargo test --manifest-path app/src-tauri/Cargo.toml, app (cd app && npx tsc --noEmit && npx vitest run)
- Reviewers: security, architecture, contract, migration
