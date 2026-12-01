# Spec compliance — Phase 5 (User Story 3, T026-T040)

Diff range: `git diff 8ada087..b3299e1`
Spec: `specs/016-agent-providers/spec.md`, `contracts/provider.md`

---

## Covered

**FR-001** (provider abstraction, one process per turn) — `crates/delilah-agents/src/turns.rs:TurnSession`, wired in `crates/delilah-daemon/src/run.rs:spawn_session`; T031 unit tests, T039 e2e tests.

**FR-002** (common AgentEvent set, single consumer) — `crates/delilah-daemon/src/agent_events.rs:hook_for` + `spawn_pump` route every event through `hooks::apply_signal`; T029 tests every contract-table row (`agent_events.rs:433`).

**FR-005** (agy headless, clean env, worktree cwd) — `crates/delilah-agents/src/antigravity.rs:turn_command`; T027 command-line tests at `antigravity.rs:343-395` assert `-p`, `--output-format stream-json`, cwd and env.

**FR-006** (init/step_update/result mapping) — `antigravity.rs:parse_line`; T026 parser tests at `antigravity.rs:211-321` cover every fixture, including unknown events, error steps in successful turns, CodeEdited for write/replace/sed, usage, and conversation id.

**FR-007** (conversation continuation and resume) — `--conversation` flag conditional on `TurnLaunch.conversation`; T027 tests `full_command_line` and `cwd_and_clean_env`; T036 restart-recovery test at `sessions.rs:574`.

**FR-008** (model, effort, cancellation, structured output, 2 h default turn limit) — `turn_command` adds `--model`, `--effort`, `--json-schema`, `--print-timeout` (limit+60s or 0); Stop sends SIGINT then SIGKILL after 5 s; default `turn_limit_minutes=120` in `providers.rs:AgyPrefs::default`; T027 and T028 tests cover each flag and Stop/deadline paths.

**FR-009** (auto-approval opt-in, `--sandbox` always, never `--dangerously-skip-permissions`) — `antigravity.rs:turn_command:89` always appends `--sandbox`; T027:349 asserts it present and `--dangerously-skip-permissions` absent; `providers.rs:checked_agy_launch:132` refuses when `allow_unattended` is false (test at `providers.rs:286-309`). Note: Delilah writes no Antigravity config files; the inline `--settings` json carries only per-session deny rules.

**FR-012** (conversation view survives restart) — `conversation_stored.rs` writes user, agent-text and tool entries; `conversation.rs` calls it for agy sessions; T033 integration test at `agent_events.rs:504-556` checks stored entries, live text and inbox after the pump runs.

**FR-012a** (interrupted turn recorded at next start) — `sessions.rs:recover_interrupted_agy` called from `permissions.rs:reconcile_lost:248`; T036 test at `sessions.rs:574`.

**FR-013** (saving-mode handoffs, autopilot, nudges from common events) — Antigravity events route through `hooks::apply_signal`, the same code that drives Claude's saving-mode and autopilot chains; T029 tests that `TurnEnded` → `WaitingForUser` and inbox appear as Claude's `Stop` hook does.

**FR-021** (flow carries on without unsupported capabilities) — `autopilot/ask.rs:65-71` skips question cards for agy; `permissions.rs:329-335` skips permission cards; T038 tests both paths.

**T037** (409 `chat_only_agent` for terminal switch) — `runtime_api.rs:103-113`; test at `runtime_api.rs:983`.

**T040** (neutral session tab and conversation-view strings) — landed in commit `8ada087` (WP-09), before this diff range; marked [X] in tasks.md.

**SC-003** (live text within 1 s) — `turns.rs` lines are forwarded on each `next_line()` call; T028 `TurnSession` tests assert each delta arrives within 1 s of the fake writing it.

---

## Missing / Gaps

**SC-002 / T039 (b) — phased saving-mode autopilot → draft PR not e2e-tested.**
The e2e file documents at line 4-6 that this scenario is not tested: *"fake-agy replays fixed fixtures and does not support the plan/implement/review handoff signals that autopilot needs."* The spec's independent test for US3 (`e2e/tests/antigravity.rs::autopilot_to_draft_pr`) does not exist. The task T039 marks `[X]` and says "A phased saving-mode task on autopilot goes through plan, implement and review handoffs … and reaches a draft PR." The unit-level hook tests (T029, T032) cover the event path, but the end-to-end scenario that demonstrates SC-002 is absent.

This is a **stated gap**, acknowledged inline in the code. The underlying mechanism is tested at the unit level, but the acceptance criterion for US3 ("ends with a draft PR") is not covered by any automated test.

**FR-010 / FR-011 (NeedsLogin and QuotaExhausted classification) — deferred to US5 by design.**
`classify_failure` returns `FailureKind::Other` for both the `login.jsonl` and `quota.jsonl` fixtures (`antigravity.rs:286-296`; asserted by the test). The contract rows for `NeedsLogin → NeedsUser/Notification` and `QuotaExhausted → pause_on_limit` are implemented in `hook_for` and `agent_events`, but they can never be reached in this phase because `classify_failure` does not emit those variants yet. T030 explicitly defers this to US5. No issue for phase 5 conformance, but the gap is real until US5 ships.

---

## Extra (not asked by any task)

None found. The `PRINT_TIMEOUT_MARGIN` constant and the `signal_group`-via-`/bin/kill` workaround for the `unsafe` restriction are implementation details consistent with the spec; neither adds user-visible behaviour beyond what was requested.

---

## Deviates

**T039 description vs. delivered** — T039 says "a phased saving-mode task on autopilot goes through plan, implement and review handoffs (the save-notes command is typed unchanged, FR-019) and reaches a draft PR." The delivered file covers (a) live text + tool steps, (b) explicitly not covered (see Missing above), and (c) restart resume. This is a deviation from what T039 required at the e2e level.

---

## Untested

- **`agy_launch` effort field** (`providers.rs`): `effort` from `AgyPrefs` is mapped to `TurnLaunch.effort`, but no unit test in `providers.rs` asserts that it flows through to the launch struct (model is tested at `providers.rs:261`, effort is not).
- **`conversation_stored::shape`** (the `marker → tool` reshaping for the conversation API): referenced in a comment but no test asserts that the conversation API endpoint returns `kind:"tool"` entries after a restart (T033 says "tests that the conversation API returns them after a restart"; the pump integration test at `agent_events.rs:504` checks `marker` entries in the store but not the shaped output the API sends).

---

## VERDICT: WARNING — GAPS

The critical backend mechanisms for phase 5 are implemented and unit-tested. Two gaps require attention:

1. **HIGH** — SC-002 / T039 (b): the e2e test for a phased autopilot run to a draft PR is absent; the task marks it [X] but the scenario is not in the test file. The phase 5 checkpoint ("MVP; the Antigravity autopilot reaches a draft PR with the fake agent") is not demonstrably met.
2. **MEDIUM** — `effort` from `AgyPrefs` is not covered by a unit test in `providers.rs`.
3. **LOW** — `conversation_stored::shape` / the API's `tool` entries after restart are untested at the API level.

FR-010/FR-011 (login/quota classification) are intentionally deferred to US5 and are not a phase 5 finding.
