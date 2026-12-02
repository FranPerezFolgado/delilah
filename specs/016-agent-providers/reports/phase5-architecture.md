# Architecture Review: Phase 5 — AgentEvent Pump, ConversationStored, Providers, TurnSession Wiring

**Branch**: `016-agent-providers` | **Diff**: `8ada087..b3299e1` | **Reviewer**: architecture-specialist
**Date**: 2026-11-29

## Verdict

PASS with one MEDIUM finding and three LOW findings. No structural violations of the
existing layer model and no CRITICAL or HIGH issues. The provider seam is clean, the
pump correctly delegates to the existing `apply_signal` sink, and the per-provider
conversation storage is properly isolated behind `conversation_stored.rs`. The one
medium concern is a raw SQL write leaking into business logic in `run.rs`; the LOW
findings are a process-scoped channel registry, a minor cross-module call chain length,
and the absence of a store helper for the new `agent` column write.

---

## Findings

### [MEDIUM] crates/delilah-daemon/src/run.rs:1718
**Problem**: `spawn_session` writes the resolved agent directly with `sqlx::query` +
`app.store.pool`, bypassing the `Store`/`store_sessions` abstraction that every other
session mutation uses. The `store_sessions` module already holds all column-level SQL
for the `sessions` table; this raw write is the only exception and breaks that boundary.

**Fix**: Add `Store::set_session_agent(id, agent)` in `store_sessions.rs` (a four-line
function matching the pattern of `set_read_only` and `set_session_model` already there)
and call it from `spawn_session`. This keeps the SQL for the `sessions` table in one
place and makes the write testable via the store layer.

---

### [LOW] crates/delilah-daemon/src/agent_events.rs:108
**Problem**: `channels()` returns a `&'static Mutex<HashMap<…>>` (a process-scoped
singleton), while `stream_events`'s live-text delivery uses no equivalent global state
— it routes through `Sessions` / `Live` which is scoped to `AppState`. The asymmetry
means `agent_events` channels accumulate for the process lifetime and are cleaned up
only on pump exit, with no bound from `AppState`. In tests with many in-process
instances this cannot be reset between runs.

**Fix**: Move the channel map into `AppState` (or into `Sessions`, which already stores
per-session `Live`) so channel lifetime matches session lifetime and there is a single
ownership model for both pumps. The plan notes (review item) that the two pumps could
converge; a shared channel store is the first step.

---

### [LOW] crates/delilah-daemon/src/sessions.rs:422
**Problem**: `recover_interrupted_agy` calls `hooks::apply_signal` directly, making
`sessions.rs` aware of the hook-dispatch layer. Every other caller of `apply_signal`
lives in event-pump modules (`stream_events`, `agent_events`) or in `permissions.rs`
(which is itself a hook-adjacent module). `sessions.rs` is a session-lifecycle module
and this is a one-off cross-layer call.

**Fix**: Expose a small helper in `agent_events` — e.g., `signal_interrupted(app,
task, session)` — that constructs the synthetic hook and calls `apply_signal`, then
call it from `recover_interrupted_agy`. This keeps `sessions.rs` free of hook-dispatch
knowledge, consistent with how the pump and stream modules own that layer.

---

### [LOW] crates/delilah-daemon/src/agent_events.rs:135
**Problem**: `Tool::claude_view()` translates Antigravity tool names to Claude's
vocabulary (`run_command` → `Bash`) so that `apply_signal`'s phase-tracking branch
(which knows Claude tool names) fires correctly. The translation is correctly placed in
the pump, but its name and the comment "as Claude's phase tracking knows it" make the
coupling explicit. If a third provider adds different tool names the same function must
grow, with no extension point.

**Fix**: Document the dependency in a comment referencing the specific `apply_signal`
branch it feeds (the phase-step tool-name matching in `hooks.rs`), so the next provider
implementer knows exactly what contract they are satisfying. A `ToolNameMapping` type
or a `fn canonical_tool_name(agent, name, input) -> (String, Value)` in `providers.rs`
would be a cleaner extension point, but only matters when a third provider lands.

---

## What is well-shaped

- **Layer separation overall**: `providers.rs` owns resolution and launch; `agent_events.rs`
  owns the pump; `conversation_stored.rs` owns entry writing; none crosses the other's
  boundary. The 2,500-line `conversation.rs` did not grow (plan review item 8: met).
- **`apply_signal` as the single state-change sink**: both Claude hooks and synthetic
  agy hooks funnel into the same function. The `hook_for` mapping is pinned by unit
  tests covering every contract-table row.
- **Capability guard in `permissions.rs`**: the `permission_answers` check gates the
  card creation path without reaching into provider details directly.
- **`recover_interrupted_agy` scope**: only acts on tasks marked Running with no live
  process, is idempotent, and preserves the conversation id for resume. Correct restart
  semantics.
- **`TurnSession` process-group management**: SIGINT → SIGKILL with 5 s gap, using
  `/bin/kill` on the process group rather than `nix::sys::signal`, is safe and matches
  the workspace constraint on `unsafe`.
- **Raw SQL in tests**: the `UPDATE sessions SET agent = 'antigravity'` lines in test
  fixtures are acceptable (they set up state that the production path would have set
  before the tested code runs); this is distinct from the production raw write flagged
  as MEDIUM.
