# Feature Specification: Agent providers (Claude Code and Antigravity)

**Feature Branch**: `016-agent-providers`
**Created**: 2026-11-26
**Status**: Draft
**Input**: User description: "Multi-agent support in Delilah (Claude Code + Antigravity). Today the task flow (plan → review → refine → code → review → refine → compare with the plan → PR) is tied to Claude Code. I want to launch each task, or each phase, with Antigravity (CLI `agy`) and have it work exactly the same: same flow, same tracking in the UI, same result (PR opened). Introduce an agent-provider abstraction and add Antigravity as a second provider, without changing today's behaviour with Claude." (LIBRE-44; full notes in `~/.delilah/tasks/LIBRE-44/notes.md`)

Builds on the vision's planned agent adapter (`docs/vision.md`, "More agents") and on
chat mode (`specs/006-chat-view`), the runtime where the daemon owns a headless agent
process and the UI shows its conversation instead of a terminal. Today everything
that drives a task (status, phase, saving-mode handoffs, autopilot, the Inbox, usage
limits, the conversation view) is derived from Claude Code's hooks, transcripts and
stream. Antigravity has no hooks Delilah can install; its headless mode
(`agy -p … --output-format stream-json`) reports a run as a stream of events
(`init`, `step_update`, `result`). So each provider has to turn what it reports into
the same internal signals, and the rest of Delilah consumes only those.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Claude works exactly as before (Priority: P1)

The user keeps working as today: terminal and chat-mode tasks, idea conversations,
project sessions, saving mode, autopilot, CI autofix, permissions and question cards,
usage-limit pauses, model per phase. Nothing they see or rely on has changed, even
though Claude now runs behind the provider abstraction.

**Why this priority**: Delilah is used daily to build itself; a regression in the
Claude path breaks the tool that builds this feature.

**Independent Test**: run the full existing test suites (Rust workspace, desktop
shell, web UI, end-to-end) with no test changed except for renamed internals; compare
the command line Delilah gives `claude` for each kind of session before and after.

**Acceptance Scenarios**:

1. **Given** a task with no provider chosen and no global default set, **When** it
   starts, **Then** it runs with Claude Code, with the same command line, settings
   file, hooks and runtime as before this feature.
2. **Given** any existing task stored before the upgrade, **When** it is reopened or
   resumed, **Then** it is treated as a Claude task and resumes its conversation.
3. **Given** the existing end-to-end suite, **When** it runs, **Then** every scenario
   passes unchanged.

---

### User Story 2 - Learn how Antigravity behaves headless (Priority: P1)

Before building the provider, a short hands-on investigation of `agy` answers what the
design depends on, and its findings are recorded with the `agy` version:
(a) the exact events and fields of `stream-json` output, including tool calls (name
and input), text deltas and usage; (b) whether a long-lived process can take further
turns (`--input-format stream-json`) or each turn is a new process resumed with
`--conversation`; (c) what happens in print mode when a tool needs approval, for each
`--mode` and with `--sandbox`; (d) the output when not logged in and when the quota
is exhausted (text, exit code, whether a reset time is given); (e) how cancelling a
run behaves (signal, partial result); (f) whether `--json-schema` output arrives in
`result.structured_output`; (g) which commands and skills `agy` expands in print mode
and where it looks for them.

**Why this priority**: every later story depends on these answers; the chat-view
feature showed that guessing a CLI's headless behaviour is costly.

**Independent Test**: someone reading the findings gets a yes/no or an observed
behaviour for each of (a)–(g), with the `agy` version.

**Acceptance Scenarios**:

1. **Given** the investigation is done, **When** someone reads the findings, **Then**
   each of (a)–(g) has an observed answer and the `agy` version.
2. **Given** a finding rules out part of this spec (for instance no way to answer a
   permission headless), **When** the work is planned, **Then** the decisions log
   records what was cut or changed and why.

---

### User Story 3 - Run a task on autopilot with Antigravity (Priority: P1)

The user creates a task on a project with a phased workflow, picks Antigravity as its
agent and launches it on autopilot. Antigravity plans, implements and reviews in the
task's worktree; the task screen shows its conversation live (text, steps, tool
activity), the status and phase move as they do with Claude, the saving-mode chain
shows each step, and at the end a draft PR is open with the agent's title and body.

**Why this priority**: it is the goal of the feature: the same flow and the same
result with another agent.

