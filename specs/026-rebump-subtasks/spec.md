# Feature Specification: Rebump: parent tasks and subtasks (Spec I)

**Feature Branch**: `026-rebump-subtasks`
**Created**: 2026-12-08
**Status**: Approved (autopilot)
**Input**: Spec I of `docs/redesign/specs-plan.md`. The mock `rebump-2026-12.html` is structure and flow only; the current app look wins.

## What exists today

Parent tasks work end to end (specs 012 and 013, decisions 102 and 103): kinds, integration branch, sidebar nesting with an N/M badge, "New subtask", draft parent PR, "Mark ready" once all subtasks merged, convert, attach, Jira sub-task import. Spec B (023) left parent and subtask screens on the old one-row header ("until spec I", decision 127). **Sidebar nesting and the Jira import are already done and do not change.**

## User Scenarios & Testing

### US1 - The parent task screen has no agent (P1)
1. **Given** a started parent task, **then** the header is the two-row header: key, title, "Parent task · N/M" badge and the ⋯ menu; no agent name, phase indicator, Autopilot chip or session switch.
2. **Given** that screen, **then** the first tab is **Subtasks** (instead of "Task"), followed by PR; there is no Office tab. Files opened from the tree, Changes and plain terminals still open as tabs, as today. This holds with no session at all (the normal case for a parent); no new Claude session is offered, and ended sessions it may already have stay reachable.
3. **Given** the Subtasks tab, **then** it shows: a summary card (N/M merged, "No agent: the parent task only integrates", the branch, a progress bar), the subtask list (with the Jira banner and skipped list as today), and the actions **New subtask**, **Open PR (draft)** (only while it has no PR) and **Mark PR as ready** (only with a draft PR; disabled with the reason until every subtask is merged; with several draft PRs, one per submodule repo, it opens the PR tab).
4. **Given** its ⋯ menu, **then** it offers mark as done (or reopen when done), copy branch name, archive and delete; no Office, Autopilot, saving mode or phase reopen. Archive/delete with live subtasks keep being refused with the reason.
5. **Given** a parent task that is failed or setup-failed, **then** the recovery controls of today stay available.

### US2 - A subtask looks like any task, plus where it belongs (P1)
1. **Given** a started subtask, **then** it uses the same two-row header and tabs as a normal task, with a "↳ PARENT" button before the key that opens the parent task. The legacy header is removed.

### US3 - The board shows the hierarchy (P1)
1. A subtask card shows "↳ n" (the parent key; `LIBRE-` is dropped) with the tooltip "Subtask of KEY".
2. A parent task card shows "Parent task · N/M merged" ("Parent task · 0 subtasks" when none counts) instead of the plain status; a failed parent still shows its status too.

### US4 - The PR tab of a subtask and of a parent (P2)
1. **Given** a started subtask, **then** its PR tab shows how far it is from the parent branch: "N commits behind" with **Update branch** (merge, never rebase; result in a toast), or "Up to date". Nothing is shown while unknown.
2. **Given** a parent task with an open draft PR and unmerged subtasks, **then** "Mark ready" is visible but disabled, with the reason; with all merged it is enabled.

### US5 - Convert, attach, detach from the ⋯ menu (P2)
1. A normal task's ⋯ menu offers **Make parent task** (replaces the ⑂ button) and **Attach to parent task…**; a subtask's offers **Detach from KEY**.
2. Attach and detach are only possible for a task that never started. On a started task the item is disabled with that reason. The backlog task screen offers the same actions (detach is new there), and is where they work: a never-started task has no task screen. Detaching the last unmerged subtask raises the parent's "ready" notice as a merge would.
3. **Detach** turns a never-started subtask into a normal task of the same project, in the backlog. If the parent is Jira-linked, the sub-ticket is remembered as skipped, so the next import does not silently attach it again; attaching it back clears that.
4. `delilah detach KEY` does the same from the CLI.
5. Detaching a started task or a task that is not a subtask is refused (409 `already-started` / `not-a-subtask`).

## Requirements

- **FR-001** `POST /api/v1/tasks/{key}/detach` (new), returns the task; refusals as US5.5; emits the tasks event. `app/src/api.ts` gains `detach(key)`.
- **FR-002** No migration: kind and parent already exist; skips use `jira_subtask_skips`.
- **FR-003** All new UI strings go through `t()` with both languages, following the vocabulary of spec 0.
- **FR-004** State is never carried by colour alone; new controls are keyboard reachable.
- **FR-005** Normal tasks and project screens behave as before.

## Out of scope / known deviations from the mock

- "N commits behind" per row in the parent's subtask list: it needs a git fetch per subtask; the subtask's own PR tab shows it.
- Detaching a started subtask (its branch was cut from the integration branch and its PR targets it): decision 102 keeps it ruled out.
- Spec J (empty states, errors, accessibility sweep) and spec H (agent glyphs).

## Images

Before: `docs/redesign/despues/Tablero-*`, `Tarea-tarea-*`. Target: `parentBody`, board cards and `moreMenu` of the mock (untracked, not copied into the repo). Result: captured from a preview after implementing.

## Success Criteria

- No task kind renders the old header.
- From a parent task screen every integration action (new subtask, open draft PR, mark ready) is one click.
- UI and Rust checks pass.
