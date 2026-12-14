## WP-03 — done
Tasks:    T007 ✓, T008 ✓ (route and route-table pair were already registered by WP-02)
Files:    crates/delilah-daemon/src/pr_api/review.rs — handler replaces the 501 stub: validate (1-50 comments; file 1-300 bytes, no control chars; text non-blank, <=2000 bytes, no control chars except \n; else 400), prompt in task language (each text line quoted with `>`, framed as the person's review comments), forward::fit compared to detect truncation -> 413, forward::send (reuses 409 no-session/paused), 204.
Tests:    comments_are_typed_as_one_prompt_with_file_line_side_and_text, invalid_requests_are_400, newlines_are_allowed_and_each_line_is_quoted, a_prompt_over_the_cap_is_413_and_types_nothing, no_session_and_paused_are_409, the_prompt_frames_the_text_as_the_persons_quoted_comments. cargo test -p delilah-daemon: 1189 pass, 1 fail (below). clippy clean, fmt clean.
Notes:
- Tests were written together with the implementation, not run red first.
- Empty/blank text is rejected 400 (beyond the brief).
- Approved follow-ups done: removed the review-comments case from the 501 test in pr_api/mod.rs; 413 body now carries reason "too-large" (asserted in test). Full cargo test -p delilah-daemon passes.
