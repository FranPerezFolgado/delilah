# WP-02 Code Map: Pin Claude behaviour (baseline)

## Tasks (T004–T008)
Snapshot and golden tests pinning today's Claude command lines, prompts (ES/EN), hook handling, and test-suite baseline counts. Work touches run.rs, lang.rs, notes.rs (autopilot), autofix/mod.rs, pr_loop/, hooks.rs, all in `crates/delilah-daemon/src/`.

---

## Files and their roles

### `daemon/run.rs` — Claude session spawning (T004)
**What**: builds Claude command lines (program, args, env keys, cwd) for every session kind
- **Key functions** (line ~110–150):
  - `launch_flags()` — resolves permission mode, plugin dir, prompt text per session type
  - `spawn_session()` — calls `claude::spawn()` with the flags; returns (RuntimeKind, session record)
- **Session kinds**: terminal task, chat task, idea conversation, project session, setup, saving-mode step, resume
- **Existing tests** (lines 2025+): 50+ async/sync tests showing test harness patterns
  - Helper `app()` → creates AppState with test config
  - Helper `repo_app(script)` → real repo + fake Claude binary executing `script`
  - Helper `started(app, req)` → runs task and returns branch name
- **What to snapshot**: Program path, args list (with model, permissions, cwd, env keys), for each session kind

### `daemon/lang.rs` — Localised prompts (T005)
**What**: the daemon's English and Spanish prompt text
- **Functions** (lines ~40–150):
  - `builtin_start(Lang)` — start prompt template: "Work on {ticket}: {title}."
  - `review_text(Lang)` — review step prompt (phased workflow preset)
  - `feature_preset(Lang)` — /feature workflow template kept in sync with `app/src/workflowPresets.ts`
  - `refusal_reason()`, `refusal_message()` — API error text
- **Existing tests** (lines 271–420): 10+ tests checking language switching, resolve rules, refusal messages
  - Pattern: test both ES and EN variants, assert structure (contains keys, no slash commands, etc.)
  - Helper: `assert_eq!(builtin_start(Lang::En), "Work on…")`
- **What to golden**: exact text of `builtin_start`, `review_text`, and prompt templates for both languages

### `daemon/autopilot/notes.rs` — Autopilot session prompts (T005)
**What**: what autopilot tasks are told on top of their base prompt
- **Functions** (lines ~22–86):
  - `autopilot_plan_note(Lang, key)` — plan step: "nobody will answer, approve each phase yourself…"
  - `step_note(Lang, Step, path)` — implement/review notes with outcome file path
  - `recheck_text(Lang, path)` — resume note when outcome was blocked
  - `nudge_text(Lang)` — carry on without asking prompt
- **Existing tests** (lines 137–220): 7+ tests checking note structure, language variants, outcome paths
  - Pattern: build test tasks, call `prepare_step()`, check the returned note contains expected language
  - Helper: `task_with_workspace()` → creates AppState + task + workspace for async tests
- **What to golden**: exact text of all step notes and nudge prompts for both languages

### `daemon/autofix/mod.rs` — CI autofix prompts (T006)
**What**: failure forwarding and limit-resume prompts for autofix turns
- **Key functions** (lines ~120–150):
  - `decide(autofix: bool, row, snapshot, idle)` → Action: Send, Fixed, Reset, Stop, Nothing
  - `PrAutofix` struct — state machine (Watching, Fixing, Stopped)
  - Limit counter logic (LIMIT=3 attempts)
- **Existing tests** (via grep): autofix state transitions tested in `store_prs.rs` and `pr_loop/` modules
- **What to test**: prompts the daemon writes for limit-exhausted and retry scenarios (likely in `pr_api/forward.rs`)

### `daemon/pr_loop/mod.rs` and `daemon/pr_loop/capture.rs` — PR loop logic (T006)
**What**: PR checking, forwarding failures to the agent, and writing PR comments
- **Key functions** (line ~85–125):
  - `spawn()` — timer loop checking open PRs
  - `check_task()` — per-task PR updates
  - `nudge()` — expedited check after a push
- **Files in module**: `mod.rs` (loop), `capture.rs` (GitHub reads), `merge.rs`, `notices.rs`, `access.rs`
- **What to test**: forwarding prompts (failure text, limit reset, retry context) for both languages

### `daemon/hooks.rs` — Agent signal handling (T007)
**What**: how Claude hooks map to task state, inbox changes, and activity records
- **Key function** `apply_signal()` (lines ~72–280):
  - Maps Signal (enum from claude.rs: SessionStarted, PromptSubmitted, PostToolUse, etc.) → state change
  - Calls `conversation::on_hook()`, `phases::on_hook()`, updates live session state
  - Records activity and inbox attention
