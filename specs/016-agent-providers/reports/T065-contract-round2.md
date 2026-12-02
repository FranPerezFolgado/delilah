# T065 contract review, round 2 (aa8af70~1..HEAD, api.rs <-> api.ts)

Note: aa8af70 is WP-21F itself, so its api.rs/run.rs/providers.rs changes were reviewed with `aa8af70~1..aa8af70`; WP-22F/23F with `aa8af70..HEAD`. api.rs and api.ts have no diff after aa8af70.

## Blockers
None. CRITICAL 0, HIGH 0.

## Round 1 findings
- HIGH (phase_agents dropped on POST /tasks and /runs): RESOLVED. CreateTask (api.rs:~572) and RunRequest (run.rs:~201) accept `phase_agents` (`#[serde(default)]`); kept only in saving mode (task.phase_agents filter, run.rs set_agents path); each named agent goes through check_agent. Tests added (stores / ignores without saving mode / 409). Matches api.ts:286,345 and http-api.md (updated).
- MEDIUM (default agent skips 409 at create): RESOLVED via providers::effective_agent in create_task and start_run_with; contract text updated; test added.
- MEDIUM (fixture tested only on TS side): RESOLVED, Rust test `shared_agent_payload_fixture_matches_the_daemon_types` added.
- MEDIUM (raw Json<Task> omits `agent` for Claude): still open, unchanged (api.ts types it optional; not a break).
- LOW (unknown agent -> axum 422; PATCH cannot clear agent_model/phase_agents): still open, unchanged.

## WP-22F / WP-23F
- runtime_name now returns "stream" for any live non-pty runtime (Antigravity turns). api.ts `runtime?: "pty"|"stream"` and `effective_runtime` already cover it; no new enum value. OK.
- change_agent keeps the old session listed (not closed, not primary, step NULL). Consumers: session list now holds an extra non-primary open session with its own agent; SessionView.agent is per-session, TS `step: Step | null` already allows null. POST response `{session}` unchanged. Rollback restores step. OK.
- Paused inbox item now has `text` (localized by daemon lang). api.ts InboxItem.text is `string | null`, so no break; InboxView renders it as a notice and agentFailure.ts handles it.

## MEDIUM / LOW (new)
- LOW: the paused text is built in the daemon in es/en only, like other inbox texts; the client cannot tell the agent apart except by parsing the text. Acceptable; a structured `agent` field on InboxItem would be cleaner.
- LOW: the inbox item id fallback hash (inbox.rs:~395) includes `text`; paused items have `since`, so it is not affected, but any paused item without `since` would change id once on upgrade (dismissals reset).
- LOW: change_agent leaves an open non-primary session on the old agent. The http-api.md should say that POST /tasks/{key}/agent no longer closes the old session (docs/decisions.md was updated; the contract file was not).
- LOW: the paused inbox text costs one open_sessions query per paused task on each inbox collect. Perf only.

VERDICT: COMPATIBLE
