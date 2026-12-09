# Implementation Plan: Rebump subtasks (026)

**Branch**: `026-rebump-subtasks` · **Base**: `rebump-2026-12` · **Spec**: [spec.md](spec.md)

Stack: Rust (delilah-core, delilah-daemon, delilah-cli), React + TS (`app/`). No migration, no new dependency.

## Daemon and CLI
- `delilah-core/src/hierarchy.rs`: pure `check_detach(task, started)`; new `Refusal::NotASubtask` (reason `not-a-subtask`) with its messages in both languages wherever `Refusal` is mapped. Update the "never back" doc comment.
- `delilah-daemon/src/api_hierarchy.rs`: `detach` handler beside `attach`, same "started" test (status not Queued, or has a workspace). Detach and attach each write in ONE store transaction (kind, parent_task, project, Jira skip add on detach / remove on attach). Route in `api.rs`.
- Detaching the last unmerged subtask makes the parent ready: run the same readiness check/notice the merge loop uses (`pr_loop/merge.rs`) and emit the inbox event.
- `delilah-cli/src/main.rs`: `detach <KEY>`.

## UI
- `TaskHeader.tsx`: delete the legacy branch and its props. Subtask: "↳ PARENT" button before the key. Parent task: progress badge; hide agent, phase indicator, Autopilot chip; remove the ⑂ menu.
- `TaskMenu.tsx`: by `taskKind`: parent → done/reopen, copy branch, archive, delete; normal → + make parent task (only when not done), attach…; subtask → + detach. Queued tasks never reach this screen (they render `BacklogTaskView`), so attach/detach here are only disabled items with their reason. One kind-aware reopen helper (parent: plain `api.reopen`, no phase) used by the menu, the mark-done Undo and the done banner.
- `BacklogTaskView.tsx`: keeps its attach dialog; adds "Detach from KEY" for subtasks.
- `TaskScreen.tsx`: drop `legacy`. A parent has no session, so "has a workspace" must not depend on `sessions.length` (PR tab, tree, changes, preview). A parent keeps ended session tabs if it has any (not live-only) and offers no new Claude session. Overview tab labelled "Subtasks": `SubtaskList`, plus `TaskView` only when failed/setup-failed.
- `ContextPanel.tsx`: hide the "Agent" section (Autopilot, saving mode) for parent tasks.
- `SubtaskList.tsx`: summary card + actions: New subtask; Open PR (draft) opens the PR tab (its empty state already handles no-commits and gh problems); Mark PR as ready uses the PRs `TaskScreen` passes in: one draft → `api.markReady`; several drafts (submodule repos) → opens the PR tab.
- `BoardView.tsx`: crumb and parent pill from `task.parent_task` / `task.subtask_progress`.
- `PrView.tsx`: subtask base strip (`api.baseStatus` / `api.updateBranch`, reload on `prs`); parent draft shows "Mark ready" disabled with reason until `subtask_progress.ready`.

## Risks
- Spec J edits the same screens and `styles.css` in parallel: keep changes narrow; merge `origin/rebump-2026-12` before the PR and renumber decisions.
- Removing `legacy` changes subtask behaviour (live-only session tabs, Office in ⋯): covered by TaskScreen tests.

## Checks
`cargo test -p delilah-core -p delilah-daemon -p delilah-cli`; `cd app && npx tsc --noEmit && npx vitest run`; e2e UI tests (`crates/delilah-e2e/tests/ui*.rs`) because CI only runs on PRs and the header changes.
