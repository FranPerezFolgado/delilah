## WP-02 — done (with one gap: vitest baseline)
Tasks:    T004 ✓, T005 ✓, T006 partial (autofix prompt ✓; PR-comment forwarding and limit-resume out of allowed files), T007 ✓, T008 partial (vitest not runnable)
Files:
  crates/delilah-daemon/src/run.rs — tests: `claude_command_lines_per_session_kind` (terminal, chat, idea, project, saving-mode plan/implement/review with model per phase, resume, setup refusal) via a fake `claude` that dumps cwd, args and env keys; helpers `command_line`, `dump_script`
  crates/delilah-daemon/src/lang.rs — test `golden_claude_prompts` (builtin_start, review_text, feature_preset; ES+EN)
  crates/delilah-daemon/src/autopilot/notes.rs — test `golden_autopilot_notes` (plan note, implement/review notes, recheck, nudge; ES+EN)
  crates/delilah-daemon/src/autofix/mod.rs — test `golden_autofix_prompt` (ES+EN)
  crates/delilah-daemon/src/hooks.rs — test `each_claude_hook_keeps_its_effect` (SessionStart, UserPromptSubmit, PostToolUse, Notification, Stop, StopFailure, SessionEnd: live state, task status, inbox, activity); helpers `store_primary`, `applied`
  specs/016-agent-providers/progress.md — appended "## Baseline"
Tests:    `cargo test -p delilah-daemon`: 1176 passed. `cargo test --workspace`: 1684 passed. `cargo test -p delilah-e2e`: 89 passed. No production code changed (git diff is additions only, in #[cfg(test)]).
Notes:
  - OUT OF SCOPE: PR-comment forwarding text lives in `pr_api/forward.rs` (`ci_prompt`, `review_prompt`, private fns) and the limit-resume prompt in `actions.rs` (`resume_if_due`); neither is in the allowed list and `pr_loop/` holds no agent-facing text. Needs those files added to a package (tests only) to pin them.
  - handoff notes are in `handoff.rs`, not `lang.rs`: not pinned (not in allowed files).
  - "setup" kind: not a Claude command line (a setup session cannot be reopened); the test pins that refusal message instead.
  - Env keys: pinned only TERM/COLORTERM present (pty) and none of CLAUDE*/DELILAH* leaking; KEPT_ENV is pub(crate) in delilah-agents and host-dependent.
  - Resume: no `--model` when the session has none recorded (pins today's behaviour).
  - vitest: `app/node_modules` is absent in this worktree; not installed (out of scope). Baseline row says so.
  - rustfmt applied to run.rs, hooks.rs, lang.rs, autofix/mod.rs only (diffs were only in my regions).
  - I briefly altered an existing `"error": "rate_limit"` line in hooks.rs production code with a sed; it was restored and the diff is additions only.
  - e2e ran clean alongside WP-01's in-progress files.

## Follow-up (widened scope), all done
  - pr_api/forward.rs: `golden_forwarded_pr_prompts` (ci_prompt, review_prompt, ES+EN)
  - actions.rs: `golden_limit_resume_prompt` (continue_prompt, ES+EN)
  - handoff.rs: `golden_handoff_texts` (plan_note, step_label, ES+EN)
  - `npm ci` run in app/; `npx vitest run`: 115 files, 1368 tests pass. Baseline updated (daemon lib now 1179; workspace 1687).
  - The earlier OUT OF SCOPE / vitest gaps above are resolved. Tests only, no production changes.
