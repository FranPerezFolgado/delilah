# Architecture review: 026 rebump subtasks

Lenses: readability, reliability, HTTP contract. Static review only; no tests or builds were run.

**Verdict:** nothing blocking. 0 CRITICAL, 0 HIGH, 1 MEDIUM, 7 LOW.

**HTTP contract:** consistent. `POST /api/v1/tasks/{key}/detach` takes no body, returns `Task`, and matches `api.detach` in `app/src/api.ts` and the CLI. The refusals (`not-a-subtask`, `already-started`) have messages in both languages. `attach` keeps its shape. A normal task is serialised without `kind`.

## Findings

[MEDIUM] app/src/components/TaskScreen.tsx:502 (tab built at :761)
Problem: a parent task lists every non-closed ended session as a tab with `closable: false`, so each terminal that exits (or is left dead by a daemon restart) stays as a permanent tab that the UI cannot remove.
Fix: make ended tabs of a parent closable and have close call `api.closeSession` for them (the daemon then drops them from the list), or at least do so for `shell` sessions, keeping old Claude conversations reachable.

[LOW] crates/delilah-daemon/src/session_api.rs:143
Problem: "a parent task has no agent" is enforced only in the UI (`newSession` and the `claude` prop); `open_for` has no kind check, and a Claude opened through the API would appear with the Chat/Terminal switch and phase controls hidden.
Fix: refuse `SessionKind::Claude` for a parent task in the daemon with a `Refusal`, next to the other hierarchy rules.

[LOW] crates/delilah-daemon/src/api_hierarchy.rs:188 (also `attach`)
Problem: `started` and the kind are read before `begin_immediate`, so a start running at the same time can leave a detached task whose branch was cut from the parent's. `attach` already had this pattern.
Fix: re-check status, kind and workspace inside the transaction, or make the update conditional (`WHERE status = queued AND kind = 'subtask'`) and refuse on zero rows.

[LOW] app/src/components/PrView.tsx:127
Problem: `updateBranch` and its three toast variants duplicate `BaseStaleBars` in `TaskScreen.tsx`; a subtask with a stale-base notice can show two "Update branch" buttons whose counts do not refresh each other. Also, `setBaseOf` at :140 zeroes whatever owner is current when the request returns.
Fix: extract one `useUpdateBranch(owner)` (or a shared function), call `loadBase()` after success instead of patching state, and consider hiding one of the two controls.

[LOW] app/src/components/TaskView.tsx:155
Problem: "has a workspace" now has three definitions (`sessions.length > 0` here, `parent && !!task.branch` added in `TaskScreen`, `|| parent` for this menu item), so a parent that failed before getting a worktree offers "Open changes" here while the tree and PR tab treat it as having none.
Fix: pass `hasWorkspace` from `TaskScreen` into `TaskView` as the single source.

[LOW] app/src/components/SubtaskList.tsx:84
Problem: `markReady` has no in-flight guard, so the button stays enabled until the PR event arrives and a second click sends a second `gh pr ready`.
Fix: keep a busy flag, as `PrView.run` does.

[LOW] crates/delilah-daemon/src/pr_loop/merge.rs:19-21
Problem: moving `parent_ready` into `integration.rs` is right (it now has two callers), but the `pub(super) use` shim and the test-only import hide where it lives, and `integration.rs` now mixes queries with notices and events.
Fix: call `crate::integration::parent_ready` directly from `pr_loop` and drop the re-export.

[LOW] app/src/i18n/en/SubtaskList.ts, app/src/components/TaskMenu.tsx:171
Problem: the same concepts read differently across the new screens ("integradas" / "fusionadas", "Marcar PR como listo" / "Marcar como lista"), and the parent's done banner passes a dummy `"implement"` phase that `reopenInto` discards.
Fix: pick one wording from the spec 0 vocabulary; make the phase optional in `onReopen` and `reopenInto`.