- **Signals** (from `delilah_agents::claude::Signal`): SessionStart, UserPromptSubmit, PostToolUse, Notification, Stop, StopFailure, SessionEnd, TurnEnded, NeedsUser, etc.
- **Existing tests** (via grep): signals tested in context of tasks (phases.rs, sessions.rs)
- **What to test**: each signal type with real hook JSON, check live state before/after, inbox Change (Keep/Set/Clear), activity log entry

---

## Test patterns and infrastructure

### Snapshot and golden test approach
No special library required; use Rust's `assert_eq!()` with exact string literals or `include_str!()`.
- **Golden files**: store expected output in source or compile-time strings, assert against
- **Snapshots**: capture output once, commit it, re-assert each run

### Test harness in `run.rs`
```rust
#[tokio::test]
async fn test_name() {
    let app = app().await;              // Fresh AppState with test DB and config
    // or
    let (app, repo) = repo_app(script).await;  // AppState + git repo + fake claude binary
    
    // Set up task, start, and check result
}
```
- Helper: `Config::test_defaults()` — config with home in temp dir
- Helper: `task_with_workspace()` — from autopilot/testkit.rs; full task setup
- Helper: `run(key)` → RunRequest builder
- Helper: git operations via `git(dir, args)` subprocess

### Language handling in tests
```rust
for lang in [Lang::Es, Lang::En] {
    app.lang.set(lang);
    // Run test, check output contains expected language strings
}
```
- Current::set/get() is thread-safe (Arc<AtomicBool>)
- lang.pick("es", "en") selects by variant

### Test isolation
- Each test gets a fresh temp dir for config.home
- Async tests use `#[tokio::test]`; sync tests use `#[test]`
- DB is cleaned up on AppState drop

---

## Related contracts and data-model

**Contracts** (specs/016-agent-providers/contracts/):
- `provider.md` — Signal ↔ hook JSON mapping, applied by `apply_signal()`
- `cli.md` — Claude command-line contract (args, env keys)
- `language.md` — language resolution (from pref + system default)

**Data structures**:
- `SessionRecord` (store_sessions.rs) — a live session with agent, model, permissions
- `Signal` (agents::claude) — hook classifier output (enum)
- `Hook` JSON — raw payload from Claude

---

## Conventions and patterns already in place

### Async task setup
- Tests that touch the store (task creation, session records) must be `#[tokio::test]`
- Synchronous language and string checks use `#[test]`

### Language variants in strings
- Prompts checked in both ES and EN; exact text matters
- Test assertion: `assert!(text.contains("key"))` for structure, `assert_eq!(text, expected)` for exact match

### Session state tracking
- `app.sessions` holds live sessions (in-memory)
- `app.store.get_task(key)` reads database
- Hooks update both simultaneously

### File paths in tests
- Use `app.config.task_dir(key)` for task folders
- Temp dirs from `std::env::temp_dir()` or test helpers

---

## WP-02 deliverables checklist

| Task | File(s) | What to pin | Method |
|------|---------|------------|--------|
| T004 | run.rs tests | Claude command line per session kind | Snapshot: build, extract (program, args list, env keys, cwd), assert |
| T005 | lang.rs tests + notes.rs tests | Prompt text EN/ES | Golden: include_str! or assert_eq! with exact strings |
| T006 | autofix/mod.rs + pr_loop/ tests | Failure/retry/limit prompt text | Golden: same as T005 |
| T007 | hooks.rs tests | Signal→state/inbox/activity per hook | Snapshot: hook JSON → check state/inbox/activity in harness |
| T008 | progress.md | Test suite counts (cargo test --workspace, e2e, app vitest) | Record baseline numbers |

---

## Notes for implementer

1. **Baseline preservation**: After adding tests, `cargo test --workspace`, `cargo test -p delilah-e2e`, and `cd app && npx vitest run` must pass with no code changes to daemon/app.
2. **Language symmetry**: Every prompt test must run with both Lang::Es and Lang::En; assertions should be identical.
3. **Golden text**: Commit exact prompt strings as test assertions; they are the source of truth for what Claude sees.
4. **Hook tests**: Use the contracts/provider.md table as the test matrix; each Signal row gets one test case.
5. **Session kinds**: Cover all branches in `launch_flags()`: conversation, read_only, project, task (with autopilot), saving-mode step, resume.