**Independent Test**: on a fixture project with a phased workflow, run a task with
Antigravity on autopilot (or a fake `agy` that prints canned events) and check that
it reaches "PR opened" with every phase recorded in the history.

**Acceptance Scenarios**:

1. **Given** a phased project and a task set to Antigravity on autopilot, **When** it
   starts, **Then** `agy` runs in the task's worktree and the task goes through plan,
   implement and review, each in its own session, and ends with a draft PR.
2. **Given** an Antigravity session is working, **When** the user opens the task,
   **Then** they see its conversation with live text, each tool step as a card (a
   generic card for tools Delilah does not know), and a working indicator.
3. **Given** an Antigravity turn ends, **When** the task is not on autopilot, **Then**
   the task waits for the user as a Claude task does (Inbox item, notification), and
   a message typed in the conversation continues the same Antigravity conversation.
4. **Given** an Antigravity session is working, **When** the user presses Stop,
   **Then** the run is cancelled, the turn ends, and the session can be continued.
5. **Given** the daemon restarts while an Antigravity task is between turns, **When**
   the task is resumed, **Then** it continues the same Antigravity conversation.
6. **Given** an Antigravity turn runs longer than the time limit (2 hours unless
   changed in Settings), **When** the limit is reached, **Then** the run is stopped and the task shows it timed out, as a
   resumable failure.

---

### User Story 4 - Choose the agent (Priority: P2)

In Settings the user picks the default agent for new tasks. When creating a task
(from the UI, the CLI, a Jira import or an idea proposal) they can override it for
that task. Agents whose CLI is not installed are shown disabled, with the reason.

**Why this priority**: without a choice the second provider can't be used; the
default keeps today's behaviour for everyone who never touches it.

**Independent Test**: with only `claude` installed, Antigravity appears disabled in
Settings and on task creation; with both installed, a task created with Antigravity
runs `agy`, and one created without a choice uses the default.

**Acceptance Scenarios**:

1. **Given** no default has ever been set, **When** a task is created without a
   choice, **Then** it uses Claude Code.
2. **Given** the default is Antigravity, **When** a task is created without a choice,
   **Then** it uses Antigravity; **When** it is created with Claude chosen, **Then**
   it uses Claude.
3. **Given** `agy` is not installed (or not runnable), **When** the user opens
   Settings or the new-task form, **Then** Antigravity is disabled with "not
   installed", and the API refuses a task with Antigravity with a clear error.
4. **Given** a task's agent, **When** the user looks at the task, its sessions or the
   task list, **Then** they can tell which agent runs it.
5. **Given** Antigravity is chosen, **When** the user picks a model or effort,
   **Then** the choices are Antigravity's own, not Claude's.
6. **Given** a Claude task whose turn has ended, **When** the user switches it to
   Antigravity, **Then** Claude writes its notes, its session becomes a finished tab,
   and a new Antigravity session starts in the same worktree pointed at the notes.
7. **Given** a session is working, **When** the user tries to switch the agent,
   **Then** it is refused with "wait for the turn to end or press Stop".

---

### User Story 5 - Clear states for login and quota (Priority: P2)

When Antigravity is not logged in, the task does not show a generic failure: it shows
"Antigravity needs login" with how to fix it (log in with `agy` in a terminal), and
can be resumed once done. When the Antigravity quota is used up, the task shows
"Antigravity quota exhausted" (with the reset time if known) instead of a failure,
and is resumable.

**Why this priority**: the free plan has a weekly limit and login expires; a generic
failure would make these normal situations look like bugs.

**Independent Test**: with a fake `agy` that prints the observed "authentication
required" output, the task ends in the login state with the hint; with one that
prints the quota output, it ends in the quota state.

**Acceptance Scenarios**:

1. **Given** `agy` is not logged in, **When** an Antigravity task starts, **Then** the
   task shows "needs login in Antigravity" with the fix, an Inbox item and one
   notification, and autopilot pauses with that reason.
2. **Given** the user has logged in, **When** they resume the task, **Then** it
   carries on from where it stopped.
3. **Given** the quota is exhausted mid-task, **When** the run ends, **Then** the task
   is paused with "Antigravity quota exhausted" (and the reset time when the CLI
   gives one), and resumes by itself after that time if known, or by hand otherwise.

---

### User Story 6 - Different agents per phase (Priority: P3)

