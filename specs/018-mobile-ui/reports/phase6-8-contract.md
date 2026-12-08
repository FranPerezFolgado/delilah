# Contract review, phases 6-8 (WP-11, WP-12, WP-13), f6c23ef..ec38ec6

Scope: daemon routes and types against app/src/api.ts and specs/018-mobile-ui/contracts/api.md.

[RISK] POST /tasks `base_branch` — crates/delilah-daemon/src/api.rs:650-662 <-> app/src/api.ts (NewBacklogTask.base_branch)
Problem: create_task validates `base_branch` with checked_base and only logs it. It is never stored on the task, and build_task_with does not receive it. A backlog task saved with a base branch silently starts from the default branch later. The TS type and contracts/api.md both promise it works. The mobile Guardar (New.tsx:80) does not send it today, so nothing breaks yet.
Fix: either persist it on the backlog task and read it in start_run_with, or remove it from POST /tasks, NewBacklogTask and the contract until it is wired. If it stays, a test should check that a later start uses it.

[RISK] POST /runs `agent` and GET /agents — app/src/api.ts RunRequest.agent, api.agents <-> crates/delilah-daemon/src/run.rs:139 (RunRequest has no `agent`) and api.rs (no /api/v1/agents route)
Problem: the client sends `agent` and calls /agents, but the daemon has neither (016 is not on this branch). The 404 fallback gives Claude only, so today it is harmless. Once the New screen can offer another agent, the daemon ignores `agent` (serde drops unknown fields) and runs Claude with no error.
Fix: ship `agent` together with the 016 route, or make the daemon reject an unknown `agent`. Leave a note in contracts/api.md that this depends on 016.

[RISK] ProjectSettings.templates — crates/delilah-core/src/project.rs:124-145 <-> app/src/api.ts (ProjectSettings.templates?)
Problem: reading old files is fine (`#[serde(default)]` on the struct, so a missing key gives []; there is a test). The struct also has `deny_unknown_fields`, and the output now always includes `"templates":[]`. Settings saved by this version therefore cannot be read by an older daemon after a downgrade.
Fix: accept the one-way upgrade and note it in docs/decisions.md, or skip serializing when empty with `skip_serializing_if = "Vec::is_empty"`. The second option also keeps the two exact-JSON tests unchanged.

[OK] GET /tasks/{key}/history — history.rs:48-92 <-> api.ts HistoryEvent/HistoryPage
Fields match: id, at, kind, summary, next. limit is clamped to 1..100 and an unknown task gives 404. Class `Read` is present in class.rs. `before` is exclusive and `next` is the id of the last event returned, so paging is consistent.

[OK] GET /projects/{name}/branches — projects.rs (BranchList) <-> api.ts BranchList
{default, branches} with at most 200 entries, the default first, 404 for an unknown project. Class `Read`.

[OK] base_branch on POST /runs — run.rs:190-196, 285-290, 521-527 <-> api.ts RunRequest
Optional, with `#[serde(default)]`. An unknown branch gives 400. A subtask's parent plan still wins, which is documented in the code. Old clients that omit it behave as before.

[OK] POST /tasks/{key}/attachments — attachments.rs <-> api.ts attachFile
Raw body. The type is decided by magic bytes, so the Content-Type header is ignored. Status codes: 201 with {path}, 404 unknown task, 409 no workspace, 413 over 10 MB, 415 wrong type. The 10 MB DefaultBodyLimit layer is applied to the route. Class `Launch`. The client reads {path} and the `error` field on failure. contracts/api.md says "→ {path}" without naming the 201 status, which is harmless. Note that an oversize body rejected by the extractor limit may return axum's plain-text 413, not the {error} JSON, so the client's JSON.parse in attachFile could throw. This is low risk, because the client reads text first and `text ? JSON.parse(text)` throws a SyntaxError on a plain-text body.
Fix (optional): wrap the parse in try/catch in attachFile.

[OK] GET /usage `agents` — actions.rs:241-268 <-> api.ts usage / usageAgents
Old fields are flattened and unchanged (`at`, `task`, `rate_limits`; with no reading yet they are absent, as `null` was before). The desktop `usage()` now returns null when `rate_limits` is missing, which keeps the old behaviour. The one change on the wire is that a "no reading" response was `null` and is now `{agents:[...]}`. Any other consumer that tests the body for null breaks. app/src/api.ts is the only TS consumer found, and it is adapted. Test coverage is present.

[OK] GET /mac and POST /mac/keep-awake — mac.rs <-> api.ts MacState/setKeepAwake
{keep_awake, since}. The body {on} uses deny_unknown_fields and is the same on both sides. Classes are `Read` and `Answer`. A spawn failure gives 500.

[OK] class.rs rows — the five new rows (history, mac, keep-awake, branches, attachments) match the routes mounted in api.rs, with the same method and path templates.

Not verified: I did not run the cargo or vitest suites; this was a static review.

VERDICT: ⚠️ NEEDS CARE (no CRITICAL or HIGH; 3 RISK)
