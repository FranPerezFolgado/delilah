# Tasks: Spec H (028)

## Phase 1: Identity
- [ ] T001 Tests for `agentOf`/`taskAgent` and `AgentMark` (RED)
- [ ] T002 `agents.ts`, `AgentMark`, `Task.agent?`, `api.usageByAgent()` with test (GREEN)

## Phase 2: Usage per agent
- [ ] T003 StatusBar tests: one agent as today, two agents, three fold + popover, null windows, legacy (RED)
- [ ] T004 StatusBar + CSS + App wiring (GREEN)

## Phase 3: Agent where tasks show
- [ ] T005 Tests: header, Inbox row/detail, dialog line and `NewTask.agent`, sidebar glyph, parent shows none (RED)
- [ ] T006 Implement the five places + `i18n/en` (GREEN)

## Phase 4: Verify and docs
- [ ] T007 Preview with fake agents; ui-verifier before/target/result
- [ ] T008 `docs/status.md`, `docs/usage.md`, `docs/decisions.md`; PR against `rebump-2026-12`
