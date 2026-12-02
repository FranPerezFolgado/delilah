# Requirements Quality Checklist: Agent providers

**Purpose**: Test the spec's requirements (not the code) for parity with Claude, the provider contract, Antigravity failure states, permissions/sandbox, and agent selection and handoff
**Created**: 2026-11-26
**Feature**: [spec.md](../spec.md)
**Depth**: standard · **Audience**: reviewer, before planning

## Parity with Claude (regression risk)

- [x] CHK001 - Is "exactly as before" bounded by a list of the session kinds and features it covers (terminal and chat tasks, idea conversations, project sessions, setup, saving mode, autopilot, autofix, permissions, questions, limits, model per phase, Remote Control)? [Completeness, Spec §FR-003, §US1]
- [x] CHK002 - Is the parity check measurable (identical command line per session kind, unchanged test suites)? [Measurability, Spec §SC-001]
- [x] CHK003 - Is the reading of existing tasks and sessions as Claude specified without a manual migration? [Completeness, Spec §FR-004]
- [x] CHK004 - Is it stated that Claude keeps having no time limit, so FR-008 adds no behaviour to Claude? [Consistency, Spec §FR-008]
- [x] CHK005 - Does rewording Delilah's own prompts (FR-020) say the meaning for Claude stays the same? [Consistency, Spec §US7]

## Provider contract and common events

- [x] CHK006 - Does the list of common events cover everything the flow consumes today: permission requested and answered, question asked, usage limits, background work, code-edit detection, as well as session/turn/text/tool/result? [Completeness, Spec §FR-002]
- [x] CHK007 - Is it specified how a provider declares the capabilities it lacks (terminal, hooks, questions, permission answers, usage windows) and what the flow does for each one? [Completeness, Spec §FR-021, Key Entities]
- [x] CHK008 - Is it specified that unknown provider events are ignored without breaking the turn? [Edge Case, Spec §Edge Cases]
- [x] CHK009 - Are the requirements open enough for a third provider (Codex) to be added without touching the flow? [Coverage, Spec §Assumptions]
- [x] CHK010 - Is it defined where the conversation of an Antigravity session is kept and that it survives daemon and app restarts? [Completeness, Spec §FR-012]
- [x] CHK011 - Is it defined what Delilah logs for an Antigravity session (raw events, error output) so a failure can be diagnosed? [Gap, Observability]

## Antigravity failure states

- [x] CHK012 - Are "needs login", "quota exhausted" and "timed out" each defined with their text, whether they can be resumed, the Inbox item, the notification and the autopilot pause? [Completeness, Spec §FR-010, §FR-011, §FR-008, §US5]
- [x] CHK013 - Is quota behaviour defined both when the reset time is known and when it isn't? [Coverage, Spec §FR-011]
- [x] CHK014 - Is the behaviour defined when the process dies without a result, with and without a conversation id? [Edge Case, Spec §Edge Cases]
- [x] CHK015 - Is the behaviour defined when the daemon restarts while an Antigravity turn is running (not only between turns)? [Gap, Recovery, Spec §US3]
- [x] CHK016 - Is "installed and runnable" defined (found on PATH and answers a version call), and is it said whether a minimum `agy` version applies? [Clarity, Spec §FR-017]
- [x] CHK017 - Does recognising the login and quota errors depend on the investigation's observed outputs, and is that dependency explicit? [Dependency, Spec §US2, §SC-005]

## Permissions and sandbox (security)

- [x] CHK018 - Is it unambiguous that auto-approval is off by default, can never run without Antigravity's sandbox, and what happens if the sandbox is unavailable? [Clarity, Spec §FR-009]
- [x] CHK019 - Is "the closest Antigravity mode" for each Delilah permission preference left to the investigation's findings explicitly, rather than guessed? [Ambiguity, Spec §FR-009, §US2(c)]
- [x] CHK020 - Is it specified what happens when Antigravity needs approval and nobody can answer (manual and autopilot)? [Coverage, Spec §Edge Cases]
- [x] CHK021 - Is the clean environment for `agy` specified, so Delilah's or Claude's variables and secrets don't leak into it? [Completeness, Spec §FR-005]
- [x] CHK022 - Is it stated that Delilah writes nothing into the agent's own configuration (`~/.gemini`) or into the worktree? [Gap, Spec §FR-019]

## Agent selection and handoff

- [x] CHK023 - Is the order of precedence defined (phase agent → task agent → global default → Claude)? [Clarity, Spec §FR-014, §FR-015, §FR-016]
- [x] CHK024 - Is every task-creation entry point (UI, CLI, API, Jira import, idea proposals) listed for the agent override? [Completeness, Spec §FR-015]
- [x] CHK025 - For an agent change, is it defined which step the new session runs and what it is told (prompt, notes location), including on autopilot? [Gap, Spec §FR-024]
- [x] CHK026 - Is it defined what happens to the task's model and effort when the agent changes, given the models are per agent? [Gap, Spec §FR-018, §FR-024]
- [x] CHK027 - Are the refusal conditions for an agent change consistent with the chat/terminal runtime switch? [Consistency, Spec §FR-024]
- [x] CHK028 - Is it specified that a missing CLI blocks an agent change to that agent, as it blocks task creation? [Consistency, Spec §FR-017, §FR-024]
- [x] CHK029 - Is it unambiguous that per-phase agents only exist in saving mode, and what happens to them when saving mode is turned off? [Edge Case, Spec §FR-016, §US6]

## Acceptance criteria quality

- [x] CHK030 - Is SC-002 verifiable without a real Antigravity account (a fake `agy`)? [Measurability, Spec §SC-002, §Assumptions]
- [x] CHK031 - Can SC-004 ("tell which agent … in under 10 seconds") be checked objectively? [Measurability, Spec §SC-004]

## Notes

- 2026-11-26: every item checked after one round of spec fixes. Added: the missing common events
  (FR-002), keeping raw events and error output and recovering a turn interrupted by a restart
  (FR-012, FR-012a), the permission mode picked from the findings and no writes to the agent's
  config (FR-009), the order of precedence (FR-014), "runnable" and no minimum version (FR-017),
  the step, prompt and model on an agent change (FR-024), and per-phase agents cleared when
  saving mode goes off (FR-016).
- CHK031 is approximate on purpose: it is checked in the UI by hand.
