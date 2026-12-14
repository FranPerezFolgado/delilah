# Security review: 026-rebump-subtasks

Lenses: risk, resilience, reliability. Static review of the diff and the code it touches; no tests were run and no code was edited.

**Verdict:** no security blocker. One MEDIUM reliability finding. CRITICAL 0, HIGH 0, MEDIUM 1, LOW 0.

## Findings

[MEDIUM] crates/delilah-daemon/src/api_hierarchy.rs:193-200 (with run.rs:236-512)

Problem: `detach` can succeed while the same subtask is being started, leaving a `normal` task whose branch is cut from the parent's integration branch.

- `start_run_with` reads the task (run.rs:236) and builds the subtask plan, with the parent branch as base (run.rs:288). The status stays `queued`, with no workspace, until `transition(Start)` (run.rs:512).
- In between it can await a branch name proposal (run.rs:423, limit `START_NAME_LIMIT`, 5 s) and a submodule listing.
- A `detach` from a second client (app, CLI) in that window passes `check_detach`. The start then continues with the stale plan.
- The result is the state that US5.5 and decision 102 rule out. A PR opened from it would no longer be treated as a subtask's, so it could carry the parent's unmerged work to the default branch.
- `begin_immediate` makes the writes atomic, but the preconditions are read before the transaction and not checked again. `attach` has the same shape (api_hierarchy.rs:161-167), and for `attach` the window already existed before this diff.

Fix: both halves are needed.

1. In `attach` and `detach`, re-check inside the transaction (status still `queued`, no `workspaces` row, kind and parent unchanged), as `jira_import` apply does with `live(&mut tx, ..)`.
2. In `start_run_with`, re-read kind and parent after `transition(Start)` and abort the start if they differ from what the plan was built on. A per-task lock shared by start, attach and detach also works.

## Checked, no issue

- **Authorisation parity:** `/detach` is registered on the same router as `/attach`, under the same global `guard` layer (api.rs:282), which refuses foreign `Origin` and non-loopback `Host`. This also covers a bodiless cross-site form POST, which matters because `detach` takes no JSON body.
- **Device/remote permissions:** I found no device or remote permission layer in the daemon, so there is nothing per-route for `detach` to miss. `DELILAH_ADDR` must be loopback (config.rs:74).
- **Injection and input:** the key goes only into bound SQL parameters, and an unknown key returns 404.
- **Atomicity:** kind, project and Jira skip writes share one transaction, and rollback is covered by the two trigger tests in the diff.
- **UI:** a search of the added lines found no HTML injection sinks, new `href`/`window.open` calls or `localStorage` use.
- **Secrets and dependencies:** no secrets seen in the Rust and API client hunks; the diff changes no dependency manifest.
