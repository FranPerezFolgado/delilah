## WP-19 — done
Tasks:    T060 ✓, T061 ✓ (no wording change needed: the audit found nothing to neutralise)
Files:    crates/delilah-daemon/src/lang.rs — `assert_agent_neutral` (cfg(test), pub(crate)) + test `shared_prompts_have_no_claude_only_words` (builtin_start, continue_from_notes, autopilot plan/step/recheck/nudge notes, limit-resume, autofix prompt, ES and EN)
          crates/delilah-daemon/src/pr_api/forward.rs — test `forwarded_pr_prompts_are_agent_neutral` (ci_prompt, review_prompt are private, so tested in place)
Tests:    both pass (`cargo test -p delilah-daemon neutral`); goldens (T005/T006) untouched and green. cargo fmt --check and cargo clippy --workspace --all-targets clean.
          Full `cargo test -p delilah-daemon`: 4-8 failures, varying between runs, all in run::tests, hooks::tests, sessions::tests (WP-17's concurrent edits to run.rs/handoff.rs/store.rs); none in my files.
Notes:    Shared texts already contain no "Claude", "AskUserQuestion" or "TodoWrite" (those words appear only in code/comments of asks.rs, conversation.rs), so the per-agent text choice in lang.rs was not needed; Claude text is byte-identical. The review preset text keeps "/review" (workflow command, FR-019). Handoff/agent-change text: `continue_from_notes` (lang.rs) is neutral and covered; `/save-session` is sent unchanged. handoff.rs not touched.
