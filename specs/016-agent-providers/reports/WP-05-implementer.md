## WP-05 — done
Tasks:    T014 ✓
Files:    crates/delilah-agents/src/turns.rs — new stub TurnSession (send_prompt Unsupported error, stop Ok, kill/has_exited/wait via flag+Notify)
          crates/delilah-agents/src/runtime.rs — Runtime::Turns variant, arms in every method, as_pty/as_stream None, test
          crates/delilah-agents/src/lib.rs — pub mod turns
Tests:    turns_runtime_answers_every_method_without_panicking; cargo test -p delilah-agents pass (154); cargo test -p delilah-daemon pass (1179+8)
Notes:    No daemon file matches on Runtime::Pty/Stream directly (all use as_pty/as_stream/methods), so no daemon edits were needed.
