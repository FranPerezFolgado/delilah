## WP-15 — done (with 2 pre-existing e2e failures outside scope)
Tasks:    T051 ✓, T052 ✓, T053 ✓, T054 ✓
Files:
- crates/delilah-agents/src/antigravity.rs — classify_failure: Interrupted, QuotaExhausted (exhausted your quota / prepaid balance / RESOURCE_EXHAUSTED / quota exceeded; optional resets_at from `quotaResetDelay`), NeedsLogin (authentication required/failed/timed out, not logged in), TimedOut (finished_reason print_timeout / DEADLINE_EXCEEDED), Other, Crashed. Searches result.error + stderr. Tests added; old `error_results_fail_the_turn` updated (login/quota fixtures now give NeedsLogin / QuotaExhausted).
- crates/delilah-daemon/src/stream_events.rs — new `pause_on_quota(app, task, session, resets_at)`: resume_at = resets_at or now+1h; sets a full usage window just for the pause and restores the previous usage state afterwards.
- crates/delilah-daemon/src/agent_events.rs — QuotaExhausted and LimitHit use pause_on_quota. NeedsLogin (Notification, hint) and TimedOut (StopFailure "timed out") already mapped; tests added.
- crates/delilah-e2e/src/bin/fake-agy.rs — `login`/`quota` now replay the fixtures (stdout result + stderr) instead of stderr-only; new `timeout` scenario (print_timeout result).
- crates/delilah-e2e/tests/antigravity.rs — 3 e2e tests.
Tests:
- agents: login_fixture_needs_login, quota_fixture_is_exhausted_with_no_reset_time, quota_with_a_reset_delay_gives_the_reset_time, print_timeout_is_a_timeout_not_a_login, interrupted_wins_and_plain_crashes_stay_crashes
- daemon: quota_pauses_the_task_until_the_reset_time, quota_without_a_reset_time_retries_in_an_hour, a_timeout_waits_with_a_timed_out_item_in_the_inbox
- e2e: agy_login_needed_waits_with_a_hint_and_resumes_after_login, agy_quota_exhausted_pauses_the_task_and_resumes, agy_timed_out_turn_waits_with_a_timed_out_item_and_resumes
- Results: cargo test -p delilah-agents ok (182); -p delilah-daemon ok (1235); cargo fmt --check ok; clippy --workspace --all-targets clean. cargo test -p delilah-e2e --features e2e --test antigravity: 5 pass, 2 FAIL (pre-existing, see notes).
Notes:
- PRE-EXISTING failures (verified at HEAD in a clean archive for stop_interrupts_a_running_agy_turn; same cause for the other): stop_interrupts_a_running_agy_turn (stays "running") and agy_session_resumed_after_restart_carries_conversation_id (api.resume on a waiting-for-user task gives 409 manual-resume). Not touched.
- Quota fixture quota.jsonl/login.jsonl unchanged. fake-agy edited (allowed "if a scenario needs it").
- Hang e2e: turn_limit_minutes has 1-minute granularity, so a real deadline e2e would take 60 s+; instead the `timeout` scenario (agy print_timeout) covers the TimedOut state end to end; the daemon deadline itself is covered by turns.rs unit test. Logout->resume after fix uses session reply (resume endpoint rejects waiting tasks); quota uses the task state paused-by-limit.
- Autopilot: on quota the task is paused-by-limit, no further turn starts, autopilot.state stays "running" (same as Claude limit); e2e asserts no extra agy run.
- Spec note: limits::UNKNOWN_RESET_RETRY is 30 min (limits.rs, out of scope); the 1 h fallback lives in pause_on_quota.
- Risk: pause_on_quota temporarily writes/restores app.usage (emits Topic::Usage twice); a concurrent statusline write in that window would be overwritten by the restore. Security review: no new input surfaces; reset delay is parsed with a 30-day cap.
