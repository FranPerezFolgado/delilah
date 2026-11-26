## WP-01 — done
Tasks:    T001 ✓, T002 ✓, T003 ✓
Files:    crates/delilah-e2e/fixtures/agy/{ok,write_file,run_command,resume,error_step_success}.jsonl — new samples
          crates/delilah-e2e/src/bin/fake-agy.rs — new; scenarios ok/tools/login/quota/crash/hang, records to records/agy-*.json
          crates/delilah-e2e/src/env.rs — bin/agy-fake wrapper, tripwire/agy, DELILAH_AGY_BIN (not set in real_claude mode); env table test updated
Tests:    existing env test daemon_env_is_exactly_the_r3_table extended; cargo test -p delilah-e2e passes
Notes:    Cargo.toml unchanged (bins auto-detected). Scenario pick: `[scenario:NAME]` in prompt, else <fake-dir>/agy-scenario, else ok. login/quota stderr texts are guesses until US2 observes real output. `ok` with --conversation replays resume.jsonl.