On a task in saving mode (each phase in its own session), the user picks the agent per
phase: for example plan with Claude, implement with Antigravity, review with Claude.
The chain shows which agent ran each step.

**Why this priority**: useful (one agent reviews another's work) and cheap once each
phase is its own session; not needed for the main goal.

**Independent Test**: a saving-mode task with plan = Claude and review = Antigravity
runs `claude` for the plan session and `agy` for the review session.

**Acceptance Scenarios**:

1. **Given** a saving-mode task with an agent set for a phase, **When** that phase's
   session starts, **Then** it runs with that agent; phases without one use the
   task's agent.
2. **Given** a task not in saving mode, **When** the user looks for per-phase agents,
   **Then** the option is not offered (one session runs all phases with one agent).

---

### User Story 7 - Prompts any agent can follow (Priority: P3)

The text Delilah writes itself (autopilot notes, CI autofix, resume after a limit,
PR comment forwarding) no longer names Claude-only tools. Where a provider needs
different wording, the provider supplies it, not the workflow. The project's own
commands and skills are the user's business and are sent as they are.

**Why this priority**: required for Antigravity sessions to follow the same flow;
it changes text, not behaviour, for Claude.

**Independent Test**: list every text Delilah writes into a prompt and check that
none names a Claude-only tool outside the Claude provider.

**Acceptance Scenarios**:

1. **Given** an Antigravity session on autopilot, **When** it starts a phase, **Then**
   the text Delilah adds to the prompt names no Claude-only tool; the project's
   command is sent as configured.
2. **Given** a Claude session, **When** it receives the same prompts, **Then** their
   meaning is unchanged (Claude-specific parts come from the Claude provider).

---

### Edge Cases

- `agy` is uninstalled after a task was created with it: starting or resuming that
  task fails with "Antigravity not installed", not a generic spawn error.
- The installed `agy` prints events Delilah does not know: they are ignored, and the
  run still ends correctly on its `result`.
- The `agy` process dies without a `result`: the turn ends as a failure with the
  last error output, and the session is resumable if a conversation id was seen.
- A task's agent is changed while its session is working, or has a question or
  permission waiting: the change is refused with "wait for the turn to end or press
  Stop", as the chat/terminal switch does (FR-024).
- The save-notes step of an agent change fails or the outgoing session is not live:
  the new session starts anyway from the worktree and whatever notes exist.
- Antigravity needs a permission in a mode where nobody can answer (autopilot): the
  task pauses with that reason, as autopilot does with Claude permission prompts.
- The terminal view and features that need it (attach, switching to the terminal
  runtime, Remote Control, Claude's status line) are not available for an Antigravity
  session; the UI says so instead of failing.
- The project's workflow command does not exist in the agent's setup: the agent
  answers as it would to any unknown command, and the task follows its normal path
  (stall, nudge, pause on autopilot); Delilah does not check it beforehand (FR-019).
- An idea conversation or a project session is started while the default agent is
  Antigravity: these stay on Claude in this feature (see Assumptions).

## Clarifications

### Session 2026-11-26

- Q: When can Antigravity auto-approve every permission? → A: Only with Antigravity's own `--sandbox`, which Delilah always adds when auto-approval is on (FR-009).
- Q: How does an Antigravity task get the project's workflow commands? → A: First answered "a command per agent"; then superseded by the user: their own setup already adapts every skill and agent to Antigravity (and Codex), so Delilah sends the same commands unchanged and works only on what it launches (FR-019).
- Q: Can a task's agent be changed after creation, and how? → A: Yes, at any time except mid-turn or with an ask waiting, as a handoff: save-notes in the outgoing session, then a new session with the new agent in the same worktree, seeded with the notes; conversations are never transferred between agents (what Conductor and Vibe Kanban do too) (FR-024).
- Q: (Plan) Headless `agy` runs tools without asking; how is FR-009 kept? → A: Antigravity is unavailable until "Allow Antigravity to run without asking" is on; then `--sandbox` plus proven deny rules, never `--dangerously-skip-permissions` (research D6).
- Q: Default time limit for an Antigravity turn? → A: 2 hours per turn, configurable in Settings, 0 = no limit; Claude unchanged (FR-008).

## Requirements *(mandatory)*

### Functional Requirements

**Abstraction and Claude**

- **FR-001**: Delilah MUST run every agent session through a provider, chosen per
  session, that covers launching in a working folder, sending a turn, continuing or
  resuming a conversation, cancelling, a time limit, structured output, model and
  effort, permissions, and usage reporting where the agent gives it.
- **FR-002**: Each provider MUST translate what its agent reports into one common set
  of events (session started, turn started, text, step/tool call and its result,
  code edited, permission requested, question asked, background work started and
  ended, turn ended, turn failed with a reason, usage and limits, conversation id);
  a provider that cannot report one of them says so, and the flow does without it
  (FR-021). Task status,
  phases, saving mode, autopilot, CI autofix, the Inbox and the UI MUST consume only
  those events.
- **FR-003**: The Claude provider MUST keep today's behaviour exactly: same command
  lines, settings file and hooks, terminal and chat runtimes, transcripts,
  permission and question cards, status line, usage-limit pauses and Remote Control.
- **FR-004**: Existing tasks and sessions MUST be read as Claude after the upgrade,
  with no manual migration.

**Antigravity provider**

- **FR-005**: The Antigravity provider MUST run `agy` headless with stream-json
  output, with its working folder set to the task's worktree and the same clean
  environment rules Delilah uses for Claude.
- **FR-006**: It MUST map the `init`, `step_update` and `result` events (and others
  found by the investigation) to the common events, including tool names and inputs
  where reported, live text, usage and the conversation id.
- **FR-007**: It MUST continue a conversation across turns, phases that share a
  session, and daemon restarts, using the conversation id.
- **FR-008**: It MUST support the configured model and effort, cancellation from
  Stop, structured output for the phases that need it, and a time limit per turn:
  2 hours by default, set in Settings (0 means no limit). A turn that reaches it is
  stopped and the task shows a resumable "timed out" failure. Claude sessions keep
  having no limit.
- **FR-009**: It MUST NOT auto-approve all permissions by default. Auto-approval MUST
  be an Antigravity setting, off by default; when it is on, every Antigravity run MUST
  also be sandboxed with Antigravity's own sandbox, and a run that cannot be
  sandboxed MUST NOT auto-approve. Because headless `agy` never asks for approval
  (observed, research D6), "auto-approval" means "Allow Antigravity to run without
  asking": until the user turns it on, Antigravity cannot be selected or started; when
  on, every run adds `--sandbox` and the deny rules the investigation proves work, and
  never `--dangerously-skip-permissions`. Recorded in the decisions log. Delilah MUST NOT write into Antigravity's own configuration;
  anything per session goes in a per-session settings argument.
- **FR-010**: It MUST recognise "authentication required" and show the task as
  needing an Antigravity login, with the fix, as a resumable state, not a failure.
- **FR-011**: It MUST recognise quota exhaustion and pause the task with its own
  reason, resuming by itself at the reset time when known.
- **FR-012**: Antigravity sessions MUST show in the conversation view (live text,
  step cards, working indicator); the conversation history MUST survive a restart of
  the daemon and of the app. Each session's raw events and error output MUST be
  kept in the task's folder, as terminal scrollback is today.
- **FR-012a**: If the daemon stops while an Antigravity turn is running, the turn
  MUST be recorded as interrupted at the next start, and the session MUST be
  resumable from its conversation id (or started fresh if none was seen).
- **FR-013**: Saving-mode handoffs, autopilot stalls, nudges, outcome file and
  finish, and the "plan session edited code" rule MUST work for Antigravity sessions
  from the common events.

**Selection**

- **FR-014**: Settings MUST offer a default agent for new tasks; unset means Claude.
  A session's agent is, in order: its phase's agent (FR-016), the task's agent, the
  default from Settings, Claude.
- **FR-015**: Task creation (UI, CLI, API, Jira import, idea proposals) MUST accept
  an agent that overrides the default; the task stores it.
- **FR-024**: The user MUST be able to change a task's agent at any time, except while
  its primary session is working or has a question or permission waiting (refused,
  as the runtime switch is). The change MUST be a handoff: if the primary session is
  live, Delilah types the save-notes command (when the `save-notes` preference is on),
  then stops it and starts a new primary session with the new agent in the same
  worktree, told where the notes are. The old session stays in the task as a
  finished, reopenable tab with its own agent. A conversation is never moved from
  one agent to another. Pending per-phase agents (FR-016) are kept. The new session
  carries on the same step (and the same autopilot run, if any); Delilah tells it,
  in provider-neutral text, to continue the task from the notes. The task's model and
  effort reset to the new agent's default unless the user picks one in the same
  change.
- **FR-016**: On a saving-mode task the user MUST be able to set an agent per phase;
  a phase without one uses the task's agent. Turning saving mode off clears them.
- **FR-017**: At start, and when Settings is opened, Delilah MUST check which agent
  CLIs are installed and runnable (found on the agent's PATH and answering a
  version call), show the missing ones disabled with the reason, and refuse to start
  a session with, create a task with, or change a task to a missing one, with a clear
  error. No minimum version is enforced; the version tested is recorded in the docs.
- **FR-018**: Model (and effort) choices MUST be those of the session's agent.

**Prompts**

- **FR-019**: A project's workflow commands (single start, and plan, implement and
  review for a phased workflow) and the commands Delilah types at fixed points (the
  save-notes command at a handoff) MUST be sent unchanged to whichever agent runs
  the session. Delilah MUST NOT install, translate or check an agent's skills,
  commands or instructions: the user's own setup provides them for each agent.
- **FR-020**: The text Delilah writes itself (autopilot notes, CI autofix, resume
  after a limit, PR comment forwarding) MUST NOT name Claude-only tools outside the
  Claude provider; parts that differ per agent MUST come from the provider.
- **FR-021**: Where a provider cannot do a step the flow relies on (for example
  answering a question card), the provider MUST say so and the flow MUST carry on
  without it, as described for that step.

**Visibility and docs**

- **FR-022**: The task, its sessions, the session chain and the history MUST show
  which agent ran each session.
- **FR-023**: The investigation findings, the decisions taken (including anything
  cut), and the architecture, status and usage docs MUST be updated.

### Key Entities

- **Agent provider**: an agent Delilah can run (Claude Code, Antigravity): its CLI,
  whether it is installed, its models and efforts, what it supports (terminal,
  hooks, questions, permission answers, structured output, usage windows).
- **Agent choice**: the global default, the task's agent, and optional per-phase
  agents; the session records the agent it actually ran with.
- **Common agent event**: the provider-neutral events that drive status, phases and
  the UI.
- **Agent conversation**: the provider's conversation id per session, used to
  continue and resume.
- **Agent blocking state**: needs login, quota exhausted (with optional reset time),
  timed out; each resumable.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the existing tests and end-to-end scenarios pass, and the
  command line given to `claude` is identical for every session kind.
- **SC-002**: A task on a phased fixture project, run with Antigravity on autopilot,
  ends with a draft PR open and plan, implement and review recorded, with no manual
  step.
- **SC-003**: The live text of an Antigravity session appears in the conversation
  within 1 second of the agent producing it.
- **SC-004**: A user can tell which agent runs a task, and why an agent is
  unavailable, in under 10 seconds, without reading logs.
- **SC-005**: Login and quota problems are shown as their own states in 100% of the
  cases the investigation reproduced, never as a generic failure.
- **SC-006**: No text Delilah writes outside a provider names a Claude-only tool.

## Assumptions

- Antigravity sessions run only in the chat (headless) runtime: `agy` has no hooks
  Delilah can install, so a terminal session could not drive the task's state. The
  terminal view, attach, the runtime switch and Remote Control are not offered for
  them.
- Idea conversations, project sessions and the "task from idea" flow stay on Claude
  in this feature (they rely on Claude-specific settings and skills); the provider
  interface leaves room to move them later.
- Antigravity's question tool, if any, is not mapped to question cards unless the
  investigation finds a way to answer it headless; without it the agent asks in
  text and the turn ends, waiting for the user (on autopilot the note tells it to
  pick the recommended option, as today).
- Per-phase agents need saving mode, since only then is each phase its own session.
- Auth is the cached account login of `agy`; API-key auth is out of scope, but the
  provider settings leave room for it.
- The user's machine already has each agent's skills, commands, agents and
  instructions set up (their own setup, kept outside Delilah). Delilah only decides
  how it launches and follows each agent.
- Codex is the likely next provider; the provider interface and the agent choice
  must let it be added without touching the flow, but it is not built here.
- Out of scope: installing or translating skills for an agent, task queues or a night daemon, changing the phase flow, the Jira
  integration, portable context (translating skills and instructions between
  agents, vision "Portable context").
- The end-to-end tests use a fake `agy` script that prints canned events, never a
  real account.
- Usage windows for Antigravity are shown only if the CLI reports them; Claude's
  five-hour and seven-day windows are not shown for Antigravity sessions.
