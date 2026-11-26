## Spec compliance — Phase 3 Foundational (T009-T016), 815a8d0..b1a6b37
Covered: T010, T011, T012, T013, T014, T015 fully (events.rs, core/agent.rs, provider.rs, migration 0028 + migration_0028 test,
  store round-trip tests, Runtime::Turns + turns_runtime_answers_every_method_without_panicking, agy_bin_from tests).
  T009: Signal moved to events.rs with pub use in claude.rs/lib.rs. T016: agent always present in TaskDto/SessionView ("claude" when NULL), tested in api.rs and session_api.rs.
Missing: none.
Extra: Store::set_agents (store.rs) is not in any task (T013 says "update"); harmless, presumably for later API work.
Deviates:
- MEDIUM T016 contract test: app/src/fixtures/agent-payloads.json is hand-written. No daemon test reads or generates it
  (grep: only api.test.ts references it), so the comment in api.test.ts:254 ("whose agent fields the daemon tests check") is false.
  The vitest check is a `as Task` / `as Session` cast, not a type-check of real daemon output. Daemon-side drift would go unnoticed.
  Fix: have a daemon test serialize a TaskDto/SessionView and compare it to the fixture (or generate it).
- LOW T009 "commit of its own, mechanical move": the move is bundled in 6e96a03 (WP-03) with the new types. Process only.
- LOW task_from_row/session_from_row turn an unknown agent name into None, i.e. Claude (silent). Acceptable under FR-004, but not stated in the spec.
Untested: Task/Session `agent` JSON fields on API list/get endpoints beyond the unit-level DTO tests (no HTTP-level test). phase_agents with unknown keys (deny_unknown_fields) only partly covered.
Not run: tests were not executed in this review.

VERDICT: ⚠️ GAPS (one MEDIUM, no CRITICAL/HIGH)
