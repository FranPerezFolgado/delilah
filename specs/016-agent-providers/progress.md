# Progress — 016-agent-providers

Branch: 016-agent-providers · Base: 905fbe1 · Started: 2026-11-26
Mode: format=markdown commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | 1A | done | 1 | f594fe0 | |
| WP-02 | 2 | 2A | done | 1 | 815a8d0 | test-only; phase review skipped |
| WP-03 | 3 | 3A | done | 1 | 6e96a03 | |
| WP-04 | 3 | 3B | done | 1 | fb8759b | |
| WP-05 | 3 | 3B | done | 1 | fb8759b | |
| WP-06 | 3 | 3C | done | 1 | b1a6b37 | |
| WP-07 | 4 | 4A | done | 1 | f75dd8c | spike: no logged-in agy; (b),(c),(f) not observed, quota.jsonl constructed |
| WP-08 | 5 | 5A | done | 1 | 8a5503d | |
| WP-09 | 5 | 5A | done | 1 | 8ada087 | |
| WP-10 | 5 | 5B | done | 1 | e8ed47b | conv id in setting agy-conversation:<session>; tool steps as Marker entries |
| WP-11 | 5 | 5C | done | 1 | b3299e1 | T039 phased-autopilot e2e pending (noted in report) |
| WP-12 | 6 | 6A | done | 1 | 5f67af4 | |
| WP-13 | 6 | 6B | done | 1 | 5f67af4 | |
| WP-14 | 6 | 6B | pending | 0 | | |
| WP-15 | 7 | 7A | pending | 0 | | |
| WP-16 | 7 | 7B | pending | 0 | | |
| WP-17 | 8 | 8A | pending | 0 | | |
| WP-18 | 8 | 8A | pending | 0 | | |
| WP-19 | 9 | 9A | pending | 0 | | |
| WP-20 | 10 | 10A | pending | 0 | | |
| WP-21 | 10 | 10B | done | 1 | | final checks and T065 reviews; fix packages WP-11F, WP-11G, WP-13F, WP-21F, WP-22F (8b18665), WP-23F (5ebc9f8); T064 UI check passed after two fix rounds |

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|

## Baseline

Recorded by WP-02 (T008), with the Claude-pinning tests of T004-T007 already in.

| Check | Result |
|-------|--------|
| `cargo test --workspace` | pass: 1687 tests, 0 failed (delilah-daemon lib: 1179 with the WP-02 follow-up tests; delilah-e2e included: 85 + 4) |
| `cargo test -p delilah-e2e` | pass: 89 tests (85 + 4), 0 failed |
| `cd app && npx vitest run` | pass: 115 files, 1368 tests, 0 failed (after `npm ci`) |
| 3 | spec-compliance | MEDIUM | T016 contract test weak: fixture hand-written, no daemon test checks it; comment at api.test.ts:254 is false | app/src/api.test.ts |
| 3 | architecture | MEDIUM | store.rs/api.rs keep growing; put agent persistence in store_sessions.rs or a new module | store.rs, api.rs |
| 3 | architecture | LOW | Capabilities (events.rs) split from capabilities() (provider.rs); "None = Claude" repeated at readers (add agent_kind() helpers); TurnSession::wait resolves only on kill (WP-08 must track real exit) | agents/ |
| 3 | contract | LOW | TS `agent?` optional while daemon always sends it | app/src/api.ts |
| 3 | migration | LOW | Unknown agent name / invalid phase_agents JSON silently read as Claude (add warn log); set_agents clears on None (document) | store.rs |
| 5 | spec-compliance | HIGH (fixed in 1fa370c, WP-21F) | T039(b) phased saving-mode autopilot→draft-PR e2e not implemented | e2e/tests/antigravity.rs |
| 5 | contract | HIGH (fixed in 1fa370c) | conversation_stored::record_user missing `from` field; TS ConversationEntry requires from:"view"|"terminal" | daemon/conversation_stored.rs:57, app/src/api.ts |
| 5 | security | MEDIUM | signal_group accepts arbitrary string for kill signal (turn to enum/allowlist); extra_args is pub and could override --settings after the deny list | agents/turns.rs:75, agents/antigravity.rs:100 |
| 5 | architecture | MEDIUM | raw sqlx in run.rs stores sessions.agent bypassing store abstraction; add Store::set_session_agent | daemon/run.rs:1718 |
| 5 | architecture | LOW | channels() process-scoped static; recover_interrupted_agy calls apply_signal directly; Tool::claude_view() hardcoded translation | agent_events.rs, sessions.rs |
| 6 | spec/contract | HIGH (fixed in WP-13F 87321e4) | CLI flags, `delilah agents`, change_agent D9 handoff and rollback, setTaskAgent type | cli/main.rs, daemon/sessions.rs |
| 6 | spec | MEDIUM | change_agent handler lives in sessions.rs, not agent_api.rs; rollback is not one DB transaction; notes path `<workspace>/docs/sessions` assumed | daemon/sessions.rs |
| 6 | spec | MEDIUM | T039(b) e2e covers plan→implement only (not review/draft PR), with save-notes off | e2e/tests/antigravity.rs |
| 6 | contract | MEDIUM | Unknown `agent` on POST /runs, /tasks, PATCH gets axum 422 not 400; PATCH cannot clear agent_model/phase_agents; ~20 handlers return raw Task without `agent` | daemon/api.rs |
| 6-7 | security | LOW | pgid reuse window after reap; opt-in off does not stop running sessions; Antigravity data lost on downgrade restore (release-note line) | agents/turns.rs |
| 7 | ui | LOW | login/timeout states matched by daemon English text; TaskView.tsx paused notice still says "Claude llegó al límite" for agy; pause_on_quota briefly writes a full usage window | app InboxView, TaskView, daemon/stream_events.rs |
| 8 | ui | MEDIUM | PATCH phase_agents is backlog-only but selectors show on started tasks (daemon error surfaces); no CSS for .th-agent/.chain-agent | TaskHeader.tsx |
| 11 | architecture | MEDIUM | raw sqlx in run.rs/sessions.rs; run.rs 5.6k lines and sessions.rs 1.3k lines (move change_agent, recover_interrupted_agy, agy branch of spawn_session); `hook_for` shapes agy events as Claude hook JSON (record in decisions) | daemon/run.rs, sessions.rs |
| 11 | architecture | LOW | `== AgentKind::Antigravity` where capabilities() should be used; hardcoded agent names; old rows get agent stored on first spawn | daemon |
| 11 | migration | LOW | invalid phase_agents JSON / unknown agent silently read as Claude | store.rs |
| 11 | tests | LOW | restart e2e uses a 500 ms sleep (time-based guard); no test starts a backlog task via /runs with phase_agents | e2e/tests/antigravity.rs |
| 12 | contract | LOW | change_agent keeps the old session listed (not in http-api.md); paused inbox text only es/en, no structured agent field; raw Json<Task> omits agent for Claude; unknown agent gives 422 on some routes | api.rs |
| 12 | ui | LOW | after change_agent, old history rows are labelled with the new agent's name | TaskHeader / history |
