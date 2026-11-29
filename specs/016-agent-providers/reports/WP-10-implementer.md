## WP-10 — done
Tasks:    T029 ✓, T032 ✓, T033 ✓, T034 ✓
Files:    crates/delilah-daemon/src/agent_events.rs (new) — hook_for, pump (spawn_pump), live-text channel, conversation id save/read
          crates/delilah-daemon/src/conversation_stored.rs (new) — record_user/agent_text/tool, shape()
          crates/delilah-daemon/src/providers.rs (new) — resolve/agent_for, AgyPrefs, agy_launch
          crates/delilah-daemon/src/conversation.rs — one call to conversation_stored::shape for Antigravity sessions
          crates/delilah-daemon/src/live.rs — session_live relays the pump's text for Runtime::Turns
          crates/delilah-daemon/src/stream_events.rs — process_exit and pause_on_limit now pub(crate)
          crates/delilah-daemon/src/lib.rs — mod lines
Tests:    hook_for table + apply_signal state changes (running, waiting, failed, needs-login inbox), pump end to end (conversation id, entries, live text), entries survive a reopened store via the conversation API, agent_for every level + pref, agy_launch. cargo test -p delilah-daemon: 1201 + 8 pass; clippy clean.
Notes:    - Conversation id is saved in setting `agy-conversation:<session>` (agent_events::save_conversation/saved_conversation), NOT sessions.conversation: that column is an integer idea flag and store.rs is off limits. WP-11 reads it via agy_launch (launch.conversation). Settings row is not cascade-deleted with the session.
          - Tool steps are stored as Marker entries with a `tool_step` body (no Tool EntryKind; store_sessions.rs not allowed); shape() turns them into `tool` entries on read.
          - TurnStarted carries no prompt: user prompts sent from the view are already stored by conversation::send; WP-11 must call conversation_stored::record_user for Delilah's own prompts (first message, nudges).
          - Pump: Quota/LimitHit -> pause_on_limit, Interrupted -> conversation::turn_interrupted, ToolDone/CodeEdited hooks carry the last tool (run_command -> Bash, Path -> file_path) so phase tracking works. Text step is flushed to an entry on a lone "\n" delta, tool start, or turn end.
          - Pump API for WP-11: agent_events::spawn_pump(app, task, session, rx); launch API: providers::agy_launch(app, &SessionRecord), AgyPrefs::load (allow_unattended check is WP-11's), providers::agent_for(app, &Task, Option<Step>).
          - New modules carry #![allow(dead_code)] until run.rs uses them (WP-11); remove then.
