# Tasks: 026 rebump subtasks

## Phase 1: contract
- [x] T001 Add `detach(key)` to `app/src/api.ts`

## Phase 2: daemon and CLI (US5)
- [X] T002 [P] `check_detach` + `Refusal::NotASubtask` with tests in `crates/delilah-core/src/hierarchy.rs`
- [X] T003 [P] `detach` handler (one transaction, also for `attach`), Jira skip add/remove, parent-ready check, route, tests in `crates/delilah-daemon/src/api_hierarchy.rs`, `api.rs`
- [X] T004 [P] `delilah detach <KEY>` in `crates/delilah-cli/src/main.rs`

## Phase 2: task screen (US1, US2, US5)
- [X] T005 [P] Backlog screen offers detach (`BacklogTaskView.tsx`)
- [X] T006 [P] `TaskMenu.tsx` items by kind, one kind-aware reopen helper
- [X] T007 [P] `TaskHeader.tsx`: remove legacy header; subtask crumb; parent variant
- [X] T008 [P] `TaskScreen.tsx` + `ContextPanel.tsx`: remove `legacy`; Subtasks tab; parent with no sessions keeps PR tab, tree and changes; no agent controls
- [X] T009 [P] `SubtaskList.tsx`: summary card and actions

## Phase 2: board and PR (US3, US4)
- [X] T010 [P] `BoardView.tsx` crumb and parent pill
- [X] T011 [P] `PrView.tsx` subtask base strip and disabled "Mark ready"

## Phase 3: close
- [X] T012 Full checks and UI e2e
- [X] T013 Preview verification of US1–US5
- [X] T014 `docs/status.md`, `docs/usage.md`, `docs/decisions.md`, `docs/architecture.md` if needed
