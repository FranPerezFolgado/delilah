# Work Package Map: WP-01 Setup

## Overview

WP-01 creates the fixtures and fake `agy` binary needed for end-to-end testing of Antigravity integration. It requires:
- **T001**: Stream-json fixture files replaying observed agy output (ok, tools, login, quota, crash, hang scenarios)
- **T002**: A `fake-agy` binary that replays fixtures following the existing `fake-claude` pattern
- **T003**: Tripwire and env variable setup for agy, following Claude's pattern in env.rs

## Files & Patterns

| Path | Line | What's there | Why it matters |
|------|------|---|---|
| `crates/delilah-e2e/src/bin/fake-claude.rs` | 1–50 | Fake binary entry point; loads args, picks scenario, records execution | Copy this structure for `fake-agy.rs` |
| `crates/delilah-e2e/src/env.rs` | 140–147 | Write a shell wrapper script: `bin/claude-fake` calls `fake-claude` with `--fake-dir` | Replicate for `agy-fake` → `fake-agy` |
| `crates/delilah-e2e/src/env.rs` | 165–177 | Tripwire scripts (`tripwire/claude`, `tripwire/gh`) that log and fail if real binary runs | Add `tripwire/agy` using same pattern |
| `crates/delilah-e2e/src/env.rs` | 237–248 | Daemon env setup: `DELILAH_AGENT_BIN`, `DELILAH_CLAUDE_BIN`, `DELILAH_GH_BIN` | Add `DELILAH_AGY_BIN` here (line ~243 area) |
| `crates/delilah-e2e/src/env.rs` | 638–668 | Test assertions on env keys/values; `DELILAH_AGENT_BIN` checked | Update tests to verify `DELILAH_AGY_BIN` present when not `no_agent_bin` |
| `crates/delilah-e2e/src/fake/scenario.rs` | 1–80 | Scenario JSON format: `{"steps": […]}` for PTY, `{"turns": [[…]]}` for stream-json | Reuse for agy fixtures (stream-json only, no PTY) |
| `crates/delilah-e2e/src/fake/stream.rs` | 1–100 | Stream-json parsing: classify stdin lines as `User`, `Interrupt`, `Response`, or other | Reference for how to parse agy stream-json lines |
| `crates/delilah-e2e/src/fake/record.rs` | — | Records argv, cwd, env, settings for assertion in tests | Fake-agy will use this to log invocations |
| `crates/delilah-e2e/Cargo.toml` | — | No explicit `[[bin]]` needed; files in `src/bin/` auto-detected as binaries | Just add `fake-agy.rs` to `src/bin/`, Cargo picks it up |

## Env Setup Pattern (Follow Claude's)

**File wrapper** (`env.rs::layout`, lines 140–155):
1. Create `bin/agy-fake` shell script
2. Script calls `${DELILAH_E2E_TARGET}/fake-agy --fake-dir <root>/fake "$@"`
3. Write it with `write_exec()` to make it 0o755

**Tripwire** (`env.rs::layout`, lines 165–177):
1. Create `tripwire/agy` shell script
2. Logs to `tripwire.log` and exits 1 if real `agy` is ever run

**Env variable** (`env.rs::daemon_env_from`, line ~243):
1. Add line: `set("DELILAH_AGY_BIN", format!("{r}/bin/agy-fake"));`
2. Only when `!opts.no_agent_bin` (like `DELILAH_AGENT_BIN`)

**Test coverage** (`env.rs::tests::daemon_env_is_exactly_the_r3_table`):
- Verify `DELILAH_AGY_BIN` is in the env keys list

## Stream-json Fixture Format

From `specs/016-agent-providers/research.md` Part 1(a), agy emits one JSON object per line:

```jsonl
{"event":"init","conversation_id":"<uuid>","init":{…,"tools":[…]}}
{"event":"step_update","step_update":{"step_index":0,"state":"DONE","step_type":"user_input"}}
{"event":"step_update","step_update":{…,"step_index":1,"state":"ACTIVE","step_type":"agent_response","text_delta":"…"}}
{"event":"result","result":{"status":"SUCCESS","response":"…","usage":{…}}}
```

Fixtures go in `crates/delilah-e2e/fixtures/agy/`:
- `ok.jsonl` — simple success (init → user step → agent response → result SUCCESS)
- `write_file.jsonl` — includes write_file tool call (tool ACTIVE, DONE, CodeEdited)
- `run_command.jsonl` — run_command tool
- `resume.jsonl` — second turn with same `conversation_id` (tests `--conversation` flag)
- `error_step_success.jsonl` — error_message step inside a successful turn (must be ignored per research)

Each is a valid stream-json sequence that can be replayed line-by-line.

## Fake-agy Binary Structure

Copy `fake-claude.rs` pattern:
1. Parse args (use same `FakeArgs` or adapt)
2. Load hooks from `--settings` (optional for agy tests initially)
3. Record the invocation (session_id, cwd, env, argv)
4. Replay `--fake-dir/scenarios/<name>.jsonl` line by line to stdout
5. Record results, exit with appropriate code

Key arg to handle: `--fake-dir` (required, like for fake-claude).

Scenarios: use the jsonl filenames (`ok`, `write_file`, etc.) as scenario names.

## Tripwire Check

The `no_agent_bin` EnvOption:
- When true, `DELILAH_AGY_BIN` is NOT set, so the daemon tries to run `agy` from PATH
- Tests tripwire fires: `agy` is in `tripwire/`, which logs and fails
- FR-006 acceptance: "the real `agy` is tripwired"

Same logic as Claude: `env.rs::EnvOptions::no_agent_bin` is already there; just reuse.

## Tests

The package's acceptance check: `cargo test -p delilah-e2e`

Likely test locations (inferred from existing pattern):
- `crates/delilah-e2e/tests/fake_bin.rs` or `antigravity.rs` — tests that use fixtures
- `crates/delilah-e2e/src/env.rs::tests` — env setup tests (update existing ones)

Tests must verify:
1. Each fixture parses without panicking (`fake-agy --fake-dir`-able)
2. `DELILAH_AGY_BIN` points to the right path
3. Real `agy` is tripwired (test with `no_agent_bin: true`)
