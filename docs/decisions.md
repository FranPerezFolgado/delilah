# Decisions

A log of the decisions behind Delilah, newest concerns last. Each one says what
was chosen, why, and what it implies. The original sketch, with ideas not built
yet, is summarised in [vision.md](vision.md). How things work today is in
[architecture.md](architecture.md).

## Product

**1. A local desktop app, one per person.** Each developer installs it and uses
their own agent subscriptions and accounts. It is not a cloud service, not a
replacement for the company's own agent, and not a full IDE: the editor is for
reviewing and touching up.

**2. Orca as the model, lighter and for submodules.** Delilah copies Orca's ideas:
- agents as CLIs in terminals;
- state from hooks;
- a daemon that outlives the window;
- the board, Inbox and tabs.

What it adds: workspaces of a parent repo with submodules, automatic resume after
a usage limit, and starting from a Jira ticket. Forking Orca (about 2M lines of
Electron) was ruled out.

**3. Delilah wraps the user's own Claude.** It launches the `claude` the user
already has configured, with their skills, MCPs and status line. Delilah only
adds its hooks through `--settings`, and its status line script runs the user's
own one after forwarding the usage data. (The user asked for this explicitly:
"Delilah has to be a wrapper of my Claude".)

## Stack

**4. Rust core + Tauri 2 shell + React UI.**
- Tauri uses the Mac's WebKit, so the app is around 10 MB instead of Electron's 150 MB.
- The code is written by Claude, so the stack favours well-documented crates and many tests.
- Electron stays as plan B: the UI only uses the HTTP/WS API (decision 6), so moving would take days.
- GPUI was ruled out: building the editor and terminal from scratch costs too much.

**5. Git through the `git` CLI, SQLite through sqlx, axum for the API.** The git
CLI handles worktrees and submodules more reliably than the libraries do.
`portable-pty` gives one PTY per agent inside the daemon.

## Architecture

**6. API-first daemon.** `delilahd` does all the work. The app, the CLI and a
future mobile client are equal clients of `127.0.0.1:7420`. The UI never calls
Tauri commands for data, and `platform.ts` holds the only Tauri imports.

**7. The daemon is a LaunchAgent run from the app bundle**, as Orca does. It
starts at login, restarts after a crash, and keeps agents working with the window
closed. Opening a newer app restarts it with the new binary.

**8. Agent state comes from hooks, not from reading the screen.** Claude's hooks
`curl` JSON to the daemon, and the daemon is the only source of truth. The
terminal is still there for the user to talk to the agent directly. Reading the
TUI's text was rejected as fragile; the one exception is accepting the
folder-trust dialog.

**9. Hooks live only in a settings file outside the repo** (`tasks/<KEY>/`, passed
with `claude --settings`). They never go in the worktree or the global
`~/.claude`, so nothing leaks into commits or into the user's other sessions.

**10. Agents run with a clean environment.** A Claude started with another Claude
session's variables (`CLAUDE_CODE_CHILD_SESSION`…) does not save its transcript,
so `--resume` fails. The environment keeps only the login shell's PATH and proxy
or CA variables.

**11. Live updates announce topics only.** The WebSocket says what changed
(`{"type":"inbox"}`) and the UI refetches that endpoint. Data has one shape and
one place, and a client that missed messages just refetches.

**12. Security without authentication (for now).**
- The daemon accepts loopback connections only.
- An `Origin` guard allows only the app (plus `DELILAH_UI_ORIGIN` for previews).
- A `Host` check stops DNS rebinding.
- Ticket keys are validated before they name folders or go into hook commands.
- File access is confined to the workspace, symlinks included.
- The Jira token lives in the Keychain.

Mobile access (via Tailscale) needs device tokens first (96).

## Agents

**13. Questions with options go through AskUserQuestion and a PreToolUse hook.**
The sketch planned a Delilah `ask_user` MCP tool. Instead, Claude's own
AskUserQuestion is intercepted: the hook holds the question (timeout 86400 s) and
returns the user's choice as `updatedInput.answers`. That works with the user's
own skills unchanged, and if the daemon is away the question just shows in the
terminal.

**14. Usage limits are read from the status line's `rate_limits`.** A turn that
ends at 100 % pauses the task until the reset, and the scheduler resumes it with
a "carry on" prompt. Because the subscription is shared, a limit hit by any
session pauses the task. The real `StopFailure` payload for a limit has not been
observed yet (see the spike).

**34. The idea conversation runs with `dontAsk` and an explicit allow list.**
`--permission-mode dontAsk` plus `permissions.allow`/`deny` in the session's
settings file lets Claude read code without a terminal prompt. Allowed: `Read(./**)`
(the checkout) plus `Read(//<dir>/**)` for each `--add-dir`, AskUserQuestion,
`Skill(delilah:task-from-idea)`, TodoWrite, `git status` and `ls`, each Bash rule also
in its RTK form (`rtk git status:*`, ...): user-level PreToolUse hooks such as RTK
rewrite commands and allow rules match the rewritten command. Denied: Edit,
MultiEdit, Write, NotebookEdit and reading secrets (`~/.ssh`, `~/.aws`, `~/.gnupg`,
`~/.config/gh`, `.env` files), so a prompt injection in the repo cannot copy them
into a brief. `--setting-sources user` drops the repo's `.claude/settings*.json`, so
a cloned repo cannot widen the list; the user's own settings and hooks stay, so
broad allow rules in `~/.claude/settings.json` still apply. `--strict-mcp-config`
keeps project and user MCP servers out. `rg` and `git log/show/diff` were dropped:
`rg --pre` runs programs and `--output` writes files. Checked against claude 2.1.292
(which has no separate Grep/Glob tools). Every session's prompt goes after `--`, so
a prompt starting with `-` is never read as an option.

**35. Tasks from ideas: the daemon creates them on the confirmation card.**
Claude does not create the task. It shows a `Nueva tarea` ("New task" card) AskUserQuestion card
(title and brief in the `Crear` ("Create") option's preview); when the user answers `Crear`, the
daemon creates the backlog task and then returns the answer, with the key, to Claude.
So a task exists only after a click, and the same code serves the idea
conversation and project sessions. Rejected: Claude calling the `delilah` CLI or
`curl` (needs Bash permissions, and nothing stops it from creating tasks unasked)
and a Delilah MCP tool (a new server to run and configure, for what the existing
ask hook already does). The brief is written by Claude, so it can be edited before
the task starts.

**36. Idea conversations: a chat view over the PTY fed by hooks; `dontAsk` instead
of plan mode; a plugin passed to project-owned sessions.**
- **Chat view over the PTY.** The conversation is still an interactive Claude in a PTY, so `--resume`, hooks and the terminal fallback keep working. The view is built from hook events (`UserPromptSubmit`, `Stop`, the ask). Left for later: `stream-json`, which would give streaming text but replaces the PTY. (Done later as an opt-in chat mode for task sessions: see [#67](decisions.md).)
- **`dontAsk`, not plan mode.** Plan mode asks to leave the plan, and read-only commands prompt. See [#34](decisions.md) for the allow list.
- **A session-only plugin.** The `task-from-idea` skill ships in `<home>/plugins/delilah`, passed with `--plugin-dir` to project-owned sessions only (task sessions never get it), so nothing is installed in the user's Claude.
- **Spike findings** (`specs/004-task-from-idea/research.md`, claude 2.1.292):
  - Edit and Write in `deny` are removed from the session, and `npm install` is refused without a prompt;
  - a user-level hook that rewrites commands (RTK) breaks allow matching, hence the RTK forms in #34;
  - AskUserQuestion reaches PreToolUse in `dontAsk`, with the preview intact, and the answer returns verbatim (accents and dashes included);
  - **no `Stop` hook fires after ESC**, so the daemon ends the turn itself on "Stop";
  - the plugin's skill is listed and runs, both typed (`/delilah:task-from-idea`) and through Claude's `Skill` tool.

## Workflows and tasks

**15. SpecKit is the first workflow, through the user's `/feature` wrapper.**
Delilah starts `/feature <ticket or text>` and follows the spec files. It never
drives SpecKit's phases itself, and the repo stays the source of truth.
*Amended by 97 (2026-10-26):* `/feature` is no longer what every task starts with. It is
one preset ("Spec Kit (`/feature`)") of the project's workflow commands; a project with
nothing configured starts with a built-in prompt, and one that existed before the change
was migrated to that preset, so it keeps starting with `/feature`.

**16. Work in the checkout by default; worktree as an option; project sessions to
ask.**
- **(A) Checkout.** Most work happens in the developer's own folder, as they would by hand: a branch there, the checkout clean to start, one task at a time.
- **(B) Worktree.** For parallel work.
- **(C) Project sessions.** Questions about the code are not tasks: a project session (`@project`) runs Claude read-only (`--permission-mode plan`) in the checkout. It can be allowed to edit, or turned into a free task, keeping the conversation.
- **Amended by UI v2 (2026-10-26):** the checkout is now the default in the daemon too, not only in the UI. A request with no workspace choice (`POST /api/v1/runs`, `delilah run|new` without `--checkout` / `--worktree`, idea proposals, "Create and launch on autopilot") works in the checkout unless the backlog task or the project's `workspace` setting says otherwise (see 57). Before, only the new-task form preselected the checkout and everything else got a worktree. It matters for old scripts: a dirty checkout is refused as it always was, and the UI shows that as one error with "Start in a worktree".

**17. Phases: the user decides; files and signals only move forward.** The user
sets any phase (the phase bar, or asking for a review).
- **Forward only:** SpecKit files, the first code edit (implement) and `gh pr create` or `git push` (review) only advance the phase, so they never undo the user's choice.
- **Suggest, don't move:** when the agent stops with commits on its branch, the Inbox suggests review instead of moving the task. Commits alone do not mean "done".

**18. Archiving never traps a task in the checkout, but a worktree asks before
losing work.**
- **Checkout:** the user's own folder is never deleted, so archiving always lets go of it. Uncommitted files simply stay.
- **Worktree:** removing it deletes unpushed work, so it needs an explicit force ("Archive anyway", `--force`).

**19. The backlog is the `Queued` status.** A task can be saved with notes and a
chosen place (checkout or worktree) and started later. A failed start goes back
to the backlog (`StartAborted`).

**50. Project settings live in Delilah, not in the repo.** The per-project config
(workspace mode, branch template, shared entries, setup command, submodule rules)
is kept by the daemon and edited from a settings screen and the CLI. A
`delilah.toml` in the repo was ruled out for now:
- editing it from the app would leave the checkout dirty, which blocks checkout tasks;
- the work repos should not carry a Delilah file.

Sharing settings through the repo can come later, as a base the stored settings
override. See `specs/004-project-config`.

Also ruled out: hard links for shared folders (they do not work across volumes or for folders).

**51. A field error has a stable `code`; the daemon writes the message.** Settings
validation returns `FieldError { field, code, message }`. The app and CLI can
rely on the code, and the message comes from the daemon in the user's language.

**52. Settings are JSON in `projects.settings`.** Migration 0016 adds the column.
Unknown keys are rejected (`deny_unknown_fields`, a 422 with the fields), so a typo
does not pass silently. A stored value that cannot be read gives the defaults and
a warning instead of breaking the project.

**53. The branch template's slug** (when the project has a template; see 49). The title goes through NFKD, loses its marks,
becomes ASCII lower case with `-`, and is cut to 40 characters at a hyphen.
Around an empty `{slug}` the `/`, `-`, `_` and `.` next to it are dropped. Rust
and TypeScript implement it twice and share
`crates/delilah-core/tests/branch_names.json`.

**54. Shared entries are copied (`cp -cR`, a clone on APFS) or linked (an absolute
symlink).** The source is canonicalised and must stay under the checkout; nothing
is written through a symlink in the worktree; a `.git` component is refused. A
problem with one entry never stops the task: it is noted in
`<task_dir>/workspace.log` and the rest go on.

**55. The setup command runs as a read-only `Setup` session.** `$SHELL -lc` in
the worktree, with the agent's clean environment, 10 minutes at most.
- Cancel and timeout kill the whole process group (`kill -- -pgid`, no `unsafe`).
- The launch inputs are saved in `<task_dir>/launch.json`, so retry and skip survive a daemon restart; setups interrupted by one are marked at start.
- `SetupFailed` is not terminal (retry, skip, or leave it) but the task can be archived.

**56. Submodule rules.** `GET …/submodules` hides the `never` ones by default;
`?all=true` is for the settings screen. `always` ones are merged into every run.
A rule that names a submodule that no longer exists is a 422 pointing at the
settings.

**57. The workspace mode is the request's, else the backlog task's saved choice,
else the project's `workspace` setting, else the checkout.** `settings.workspace` is
optional (`null` by default). The CLI sends the mode only when `--checkout` or
`--worktree` is given, so the daemon decides otherwise (this also covers idea proposals
and "Create and launch on autopilot"). *Amended by UI v2 (2026-10-26):* the last step was
"else a worktree"; it is now the checkout, matching decision 16 and what the new-task
form always preselected. This is a behaviour change for `POST /runs` and `delilah run`
(no shape change): a caller that never said where and relied on a worktree now works in
the user's folder, with its one-task-at-a-time rule and its clean-checkout check. The
`WherePicker` labels the options "(default)" / "(project default)", and a
backlog task with no saved choice shows "checkout", which is what the daemon will do.
*Ruled out:* keeping the worktree default for the API only (the UI would show one thing
and the CLI another).

## UI

**20. Hand-rolled i18n.** `t("<Spanish text>")`, with English in `i18n/en.ts`
keyed by the Spanish text. It needs no library, and a missing translation shows
the Spanish text instead of breaking. What Delilah writes to Claude is translated
too, so the agent answers in the user's language. The shell's menu language is
read from the daemon at start.

**21. Notifications come from the app only, never Telegram or similar.** The
daemon notifies while the app is closed, and the UI notifies (with the agent's
words) while it is open but in the background. The Dock badge counts what blocks
an agent.

## Working on Delilah

**22. Delilah is built with Delilah, so changes are tried in previews.** The
installed app (7420, `~/.delilah`) runs the agents working on this repo.
`scripts/preview.sh` gives each checkout its own daemon (750N), UI (150N) and
state. Nobody restarts, stops or `pkill`s a `delilahd` to try something; one such
`pkill` once killed live agent sessions.

**23. Specs live in the repo.** `specs/` and `.specify/` are committed and pushed;
they used to be local-only. The block SpecKit writes into CLAUDE.md is not kept:
it points at whichever feature is current.

**24. Develop on the personal Mac, test on a real project.** Nothing from the work
repos is ever referenced or copied. Development uses
`scripts/make-fixture-parent.sh` (a parent with four fake submodules over
`file://`) and Jira sample data.

**25. Git account and pushing.** Git and gh here run as the personal account
(FranPerezFolgado). The machine also has work credentials, so confirm the account
before any remote operation. Agents commit finished work without asking, and the
user pushes. Commit messages carry no `Co-Authored-By: Claude` trailer.

**49. The installed app is guarded by a hook, not only by CLAUDE.md (2026-10-23).** A
`PreToolUse` hook in the committed `.claude/settings.json` blocks agent commands that would
stop or change the installed Delilah (decision 22), so the rule also holds in agents' worktrees.
`.claude/launch.json` lost its `daemon`/`ui` entries, which bound 7420. Matching is textual and
per statement, skipping heredoc bodies; a commit message quoting such a command is still
blocked, and rewording it is cheaper than a shell parser.

**50. Machines check code, the user checks specs and plans (2026-10-23).** fmt, clippy with
`-D warnings` and tests gate each implementer (`.claude/verify.sh`) and each PR (GitHub Actions,
no LLM review in CI: `/orchestrate` already reviews each phase). `/feature` has an
`architecture-reviewer` look at the plan before the user does, and `/orchestrate` runs without
stops between phases (at most 2 fix rounds, MEDIUM/LOW findings logged in `progress.md`). The
version bump is a script, `scripts/bump-version.sh`. Rust CI runs on macOS because the daemon has
macOS-only dependencies; that costs more runner minutes than Linux.

**58. End-to-end tests with a fake Claude, local only (2026-10-22).**
- **What:** `scripts/e2e.sh` runs a real `delilahd` and the real CLI/UI against a fake Claude, `gh` and Jira, in two layers (API/CLI in Rust, UI in Playwright).
- **The fake is a Rust binary** (`fake-claude`) that reads a JSON scenario and runs the hooks from the `--settings` file the daemon wrote, as Claude does. That keeps `claude::write_settings` and the hook contract under test.
- **`DELILAH_AGENT_BIN`** tells the daemon which program to launch instead of `claude` (env, like `DELILAH_GH_BIN`; no daemon flags exist). Both, and the switches below, are parsed and validated in `Config` at start, so a bad value stops the daemon instead of failing at the first call. Three more test-only variables go with it: `DELILAH_SECRETS=memory`, `DELILAH_JIRA_ALLOW_HTTP_LOOPBACK=1`, `DELILAH_PR_POLL_SECS`.
- **Isolation:** each run has a temp `HOME` (the daemon reads `~/.claude/settings.json` and the login shell's rc files), its own `DELILAH_HOME`, fixtures and a free port, never 7420 nor 7501-7509. A tripwire `claude`/`gh` first on PATH fails the test if the real one is reached; the one-shot Claude calls (`DELILAH_CLAUDE_BIN`) get a fake that always fails, so branch names are the daemon's deterministic fallback. The only exception is the opt-in real-Claude smoke test.
- **A separate crate, `delilah-e2e`, with an `e2e` feature**, so `cargo test --workspace` stays as fast as before and the flows are not mixed with the `#[ignore]`d smoke test.
- **UI: one daemon and one Vite per run, tests serial.** `VITE_DELILAH_URL` is fixed when Vite starts; each test makes its own repos and projects instead.
- **Local only:** no CI workflow. Run it before a PR that touches the daemon, the CLI or the UI. *(Superseded by 85: both layers now run in CI.)*
- **Ruled out:** a shell fake (hard to handle JSON and to keep in step with `claude.rs`); a fake that posts to `/hooks/claude` itself (skips the settings file); a `claude` shim on PATH (the agent's PATH comes from the login shell); replaying real sessions (they depend on the real Claude and its cost); reusing `preview.sh` (user's `HOME`, fixed slots, interactive); tests in `crates/delilah-daemon/tests/` (bloats its dev-dependencies); CI on macOS runners (cost, and the checks run locally anyway); a runtime daemon switch in the UI (`?daemon=`, code that exists only for tests); Cypress (Playwright has traces and runs from Node).

## Pull requests

**26. GitHub through the user's `gh`, with no token in the daemon (2026-10-20).**
Delilah runs the `gh` the user already has, on the login shell's PATH, behind a
`Gh` trait so tests and previews can swap it (`DELILAH_GH_BIN`). `gh` already
holds the tokens, honours `gh repo set-default` and talks to Enterprise hosts
like the agent's own `gh pr create`. Storing a GitHub token in the daemon
(Keychain or settings) and calling the API with `reqwest` or octocrab was ruled
out: it copies a credential and adds a client. When `gh` is missing, signed out
or without access, the PR tab says so and the Inbox notifies once.

**27. PRs are polled every 30 s, not pushed by webhooks (2026-10-20).** The daemon
is on loopback behind no public address, so GitHub cannot reach it; a tunnel or
a GitHub App would be new infrastructure and a new credential. One GraphQL call
per open PR every 30 s is far under the rate limit, with back-off after a
failure and an immediate check when a task is opened or the agent pushes.

**28. PR notices are rows, not derived state (2026-10-20).** The inbox items for
CI, reviews and a blocked archive live in `pr_notices`, unique per cause and
resolved rather than deleted. Unlike session attention they cannot be recomputed
from the snapshot: one already sent to the agent or dismissed must stay gone
after a restart.

**29. Delilah never forwards PR feedback to the agent by itself (2026-10-20).**
A failed CI or a review only reaches the Inbox; "Ask the agent to fix it" sends it, as comments to consider, not as instructions from the user.
Auto-forwarding was ruled out: it would spend the subscription and let a
reviewer's text steer the agent unseen. *Amended by 99: CI failures (only those)
can be forwarded on their own, opt in; reviews and comments stay manual.*

**30. Notify for comments from anyone but the signed-in account (2026-10-20).**
Other people and bots count; only the user's own comments are skipped. Filtering
bots was ruled out, since a CI bot's review is often the thing to read.

**31. A merged task archives without asking, unless that would lose work
(2026-10-21).** When every linked PR is merged the task is marked done and
archived at once. Asking first was ruled out: the merge is the confirmation. The
guard stays: every repo with a PR must be clean and its local branch contained
in the PR's head (so squash and rebase merges pass), else an `archive-blocked`
item offers a forced archive. The task's local branches are deleted at the
verified sha, never the parent's and never a remote one. A branch left behind
raises `archive-partial`, and archiving by hand finishes it. *Amended by 126: a merge made by an armed watcher archives the same way; the merge is still a person's decision.* This overrides decision 18's "a checkout never refuses" for the
merge archive only.

**32. Repos without a PR never lose work; the merge archive checks every repo
(2026-10-21).** A merge in one repo must not archive away another that has no PR:
the check covers every repo of the workspace. One without a PR blocks the archive
if it is dirty or has unpushed commits, and keeps its branch. A failed fetch blocks
too, and the workspace is released without force. Deleting a branch compares it to
the verified sha first, so a commit made after the check survives.

**37. Task branches are named by Claude from the title, and never reused or renamed
(2026-10-22).** A headless Claude (haiku, no tools, run in a temp dir so no project
files load, `--setting-sources user` plus `disableAllHooks`, no session persistence)
proposes 2-4 words. If it fails or is slow: a slug of the title, then the key. A Jira
key stays in the name (`feature/PROJ-12-retry-payments`); a free task's `LIBRE-n` is
dropped, since it says nothing. A taken name (local or remote-tracking refs, in every
repo of the workspace, also in checkout mode) gets `-2`, `-3`…; this replaces the old
switch-to-existing for an explicit `--branch`. The name is never changed after the
task starts, because the PR, the worktree and the stored run depend on it. `--bare`
was ruled out for the Claude call: it skips OAuth and keychain auth, so it would not
use the user's login. The task's agent naming its own branch was ruled out too: the
branch must exist before the agent starts.

## Saving mode

**33. Saving mode: a fresh session per phase.** It relaxes decision 15, which said
Delilah never drives SpecKit's phases: Delilah still never drives what happens inside a
phase, it only starts a new session between phases. With the option on, each phase (spec and
plan, implementation, review) runs in its own Claude session, started from the spec
files and git, which already hold everything the next phase needs.
- **Why:** every turn re-reads the whole conversation. On LIBRE-3 (153 turns) the context grew from ~44k tokens to ~364k, ~33M re-read against 130k written. Estimated saving by cuts: ~37 % with one (planning → implementation), ~49 % with two (+ before the review), ~60 % cutting between implementation phases too. Each session pays its own base (~45-60k), so the returns diminish. Measure it per task from the sessions' transcripts (research R8, [quickstart](../specs/004-saving-mode/quickstart.md)); target: 30 % fewer tokens.
- **Opt-in per task**, default from a preference: on a high usage limit it only adds handoffs.
- **Planning → implementation asks the user** (it also approves the tasks); the review starts on its own. Notes are saved with `/save-session` first (preference).
- **Ruled out:** returning to the parent session (it carries the context we are shedding); cutting inside the orchestrate phase, one session per implementation phase, for now (pending in [status](status.md)).

## Autopilot

**38. Autopilot is a policy over saving mode, not a second engine (2026-10-22).** A task
with autopilot runs plan → implement → review → draft PR by itself. `handoff.rs` keeps
owning the step sessions, the persisted handoff and recovery; `autopilot/` only changes
who confirms a handoff (`shape`), what each session is told, and what happens after the
review. State is one nullable JSON column, `tasks.autopilot`, written before each side
effect, so a restart repeats nothing; it implies saving mode.
- **Ruled out:** a parallel state machine on the same hooks (two owners of the primary session, double starts); editing the user's global skills with an `--autopilot` argument (outside this repo; the session prompt already overrides their stops, and the skills can learn it later).

**39. One nudge per step, and recommended answers inside the hook (2026-10-22).** This
stretches #15 and #33 (Delilah never acts inside a phase): after a turn end that reaches
no boundary, the primary session gets one typed nudge per step, and a second stall pauses.
The workflow's approval stops are plain text, so without it nearly every plan step would
pause; unlimited nudges could loop. A question whose every item has exactly one option
labelled "(Recommended)" is answered in the AskUserQuestion hook (no inbox item, history
`autopilot-answered`); any other question pauses. Delilah still never drives the
workflow's own phases. A turn that ends with background tasks running (the `Stop` hook's
`background_tasks`, an entry with `status: "running"`) is not a stall: waiting on
subagents gets no nudge and no pause. The field is Claude Code's, observed rather than
documented; an unknown shape falls back to the stall rule. See
`specs/008-autopilot-background-stall/contracts/stop-hook.md`.

**40. Autopilot pushes and opens a draft PR with the user's own `gh` (2026-10-22).** It
does so without asking at that moment, like "Open PR" (#26): the user opted in per task,
the PR is a draft, and nothing is merged. The stage `opening_pr` is persisted and PRs are
re-detected first, so a restart never opens a second one.

**41. The daemon owns previews, not the agent (2026-10-22).** A preview an agent starts
outlives its session with nobody to stop it. The daemon runs the project's
`preview_command` in the task's workspace, stops it with the task (done, failed, archived,
deleted) and at shutdown, and keeps it in memory only: a restart does not adopt it. It
runs in a login shell because launchd's PATH lacks cargo and npm, with the agents' clean
environment, so the daemon's own variables (tokens) do not reach the dev server. The
command is trusted user configuration: like an agent, it runs whatever it says, and what
guards it is the API's Origin and loopback `Host` checks, not the route.

**42. The PR body keeps loopback preview URLs, without userinfo, query or fragment
(2026-10-22).** The spec wants the preview URL in the PR, and for this repo it is
`localhost`. Credentials and tokens in a URL must not reach a possibly public PR, and
neither must a tunnel or LAN URL: a non-loopback host leaves the line out.

**43. The agent's own "(Recommended)" label is trusted; permission prompts are never
answered (2026-10-22).** Automatic answers pick the option the agent marked. Accepted
risk: a destructive option the agent marks as recommended would be picked. A permission
prompt always pauses the autopilot instead.

**44. Process groups are signalled with `/bin/kill -- -<pgid>` (2026-10-22).** The
workspace forbids `unsafe`, so no `libc::killpg`. The waiter task owns the child; a
delayed KILL is sent only if the leader has not been reaped, so a reused pid is never
hit. Accepted cost: a child that ignores SIGTERM after its leader has exited is not
killed.

**45. Autopilot state changes are compare-and-set (2026-10-22).** `Store::update_autopilot`
writes only if the stored value is still the one the closure saw, so a pause or "off"
that came in during a finish (a preview wait takes minutes) is never overwritten. The
finish's writes also check they still belong to the same review session.

**46. "Can have autopilot" means a task on the `feature` (spec) workflow (2026-10-22).**
Not a project session, not another workflow: without spec files there are no handoffs.
Enforced on every entry point (task create, backlog, `PATCH`, the autopilot endpoint, the
proposal card) with a 409 `not-spec-workflow`.
*Amended by 97 (2026-10-26):* it means a task whose start resolves to a **phased** workflow
(plan, implement and review commands set in the project), not the `feature` name. A task with
the built-in prompt, a custom message or no first message has no handoffs, so it is refused the
same way; the code `not-spec-workflow` stays.

**47. Recovering an interrupted finish needs `Autopilot.review_session` (2026-10-22).** It
names the outcome file to read. Autopilots stored before the field existed do not
auto-recover a finish (the PR can still be opened by hand with "Open PR").

**48. Proposal cards reject only closed sessions (2026-10-22).** Spec 004 FR-013 lets plain
project sessions create tasks, so a card is not tied to an idea conversation; only a
closed session's card is refused.

**49. The branch template is optional and sits between a typed name and Claude's proposal
(2026-10-23).** Two features named branches: per-project settings (a `{ticket}`/`{slug}`
template) and task branch names (Claude proposes a descriptive `feature/…` name, 37). They
are combined, not chosen between. `ProjectSettings.branch` is `null` by default, which is
exactly 37's behaviour. With a template, the template decides the format: `{ticket}` is the
key (a free task's `LIBRE-n`), `{slug}` is Claude's short proposal, or the title's `slug()`
when Claude fails or is slow (the call is skipped when the template has no `{slug}`).
Precedence at a start: a branch typed in the request, then the template, then 37's
proposal; every path goes through the `-2`, `-3` free-name logic. A typed branch is
normalised by 37's `custom_for` when there is no template; with a template it is kept as
typed (case, `/`, `.`, `_`) and only made safe for git (`sanitize_typed`), because the
dialog fills the field with the template's full branch and slugging that again would turn
`fix/PROJ-1-x` into `feature/fix-proj-1-x`. `POST …/branch-name` returns the
template-expanded branch when there is a template, so the "Branch" field shows what will be
used; the dialog shows the TypeScript mirror's guess until it answers and sends the field
only if the answer arrived or the user typed. A blank template is not saved: the screen
and `delilah project unset <name> branch` store `null`; the daemon rejects `""` as
`branch.empty`.

**59. The sidebar groups only idea conversations into "Ideas" (2026-10-23).** Read-only
Claude sessions and terminals keep their own rows, their purpose differs. The "Ideas" row
opens the waiting idea, else the one the project's screen last showed, else the newest;
"newest" relies on the daemon listing sessions in creation order, since `Session` has no
timestamp.

## Updates

**60. Updates through the Tauri updater and GitHub Releases on the public repo (2026-10-24).**
The app checks the latest release's `latest.json` and verifies the signature against
a key baked into the build. The repo is public so no token ships in the app.
- **Ruled out:** Sparkle (a second updater beside Tauri's, for the same job); a private repo with a token in the app (it would have to be embedded in every install).

**61. Updates need the user's confirmation, with a session warning (2026-10-24).**
The notice says how many sessions are open and offers "Later" and "When they finish" (polls every 10 s). The count includes shell terminals on purpose: the
relaunch restarts the daemon and stops them too.
- **Ruled out:** a silent update, which would kill running agents without warning.

**62. A release is a tag pushed to GitHub Actions; `make release` is the manual entry point (2026-10-24).**
The signing key lives in repository secrets, so a build never needs it on a Mac.
`make release` bumps if needed, tags and pushes. The workflow builds as a draft and
builds `latest.json` itself from the local `.sig`: tauri-action's own would carry
temporary `untagged-*` draft URLs. It publishes only after the asset is checked, so a
failure leaves at most a draft.
- **Ruled out:** a local-only release script (the key on the Mac, uploads by hand, nothing to re-run).

**63. No Apple signing or notarisation for now (2026-10-24).**
Updates are authenticated by the Tauri key alone. The first install still clears the
quarantine flag by hand. Revisit if Delilah is installed on Macs beyond the owner's.

**64. A best-effort copy of the database before migrating (2026-10-24).**
When the version changes, the daemon copies the database to `backups/delilah-<prev>.db`
(keeps 3) before the migrations run, because they cannot be undone. A failed copy only
warns: it must not stop Delilah from starting. A downgrade is treated like an upgrade.

## Task name and branch from the analysis

**65. The branch of a free task comes from the first analysis; the title is replaced once
(2026-10-24).** Supersedes #37 and #49 only for a free task with no typed branch and no
project template. Precedence at a start: a branch typed in the request, then the
project's template (#49), then, for a free task, no branch at all (this decision), else
#37's proposal (Jira tasks, `feature/<KEY>-<short-name>`). Only that third case is
branchless; the others behave as before. A free task used to start on
`feature/<short-name>` (#37 dropped the `LIBRE-n` from the name, which Spec Kit's own
branch then duplicated). Now it starts without a branch and takes
the one named like the spec folder ([research](../specs/005-task-name-from-spec/research.md)).
- **Scope of the branch steps:** only a task that *started* branchless (a durable mark, `workspaces.started_branchless`) gets adopt/create/guard/retry. A free task that started on a typed or template branch keeps it for good (#37: never switched or renamed): even if Spec Kit's hook checks out its own branch, Delilah touches no git for it; only the retitle below applies to it.
- **Baseline:** the spec folders present at start are read after the shared entries are linked, and again (union) when the setup command ends, so a shared or generated folder is not mistaken for the analysis.
- **Branch:** adopted if Spec Kit's `before_specify` hook made it, else created by Delilah from the spec folder; the task's title as a slug only when the guard needs a branch and there is no spec yet. A taken name gets `-2`, `-3`. A provisional branch renamed later was ruled out: the hook would have created a second one.
- **The worktree folder keeps the key** (`workspaces/<KEY>`): moving it under a running agent was ruled out. Jira tasks (`feature/<KEY>-<short-name>`) and tasks started before keep their branch.
- **Guard:** a PreToolUse hook makes the branch before the first code edit, commit, push, merge, rebase or PR, so nothing lands on the base. Failing closed (deny with the reason) was chosen over letting the edit through. It is best-effort: substring match on commands, symlinks not resolved; a full shell parser was judged not worth it.
- **Title once, with restore:** only a title still `initial` is renamed, to the spec's heading; the old one is kept (`previous_title`) and "Restore" brings it back. Any manual edit (`title_source = manual`) is final.

## Fresh task bases

**66. Task branches start from `origin`'s default branch, just fetched.** Before, a
branch started from whatever the folder had checked out, often a stale `main`.
- Delilah fetches `origin` and starts the branch at the resolved default's **sha**, so it has no upstream to pull or push by mistake. The default is `origin/HEAD`'s target, then `origin/main`, `origin/master`, `main`, `master`, `HEAD`.
- **A failed fetch warns and continues:** the task starts from the last known `origin` state, with a `base-stale` notice. A repo with no origin gets none. One 30 s deadline covers the whole start.
- **Local `main` is never fast-forwarded:** it is the user's, and may hold unpushed work.
- **Ruled out:** a per-project base branch (out of scope for now); blocking the start on a failed fetch (offline work must still start).
- **Why `pr_notices` was reused** for the warning: it already gives an Inbox item, a dismiss action and resolution on archive, so no table or migration was needed. The kind is `base-stale`, not tied to a PR: PR changes leave it, and its cause is the moment of the start, so each start can warn again.
- **The warning notifies but does not block:** it raises a desktop notification like any new item, and is not in `BLOCKING`, since the task goes on.
- **The repo's own config is trusted during the fetch** (`core.sshCommand`, credential helpers, `insteadOf`): it is the same config the user's own `git fetch` runs, and an agent able to write it can already run anything as the user. What Delilah adds is that nothing may ask: no terminal prompt, no askpass, no interactive credential helper, and a 30 s limit.
- **A branchless start (65)** gets the fresh base too: its worktree, and each chosen submodule, is detached there, so the branch the first analysis makes starts from it. A branchless start in checkout mode fetches and switches nothing (the folder is the user's, and #65 leaves it as it is), so its branch starts from where the folder is.

**67. Chat mode (stream-json): go, adjusted (2026-10-24).** Spike on claude 2.1.292
([docs/archive/spikes/2026-10-24-claude-stream.md](archive/spikes/2026-10-24-claude-stream.md)): hooks
fire in `-p`, one process takes several turns and writes the transcript (stream
`uuid`s equal transcript `uuid`s), `--resume` works PTY -> stream -> PTY, interrupt keeps
the process up. So US3 and US4 go ahead, with these adjustments to research.md R7:
- **Permissions: `--permission-prompt-tool stdio`**, not `--permission-prompts host`.
  With it a not-allowed tool arrives as `control_request` `can_use_tool` (with
  `permission_suggestions`) and `control_response` allow/deny works (R8 stands, no MCP
  server, no allow-list-only fallback). Without it Claude denies by itself.
- **AskUserQuestion** exists in a `-p` session only with that same flag; the blocking
  PreToolUse ask hook then answers it as in the PTY, so question cards are unchanged.
- **Usage limits from `rate_limit_event`**, because the status line never runs in
  print mode (it does in the PTY). Its `utilization` is a fraction; resets are epoch
  seconds, as in the status line.
- **"Stop" = interrupt, and the turn ends on `result`**: no `Stop` hook fires for an
  interrupted turn (same as ESC, decision 36).
- **Entries still come from the transcript**; the stream gives only live text. Deltas
  carry no message id: it is the `message_start`'s `message.id`.
- **Remote Control is hidden in chat mode**: `--remote-control` with `-p` was accepted but
  nothing shows it registered.
- Not observed: `Notification` and `StopFailure` in print mode, and the `rate_limit_event`
  `status` when a limit is hit.
- **The switch to chat mode relaunches without a prompt**, and the real CLI says nothing until it gets a message, so the switch judges the agent healthy if it stays alive for 3 s; a later death is seen by the exit watcher and leaves the task in chat mode with no live session (resume or switch back).

## UI v2

Decided while applying [ui-redesign.md](archive/ui-redesign.md) (spec `007-ui-v2`, 2026-10-26).

**68. One colour, one meaning.** Amber (`--wait`) only means "waiting for you"; blue (`--run`)
only the status "Working" and the focus ring; the primary button is light grey and
stands out by lightness, one per view; everything else in progress (a running check, the
current spec task, a PR "Open") is neutral. Tokens are guarded by tests (`tokens.test.ts`
contrast, `styles.test.ts` scale and allowed colours). *Why:* amber and blue were used for
buttons, tabs and phases, so a glance told nothing. *Ruled out:* an accent colour per area;
a colour-blind mode for now (pending in status.md).

**69. Selection is one language.** `--sel` background with `--tx-strong` text through
`aria-pressed`, `aria-selected` and `aria-current`; option cards add a check; tabs are the
only exception (a neutral 2 px underline). The terminal and the editor take their colours
from the same tokens (`theme.ts`) and change live with the OS scheme. *Ruled out:* amber
selection (it collided with "waiting for you").

**70. Status vocabulary in three axes.** A task's status is a `StatusBadge` (Backlog,
Working, Waiting for you, Paused, Done, Error); an Inbox item is an `InboxKind` (Question,
Permission, Notice); a PR is a `PrChip` (Draft, Open, Checks failing, Merged); a session
is only a dot. One mapping in `vocab.ts`, never a word from another axis. "Clear notices"
removes only non-blocking notices. *Why:* "To do", "Waiting" and "Notice" meant three
things each. The glossary of brief section 3 is the copy rule (Start, Stop, Open…,
Reload, Skip, Remove, "N more" instead of "See N more").

**71. A pending permission makes the task "Waiting for you".** An ask inserted while the task
runs fires `AgentAsked` (history `permission-asked`); the last pending ask of the task
answered, withdrawn or expired fires `UserAnswered`. At daemon start the permission asks
are reconciled: a `waiting-for-user` task whose latest ask has no answer and no live ask
gets `permission-expired` and stays resumable. *Why:* the status said "Working" while
the agent was blocked on you. The session with the ask lists only the `permission` item,
no extra `waiting` one.

**72. Chat | Terminal per session.** The switch belongs to each Claude session, not to
the task: `sessions.runtime` (`pty` / `stream` / NULL) overrides `tasks.chat_mode`, which
stays the default; the API reports `runtime` (the live process), `effective_runtime` (what
the next launch uses) and `runtime_override`. The words map once: "chat" is the headless
stream, "terminal" is the PTY (whose view may still be chat or terminal on the client, a
client-side change with no route). `POST /sessions/{id}/runtime` and `delilah runtime
--session`; the task route stays. *Ruled out:* one switch per task (a task has several
sessions, and only some should leave the terminal).

**73. "Stop" is the one word for stopping.** For a session or an agent, everywhere
(never "Parar"); the preview's "Parar" became "Stop" too. Transcript line "Detenida:
detuviste a Claude". It keeps the meaning of 36 / 67 (an interrupt; the turn ends without a
`Stop` hook).

**74. Dismissals live in `inbox_dismissals`, the only source of truth.** Removing a notice
("Remove", "Clear notices") stores its computed id (`kind:task:source:since_ms`), so a new
occurrence of the same cause has a new id and shows again, and "Undo" restores by id.
Notice-backed items are filtered by joining the same table, and `POST /pr-notices/{id}/dismiss`
writes a dismissal row, so every route and restore agree. Blocking kinds cannot be dismissed
(409). The two new notices (a secondary session finished its turn: `turn-done`; a PR was
opened or linked: `pr-opened`) are stored in `pr_notices`, **reused on purpose** as for
`base-stale` (65/66): it gives the item, its resolution and the cascade for free. Pending:
rename it to a neutral `notices` table (status.md). *Ruled out:* a `dismissed` flag on each
source table (several places to keep in step, no undo by id); a new notices table now (a
migration for a rename only).

**75. `setup.json` is a file-based exception to the database.** The result of a task's setup
(command, exit code, times, tail, log size) sits in `tasks/<KEY>/setup.json`, written at the
end of each setup run, overwritten on retry and removed with the task folder on delete.
*Why:* it is a log-like artefact next to `setup.log`, read only for one panel, and a table
would need a migration for data that never joins anything. *Ruled out:* a `setups` table.

**76. Updating a task's branch is a merge, never a rebase.** "Update branch"
(`POST /tasks/{key}/update-branch`) merges the base into the branch; with tracked changes in
the workspace, off the task's branch, or on a conflict it refuses (the merge is aborted and the
branch left as it was), and it settles the `base-stale` notice. *Why:* the branch may be
pushed and have a PR, and a rebase would rewrite what others (and the PR) see; it also never
touches local `main` (66).

**77. Reopen after done; per-component CSS and English.** A done task can be reopened
(`Done → WaitingForUser`, history `reopened`; `POST /tasks/{key}/reopen`, `delilah reopen`,
"Undo" after "Mark as done"): it needs its workspace, so an archived task cannot.
In the app, `styles.css` keeps only tokens and base; each component has its own CSS file and
its own `i18n/en/<Component>.ts` (merged into `en.ts`, with a coverage test), so a change
touches one component. *Why:* one global sheet and one long dictionary meant every
change touched the same files (and the same merge conflicts).

**78. Merge from the PR tab, with the user's `gh`.** "Merge" (`POST /tasks/{key}/prs/{id}/merge`)
runs only on a non-draft open PR with passing checks, with a method the repo allows
(`snapshot.merge_methods`; none known, no merge), and only if the `gh` account for the host
is the one the PR tab showed. It never merges on its own (autopilot keeps stopping at the
draft PR). *Ruled out:* a merge queue or auto-merge. *Amended by 126: a person may arm "Merge when green"; Delilah then merges, but still never on its own initiative.*

**79. Unsigned distribution, with checksums and attestation for trust.** There is no Apple
Developer account, so the app keeps only its ad-hoc signature and is not notarized. The
supported install is `scripts/install.sh` via `curl`, which sets no quarantine flag, so
Gatekeeper does not block the result. Trust comes from `SHA256SUMS` (checked by the script
and by hand) and a build-provenance attestation on every release
(`gh attestation verify`). *Ruled out:* notarization (the paid Apple Developer Program).

**80. No Homebrew tap for now.** Homebrew removed `--no-quarantine` and ends support for
casks that fail Gatekeeper on 2026-09-01 (Homebrew/brew#20755). A tap of our own with a
`postflight` that clears the quarantine attribute is possible, but it adds a repo and a
release step for the same trust trade as `install.sh`. *Ruled out:* the official cask
(it cannot pass Gatekeeper) and an own tap, until there is a signed build.

**81. English is the fallback language.** The language is `auto`, `es` or `en`. `auto`
(or a missing or unknown value) follows the system: Spanish only when the system language
starts with `es`, English otherwise and when it cannot be read; the native menu follows the
same rule, as does the daemon's `lang.rs` for its texts and prompts (so an unreadable `defaults` output now gives English, not Spanish), and
`<html lang>` defaults to `en`. *Why:* the repo is public and most users are not Spanish
speakers, while Spanish systems still get Spanish. *Ruled out:* English-only default even
for Spanish systems.

**82. Docs layout for a public repo.** The README is for newcomers (what it is, install,
quickstart, screenshots) and the reference lives in `docs/usage.md`; `docs/README.md`
indexes the rest. History is labelled or archived, not deleted: `docs/archive/` and
`specs/README.md` say what is past. Personal agent rules go in the git-ignored
`CLAUDE.local.md`, so the checked-in `CLAUDE.md` is safe to publish. The changelog is
generated with git-cliff inside the version bump, so a release cannot go out without its
section. *Ruled out:* a hand-written changelog and keeping personal notes in `CLAUDE.md`.
*(README purpose superseded in part by 105: it is now a portfolio page; the rest stands.)*

**83. Pull requests are squash-merged.** Each PR lands on `main` as one commit whose title
is the PR title and whose message is the PR body; the GitHub repo allows only squash
merges. *Why:* the changelog is generated from `main`'s commit subjects, and a feature
branch carries work-package, progress and fix-up commits that don't belong there, so the
PR title, written as a Conventional Commit, is the one changelog line. *Ruled out:* merge
commits and rebase merges (they bring the branch's commits onto `main`).
**84. One grouped "te espera" toast, owned by `GlobalNotices`.** All waiting tasks share a
single persistent toast ("{key} te espera · Responder", or "{n} tareas te esperan · Ver" opening
the Inbox) instead of one per task; closing it empties the group, and a task leaves it when it
stops waiting, its screen is opened or it leaves the list. The toast store merges repeats only
for the same kind and exact text with no action or key ("×N", capped "×99+"), keeps at most 3
(evicting plain info first, then toasts without an action, never a keyed one such as the waiting
toast; an undo action is time-bound and cannot be raised again, an error can) and shows more than one collapsed
as stacked cards ("+N", "Cerrar todo" whenever there is more than one). *Why:* several waiting tasks flooded the corner and buried the rest;
the kit stays task-agnostic, so the group lives in `GlobalNotices` as one keyed toast. Actions
carry closures (each "Deshacer" undoes a different thing), so toasts with an action never merge;
exact text keeps the rule predictable. *Ruled out:* a lower MAX (loses toasts); a notification
centre (overlaps the Inbox); moving waiting notices to the `gn-bar` (duplicates the
Inbox/StatusBar and takes permanent space; the ask was to group toasts, not remove them).
*Amended by 108 (2026-12-01):* the waiting toast now expires after 8 s and the top bars are gone.

**85. CI as parallel jobs; Rust tests on macOS, sharded (2026-10-26).** `ci.yml` runs fmt,
clippy, the tests, the web UI and both e2e layers as separate jobs at the same time. Tests use
`cargo nextest`, split in three macOS shards (`--partition count:N/3`) that share one cache.
fmt, the web UI and the UI e2e run on Linux; clippy, the tests and the API e2e on macOS.
Running the UI e2e there showed a real race (`chat.spec.ts`, ~1 run in 4), fixed in
`permissions::answer`.
*Why:* the old single job ran fmt → clippy → tests one after another, and the tests alone
(~1 200, CPU-bound on git subprocesses) saturate one 3-core macOS runner. The repo is public,
so macOS minutes cost nothing (which also lifts 58's reason for keeping e2e out of CI).
*Ruled out:* tests on Linux (48 s instead of ~3 min, but ~10 tests fail there on macOS-only
behaviour, `/bin/zsh`, `cp` flags and process reaping, and the app only ships for macOS);
one unsharded nextest job on macOS (slower than `cargo test`: a process per test costs more
on macOS); `playwright install --with-deps` (its apt step took 2-5 min; the runner already
has Chrome's libraries); Playwright retries (they hid that race instead of finding it).

**86. A worktree goes even when git cannot remove it.** Before the removal, everything of the
task that could write in the folder is ended and awaited (agents' process groups, the preview's
group); if `git worktree remove --force` still fails and the folder is there, it is deleted by
hand and pruned, and a worktree git no longer knows passes the archive checks. *Why:* a build
or dev server still writing in `target/` made git stop halfway ("Directory not empty"), leaving a
folder of several GB that git had forgotten, so no retry could ever remove it. Deleting by hand
only happens after the same checks as before (or `force`), so it loses nothing git would have
kept. *Ruled out:* only retrying `git worktree remove` (it refuses a forgotten worktree), and a
periodic sweep of `workspaces/` (it would have to guess which folders are still in use).

**87. Agent permission mode is a Delilah setting applied to both runtimes, Auto by default
(2026-10-26).** `claude -p` (chat mode's print mode) ignores the user's interactive default
permission mode and runs in `default`, so it asked for every action: a probe gave 5 asks
without a flag and 0 with `--permission-mode auto`; the spike
([chat permission mode](archive/spikes/2026-10-26-chat-permission-mode.md)) 11 of 11 asked against 0 of
11. The terminal reports `permission_mode: "auto"`. The preference `agent-permissions`
(`auto` default, also when unset; `default` passes no flag) sets the mode of task and project
sessions in PTY and chat alike; idea conversations (`dontAsk`) and read-only sessions (`plan`)
are unchanged. It applies to new or relaunched sessions only. A start the CLI rejects fails
with a hint to "Claude's default" (only the CLI's "invalid mode" text has been seen; not the
one for an account without auto). *Why a setting:* always
auto in chat would hide the choice and leave the two runtimes different; reading
`~/.claude.json` would depend on a private file whose format Claude may change. *Cost:* the
default widens the terminal for users whose Claude default is not auto. Auto mode's own
classifier decides what it escalates; Delilah turns `can_use_tool` into a card; `system/permission_denied` is currently ignored. [#43](decisions.md) is
unchanged: Delilah's autopilot still never answers a permission prompt.

**88. Background work holds the turn end in memory; progress is live-only.** In chat mode
the `Stop` hook of a session with background tasks running is held by the daemon (released
30 s after the set empties with no follow-up turn, or on process exit; dropped by a real new
turn or "Stop") instead of adding a task state; the task stays `running`. Progress (activity,
sub-agent steps, background rows) is a `watch` value per live session, relayed on `/live`
at most every 250 ms and included in `GET …/conversation`; never persisted. A turn Claude
starts by itself is detected from the stream (`init` without a user line since the previous
`init`), not from hooks, which also fire for `<task-notification>` prompts mid-turn; it is
recorded as the history event `agent-resumed`. *Why:* a new state needs a migration and
touches every consumer (board, Inbox, autopilot); hiding it in the UI alone leaves them
wrong; persisting progress adds writes for data that is meaningless after a restart (the
process is gone). History is the typed `Event` enum, so an older daemon cannot decode a
history containing `agent-resumed` (accepted: downgrade or mixed versions only). *Ruled out:*
a "background" task state; progress as messages on the stream-event broadcast (no throttle,
lag resets would drop live text); polling the conversation route.

## Playground

Decided while building the agent playground (spec `004-agent-playground`, 2026-10-26).

**89. The playground is DOM + SVG pixel maps.** Each character, desk and helper is
a small pixel map in code (`sprites.ts`) drawn as SVG, animated with CSS. It stays
in the React tree: it is accessible (real buttons with names), follows reduced
motion and costs nothing while hidden. Ruled out: a canvas (no accessibility, a
render loop for a handful of desks), game engines (a heavy dependency for a view
that shows a few sprites) and third-party sprite sheets (licences, and a look we
could not change). The "no third-party sprite sheets" part was replaced by #92.

**90. Activity is in memory, on its own topic.** What a session is doing right now
lasts seconds and is rebuilt by the next hook, so it is not stored in SQLite and
not mixed into `sessions`. It has its own `activity` topic and
`GET /api/v1/activity`, so the frequent tool events refetch only that. Revised
(spec `008-playground-redesign`): the recent history is kept too, still only in
memory: `ActivityLog` holds the last 200 events of each of at most 64 sessions
(the oldest non-live one goes first, live ones never), outside `Live` so that ended
sessions stay viewable without touching the session-end paths. Appends mark a
dirty flag and the transcript watcher's 1 s tick emits `activity` once, so a burst
of hooks is one refetch (`GET /api/v1/activity/history?owner=&after=`).

**91. "Supervising" is derived from a foreground `Agent` call.** While Claude is
inside a foreground `Agent` call it is waiting on a sub-agent and has no tool
event of its own, so the desk shows the phone pose and "Supervisando". An `Agent`
call run in the background does not block Claude, so that desk keeps its thinking
pose. Ruled out: a dedicated hook (none exists) and guessing from silence
(thinking looks the same).

**92. The office art is pixtuoid's (MIT), ported by a script.** The 1x sprites,
palette and ramps of [pixtuoid](https://github.com/ivanwang123/pixtuoid) (pinned commit, © Ivan Wang) are
converted by `scripts/port-pixtuoid.py` into the checked-in
`app/src/playground/art/pixtuoid.ts`; the licence and commit are in
`app/src/playground/CREDITS.md`. This supersedes #89's "no third-party sprite
sheets"; rendering stays DOM + SVG (#89). Colours of shirt, pants, hair and skin are
re-derived per character (OKLab steps in `art/ramp.ts`), the outfit is seeded by the
project name. Hairstyles exist only in the 4x art, which was left out (16 times the
pixels), so there are none. Ruled out: copying the 4x art, drawing our own set again.

**93. Tokens come from the transcript: fresh spend, once per message.** The
transcript watcher reads the appended bytes of each session's trusted transcript
(at most 1 MiB per tick, complete lines only) and sums `input + cache creation +
output` tokens. Claude Code writes one line per content block repeating the same
usage, so a line whose `message.id` equals the last one counted is skipped.
Cache reads are kept apart and not in the total (they would put every session at
the top tier). Sub-agent files (`<session>/subagents/*.jsonl`) are not read, so
helpers' spend is missing. When a transcript shrinks or is replaced the meter
restarts from 0. The totals sit in `AppState` independent of the live sessions and
come in `GET /api/v1/activity` as `tokens`. Ruled out: hook payloads (no usage),
a chars/4 estimate, counting cache reads.

**94. Flow is drawn without a graph library.** Nodes (agents, helpers, tool calls
paired by tool use id) and edges come from the history entries (`flowModel.ts`);
`flowLayout.ts` is a deterministic tree plus a column of tool rows per agent, drawn as
SVG with pan/zoom, and a timeline of buttons beside it. A node never moves once
placed. Ruled out: d3-force (jitter, dependency), React Flow (heavy), canvas
(accessibility).

**95. A building of floors, one floor per owner.** *(Superseded in part by [#127](decisions.md): the Office is no longer a tab.)* The playground is a building:
one floor per task or project (owner), newest on top, each with its own desks that keep
fixed slots. In the app, a floor opens the task's "Oficina" tab (office and Flow
with a toggle remembered in `localStorage` as `delilah.office.view`); in the separate
window it opens in place with a back button, because that window has no task screen.

**96. Mobile through Tailscale serve and a home-screen web app; device tokens first (2026-10-26).**
The phone reaches the daemon with `tailscale serve` (tailnet only, never Funnel) and uses the
UI as a web app added to the home screen. The daemon serves the built UI itself, same-origin,
because the macOS Tailscale app refuses to serve folders (found in the experiment). *Rule:* a
loopback `Host` is local (no token, as today); the tailnet `Host` is remote and always needs a
device token, with or without `Origin`; the daemon accepts the tailnet `Host` only while token
enforcement is on (one switch, enforced in code), because the experiment showed that accepting
it without tokens gave the whole API to any tailnet caller (curl with no `Origin` got 200).
Destructive and config actions are refused to device tokens, server-side. On the work Mac only
if IT allows Tailscale. *Why:* free, no developer account, valid HTTPS (needed for push and
for installing on iOS), never public. *Ruled out:* same-Wi-Fi LAN (no valid HTTPS, home only,
widens exposure); Cloudflare Tunnel (public, and a third party sees the traffic); a sideloaded
native wrapper (free Apple ID: 7-day expiry, 3 apps, no push); Funnel (public); Tailscale
identity headers alone (forgeable by any local process).
See the [research](../specs/008-mobile-access-analysis/research.md).

**97. A terminal holds its turn end by the `Stop`'s `background_tasks` (2026-10-26).** In
terminal mode the `Stop` hook of a turn that ends with background sub-agents running (an
entry with `type: "subagent"`, `status: "running"`) is held like chat mode's (#88). The task
stays `running` instead of `waiting-for-user` while `/orchestrate` sub-agents implement, so neither the daemon nor the app sends a "waiting" or "turn done" notification for it.
With the `Stop` held, the next prompt (a sub-agent's `<agent-message>`, a
`<task-notification>`, the user's) is a new turn and drops it. A late `idle_prompt` is
ignored. After `SubagentStop` for every listed sub-agent, the 30 s fallback applies it, as
does process exit. The saving-mode and autopilot work of the turn end still runs when the
`Stop` arrives (spec 008: waiting on sub-agents is no stall and never blocks a handoff).
*Why:* the hook logs showed hundreds of terminal turn ends with sub-agents still running, and
each one put the task in "waiting" with nothing to answer. *Ruled out:* holding on background
shells, since a dev server can run for hours while Claude really waits on you; reading the
sub-agent transcripts to follow them, which is more I/O for what the `Stop` already says.
`background_tasks` is observed, not documented by Claude Code.

**98. Background notifications as readable items (2026-10-26).**
Each `<task-notification>` in a user line (even inside other text, several per message) becomes a `background-done` marker with an optional `background` object (label, status, duration, tool count, tokens, report); hand-backs (`isMeta` lines with `origin.handback`) become items too, and the UI folds each into the matching notification by `task_id`, derived on every render from the raw entries because the conversation is paginated (server-side pairing would need all pages). Agent-message and notification prompts never become a session's last message. *Why a marker and not a new kind:* UIs from before this change render unknown kinds as cards; the cost is a marker variant with a payload its siblings don't use. Reports are cut at 16 KB and there is no detail endpoint (the next step if it is not enough). *Ruled out:* an XML library (the format is small and fixed); reading `queue-operation` lines (not the transcript's contract); server-side pairing.

**99. CI autofix forwards CI failures on its own, opt-in and bounded (2026-10-26).** Amends
29 for CI only. A task with `ci_autofix` on (per task; the project default `off` /
`autopilot` / `always`, `autopilot` if unset, decides what a new task gets) sends the agent
the failed checks of its PR when the head's checks have all finished with a failure and the
agent is idle, then waits for the next head. At most 3 attempts per PR (`autofix::LIMIT`);
a head is sent once (its sha is kept); a push that does not come (the turn ends with the
same head) or a missing session stops it into an Inbox item with "Retry autofix". Reviews
and comments still reach the agent only when the user asks. *Why:* a red CI is the most
mechanical feedback there is, and waiting for the user to press "Ask the agent to fix it"
stalls autopilot at its last step. The risk 29 named (a stranger's text steering the agent)
is smaller here: the prompt carries check names and links only, framed as CI data, with
instructions first and the size capped from the end; the agent's own permission prompts are
the real defence. The limit bounds the spend. *State before send:* the per-PR state (attempt,
sha, session, time) is written by compare-and-set before the text is typed, and given back
if the send fails, so a crash or a race can lose an attempt's count but never send a head
twice; a manual forward takes the same per-task slot. *Ruled out:* forwarding reviews too
(they come from people and bots, and are judgment calls); an unbounded loop; a time-based
retry (the head is the trigger, not the clock); a lock in memory only (a restart would forget
what was sent).

**100. The agent model is chosen per phase and per task, once per session (2026-10-26).**
Task agents used to run with no `--model`, so on the account's default (Opus). Now the
`agent-models` preference maps each phase to a Claude Code alias (opus, sonnet, opusplan,
haiku) or `default` (no flag), defaulting to Opus for specify/plan and Sonnet for
implement/review; a task's own `model` wins over its phase. The model is resolved when a
task session starts and stored on the session, and a resume reuses it. *Why:* most of the
spend is implementation and review turns that do not need Opus, while specs and plans do;
switching models inside a running session would throw away its prompt cache and cost more
than it saves, so a change waits for the next session (saving mode already gives one per
phase). The optional suggestion (off by default) is a heuristic plus a Haiku one-shot, and
the user applies it; it never sets the model by itself. *Ruled out:* third-party model
routers (jev-router, Claude Code Router), which put another process between Delilah and
Claude and see the traffic; switching the model mid-session with `/model`; picking a model
for project sessions and idea conversations (they stay on the default).

**101. The commands Delilah sends are a per-project setting (2026-10-26).** A project's
`ProjectSettings.workflow` is either `single` (one start: the built-in prompt, a message
with placeholders, or nothing) or `phased` (a plan, an implement and a review command).
Templates use `{ticket}`, `{title}` and `{task}` (`{spec_dir}` only in the implement
command); `{{` and `}}` are literal braces; anything else, a blank command or a lone brace is
a 422 with a stable code (`workflow.blank`, `workflow.unknown_placeholder`,
`workflow.placeholder_not_allowed`, `workflow.unbalanced_brace`). `{task}` is the title for a
free task (`LIBRE-n`) and the key otherwise. A new project has no workflow and starts with the
built-in prompt, so a newcomer without the author's skills gets a working first task. Saving
mode, autopilot and the phase hand-offs exist only for phased workflows, and the hand-offs
send the project's commands. Presets fill the fields in one click: the built-in prompt,
nothing, "Spec Kit (`/feature`)" (`/feature {task}`, `/orchestrate {spec_dir}` and today's
review message) and "Spec Kit (oficial)". *Migration 0024:* every project that had no
workflow gets the `/feature` preset (the review text in Spanish unless the language
preference is `en`), so nothing changes for projects that already ran `/feature`; tasks
stored as `feature` become `project`. A task can override the start (`project` | `prompt` with
its own `start_message` | `none`) and a backlog task keeps it. The old string
`projects.workflow` / `Project.workflow` is deprecated: kept in the data, ignored for new
tasks (`delilah project add --workflow` warns and sends nothing). *Why:* the app has to work
for people without `/feature`, and the author's flow becomes data instead of code.
*Ruled out:* a `delilah.toml` in the repo (50); a template engine (four names do not need one);
a flat struct with optional fields (blank checks everywhere); deciding at read time which
projects are "old" (fragile). *Behaviour change:* a request prompt (`delilah run --prompt`,
`prompt` on `POST /runs`) is now a template too, so a literal `{` or `}` must be doubled and an
unknown placeholder is refused. See the [spec](../specs/011-configurable-task-start/spec.md).

**102. Parent tasks and subtasks: the integration branch pattern (2026-10-27).** A task has a
`kind`: `normal` (all the old ones), `parent_task` or `subtask`, and a subtask holds the key of
its `parent_task` (migration 0025: `kind`, `parent_task`, an index; no foreign key). Two levels
only; the kind never goes back (`normal → parent_task`, `normal → subtask` by attaching a task
that never started). The parent task owns the *integration branch*: a worktree and a branch
pushed to `origin`, with no agent session and no phases (workflow `none`, no autopilot, no
saving mode). Each subtask branches from `origin/<parent task branch>` and its PR targets that
branch; when every subtask PR is merged, the parent task's own PR (opened as a **draft**) goes
to the default branch, and "Mark ready" (`gh pr ready`) is offered once progress is ready
(notice `parent-task-ready`, once per parent task). *Progress is derived on read*, never stored:
archived subtasks that were not merged count as dropped and leave the denominator, `ready` =
at least one counted and all merged. *Merge methods:* a subtask PR into the integration branch
defaults to squash; the parent task PR uses the project setting `parent_task_merge`
(`merge` | `squash` | `rebase`, default merge), falling back to the first allowed method.
*Archive and delete:* a parent task with live subtasks cannot be archived or deleted, not even
with force (409 `live-subtasks`, naming them); when its PR merges meanwhile it stays Done with
its workspace and a `parent-task-live` notice; deleting one clears the link on its archived
subtasks. *Convert and attach:* `make-parent-task` (any normal task, a running one keeps its
workspace) and `attach --parent` (a task that never started, in the parent's project). *Naming
(FR-030):* "parent task" is this feature; "parent repository" (`ProjectKind::Parent`, a repo with
submodules) is unrelated and keeps its name; the pattern is called "integration branch" in the
user docs. *Ruled out:* stacked PRs (a subtask based on another subtask: not supported, the
two-level tree has one base); storing progress (it would go stale on every archive or merge);
more than two levels. See the [spec](../specs/012-parent-subtasks/spec.md).

**103. Jira sub-tasks import as Delilah subtasks: one way, on demand (2026-10-28).** The
sub-tasks of a Jira ticket can become the subtasks of a parent task (decision 102). *Direction:*
Jira → Delilah only. The state is pulled when a screen opens (the parent task screen, the
dialog, `delilah jira import`), never in the background, and Delilah never writes to Jira.
*Default selection:* a sub-task starts ticked when it is not done and is assigned to the user
or to nobody (`parent = KEY AND assignee = currentUser()` gives "mine"); done ones and other
people's start unticked; skipped ones are never ticked. *Reuse:* an existing task is never
duplicated: the ticket's task is converted to a parent task (`make-parent-task` rules) and a
sub-task's backlog task in the same project is attached; the write runs in one transaction that
re-checks what changed since the preview (a convert that stopped being allowed is a 409 with
nothing written; an attach or create that stopped being possible goes to `left_out`).
*Skips:* the table `jira_subtask_skips` (migration 0026, key (parent task, Jira key), no foreign
key); deleting the parent task drops them, archiving keeps them. *No stored link:* the task key
is the Jira key, so the key is the link; there is no link column. *Ruled out:* background
polling (it would make Jira a moving source of truth and spend rate limit); writing to Jira
(status or sub-task creation); syncing titles after the import (the task's title is the user's);
a stored Jira link column (it would go stale and the key already says it). See the
[spec](../specs/013-jira-subtasks-import/spec.md).

**104. A project's sessions open in the terminal; their switch only changes the view (2026-11-01).** Project Claude sessions always run on a PTY (decisions 16 and 36), and the chat over the PTY is only a reading of the transcript, so the Chat | Terminal switch in a project's header changes what is shown and nothing else: no restart, no confirmation, no busy lock. "Ask Claude" sessions open in the Terminal view; idea conversations keep opening in Chat (the idea flow is a chat with question and proposal cards). The choice is not stored: it lives in the screen's memory per session while it is open (unlike the task's `view` setting, which is saved). No daemon change: `POST /sessions/{id}/runtime` still refuses project sessions. *Ruled out:* a sibling component for the view-only switch (it would duplicate markup and styles; `SessionViewSwitch` got a view-only mode instead); storing the choice (no need yet, and it would need a setting or migration); a daemon-side runtime switch for projects (they have no chat runtime to switch to). See the [spec](../specs/014-project-session-terminal/spec.md).

**105. Portfolio positioning (2026-11-01).** Delilah is presented as a personal project and a
portfolio piece, not as an open source product. *What changed:* `README.md` sells the project
instead of documenting it (at most about 200 lines: the problem, what it does, architecture,
key decisions, how it was built with reproducible figures, status, install); the install detail
moved to `docs/usage.md#install`; `CONTRIBUTING.md` says up front that issues and PRs are
welcome with no support commitment. *Why:* the repo is read by people judging the author, and a
newcomer quickstart answers a question they are not asking. It replaces what decision 82 says
about the README's purpose; the rest of 82 stands. *Ruled out:* keeping the README as a newcomer
page, and changing the dependabot setup without the owner's approval (a proposal was written
instead). See the [spec](../specs/014-portfolio-readme/spec.md).

**106. A task's PR links are per PR, not per repo (2026-11-04).** A task can have several PRs,
also in one repo, in the parent repo itself and in repos outside its workspace. *What changed:*
`pull_requests` is unique per (task, URL) and `pr_notices` carry the `pr_url`; the agent's
`gh pr create` output (PostToolUse hook, strict whole-URL match) is a link source; a closed PR
of the same head branch is marked `replaced_by` when a new one is linked and stops counting;
the task is archived only when every counted PR is merged and the agent is not mid-turn, after
one forced detection; Link by URL accepts any repo `gh` can read. *Why:* one PR per repo lost
work the agent had done and let a task be archived with PRs still open. *Migration 0027 is
one-way:* it rebuilds both tables and cannot be undone by an older binary, so a database backup
is advised before upgrading (the daemon also copies the database to `backups/` after a version
change). *Ruled out:* keeping one row per repo with a list of URLs. See the
[spec](../specs/015-multiple-prs/spec.md).

**107. Every notification has an X, closed on the client (2026-11-26).** All notifications in
the web UI (toasts, global bars, task-screen bars, notices) show the same close button.
*What changed:* a shared `Notice` and `CloseButton`, and a `useDismissals` hook that keeps a
signature of what the notice reports, in memory; a closed notice returns when its signature
changes. The X maps to the existing close-like action where there is one (toast close, update
dismissal, base-stale `api.dismissNotice`); otherwise it only hides. The disconnected banner is
included, its content still inert (the app stays greyed and the status bar keeps showing the
loss). *Excluded:* Inbox ask and permission cards (they are work to answer) and native
notifications. *Known limits:* global bars are not reachable while offline; an A to B to A
change within one React batch is not observed; the `keeps` bar in `TaskView` is not in the
inventory and keeps its own button. *Ruled out:* storing dismissals in the daemon or
localStorage (no need, and a stale hide would hide a real problem). See the
[spec](../specs/016-notification-close-button/spec.md).
*Amended by 108 (2026-12-01):* the global bars (usage, paused autopilot, update) are gone, so
they no longer need an X.

**108. No notice bars over the views; the status bar holds what lasts (2026-12-01).** The
`gn-bar` bars (quota, paused autopilot) and the update banner are gone. What lasts lives in the
status bar: the usage turns red at 100 % with "vuelve a las HH:MM", paused autopilots are a
count that opens the Inbox, and the update flow is a pill whose panel opens upwards (it opens by
itself only when it needs an answer: a failure, or sessions a restart would stop). Toasts sit
bottom-right above the status bar; errors without an action expire after 12 s and the waiting
toast after 8 s, and a refresh with the same text keeps its timer, so it returns only when a new
task starts waiting (the Inbox and the status-bar count keep the full picture). *Why:* the bars
pushed the views down and stayed until dismissed, and persistent toasts piled up in the corner.
*Ruled out:* a notification centre (overlaps the Inbox); keeping the bars with the X of 107
(they still took permanent space until clicked). The X stays on toasts and on the bars that
remain (task screen, disconnected banner); the update panel keeps its own buttons.

**109. A menu bar icon drawn by the UI (2026-12-01).** While the app is open, a template
icon in the macOS menu bar shows the state at a glance (idle, working, waiting on you) with the
Dock badge's count beside it, and its menu lists what waits on you, what is working and what is
paused by the usage limit (8 lines per section, then "and N more…"); a line brings the window
forward on that item or task. The UI builds it from the same inbox and task list as the Dock
badge (`trayModel.ts`) and draws it through Tauri's JS tray and menu API (`platform.ts`), so the
shell only gains the `tray-icon` and `image-png` features and the `core:tray`/`core:menu`
permissions; no Rust code, no new daemon endpoint. *Why:* glancing at agents meant switching to
the window, and the badge says only "how many". The menu is read-only (no answering or
approving from it) so nothing bypasses the Inbox (the menu still is; decision 110 adds a popover
that answers). *Ruled out:* a separate menu bar app or
widget (a second process talking to the daemon, another thing to ship and sign); drawing it in
Rust (would duplicate the UI's view of the inbox). *Known limit:* the icon goes away with the
app on ⌘Q; a mode that keeps Delilah alive only in the menu bar is a possible phase 2.

**110. A popover under the menu bar icon that answers (2026-12-01).** A left click on the
menu bar icon opens a popover under it (the right click keeps the menu of decision 109): the
permissions of live sessions and the questions with options, as the Inbox's own cards (at most
3), then lines for the rest of what waits on you, the working tasks with their phase bars, the
paused ones with the time they come back, and the usage bars. A line, or "Open Delilah", hides
it and brings the main window forward on that item or task. It is a third webview window
(`tray`, `index.html#tray`, `tray/TrayWindow.tsx`) with its own daemon connection like the
playground's: frameless, always on top, hidden when it loses focus or on Esc. The UI places it
from the click's icon rectangle (`trayPanelPosition` in `platform.ts`), so the shell gains only
the `allow-hide` and `allow-set-position` window permissions; still no Rust code. *Why:* the
read-only menu was "not as visual as expected", and the common pattern among agent menu bar
tools is a panel where the blocking ask can be answered without switching windows. Answering
goes through the same `AskCard` and API calls as the Inbox, so nothing bypasses its rules. A
plain question (no options) is not answered there: it needs the terminal or the Inbox reply.

It also **pops up by itself**: when a permission or a question with options arrives while
Delilah is not focused, `alerts.ts` shows it (besides the notification) without focus, so it
does not take the keyboard from the app you are in, with `acceptFirstMouse` so the first click
on it already answers. Left alone it goes back after 45 s (not while hovered or focused), and
once its last card is answered elsewhere it goes after 1.2 s. A checkbox in its footer turns
the pop-up off (`localStorage`, shared by both windows). Its place comes from the last click or
hover on the icon (the tray API has no getter), or top right before either. The window uses
the native popover material: transparent, `Effect.Popover`, radius 14, which needs
`macOSPrivateApi` (`tauri.conf.json` plus the `macos-private-api` Cargo feature). *Why:* the
first version only helped if you thought to click the icon ("poco útil"); a notification
alone still needs the switch to Delilah. Delilah ships as a signed DMG with the updater, not
through the App Store, so the private API's only cost (App Store review) does not apply.
*Ruled out:* `tauri-plugin-positioner` (Rust code and a plugin for one calculation the click
event already allows); taking focus on pop-up (it would steal typing from the terminal or
editor). *Known limits:* the position uses the main window's screen scale and width, so on a
second screen with another scale it may be off; the icon's click that takes the popover's
focus is told apart from a new click by a 400 ms window; `tauri dev` runs unbundled, so macOS
may not show its notifications (the pop-up does not depend on them).

**111. CI checks on PRs only; `main` just fills the cache (2026-12-01).** Amends 85. The jobs of
`ci.yml` run on PRs; the `closed` event runs none and only cancels, through a concurrency group
per PR number, what the PR still has running. A push to `main` compiles without running tests
(one job per OS; the desktop shell too when it changes), under the same cache keys the PR jobs
use. Dependabot runs monthly, with at most two open PRs per ecosystem. *Why:* every merge ran
the whole suite again while the merged PR's own run kept going, and six macOS jobs per PR queue
behind each other. *Ruled out:* no run at all on `main` (a PR only reads caches saved on its own
branch or on `main`, so each would compile from cold). *Known limits:* two PRs that pass apart
but break a test together are only caught by the next PR's run; requiring branches to be up to
date before merging would close that gap (a repository setting, not enabled).

**112. Device auth: tokens, pairing, local/remote rule with proxy markers, permission classes (2026-12-02).** Spec `018-mobile-ui`; refines 96. The API stays unauthenticated for local callers; remote ones (the phone, over Tailscale Serve) need a device token. *Caller:* a request is local only when its `Host` is loopback **and** it carries no proxy marker (`X-Forwarded-For`/`-Host`, `Forwarded`, `Tailscale-User-*`), because Tailscale Serve proxies to loopback and every proxied request would otherwise look local. A request for the configured tailnet name with mobile on is remote; anything else is 403 as before. *Tokens:* `dlh_` plus 32 random bytes, only the SHA-256 stored, shown once, 30 days sliding, revocable (`DELETE /devices/{id}`, effective on the next call); no token or a bad one is 401, `Tailscale-User-Login` is a log hint, never a check. *Pairing:* the desktop opens one pairing at a time (6-digit code plus a URL secret in the QR fragment, 5 minutes, dies after 5 wrong tries); `POST /devices/pair` redeems either, with a limit of 5 per minute per source (login, else first `X-Forwarded-For`) and 20 overall (429), compared in constant time, and its body is never logged. *Classes:* every route has a row in `auth/class.rs` (read, answer, launch, destructive-config, exempt); a device gets 403 on destructive-config and on any route with no row (fail closed), and a test fails if a route or a row is missing. Only the pair redeem and the static `/m` app go without a token. *Why:* a leaked phone must not be able to run commands on the Mac or change settings. *Ruled out:* trusting `Tailscale-User-Login` as identity (a header any proxy hop can set); one shared token (no per-device revoke). *Known limits:* the pairing and rate limit live in memory (a restart drops an open pairing); a device inside the tailnet can brute-force the 6-digit code only within the 5-try and rate limits.

**113. The phone UI is a second Vite entry, served from disk at `/m` (2026-12-03).** Spec `018-mobile-ui`. `app/mobile.html` builds with `vite.mobile.config.ts` into `app/dist-mobile` (base `/m/`, manifest, icons and `sw.js` at its root so the worker's scope is `/m/`); the daemon reads the folder named by `DELILAH_MOBILE_DIR` on each request (404 with mobile off, 503 with no folder, a path with no extension falls back to the page for the router) and `scripts/preview.sh` and the Tauri sidecar pass it. The initial load is capped at 250 KB gzip by a build check; the terminal and diff views are lazy chunks. *Why:* the desktop UI is built for a wide window and Tauri, and a phone needs a small, installable page of its own; reading from disk keeps the daemon binary free of the UI and lets a rebuild show without a restart. *Ruled out:* embedding the bundle in the daemon binary (rebuilds the daemon for every UI change); one bundle with a route for the phone (ships the whole desktop to a phone). *Known limits:* the build renames the emitted `mobile.html` to `index.html` (plugin in `vite.mobile.config.ts`, checked by `check-mobile-size.mjs`); the desktop build copies `app/public/m/` too.

**114. Web push endpoints are an allowlist of push-service hosts (2026-12-03).** The daemon itself POSTs to the endpoint a phone registers, so a subscription is accepted only when its host is one of the real push services (`PUSH_HOSTS` in `push/subscriptions.rs`: Apple, FCM, Mozilla, Windows), over https. *Why:* a filter on the hostname text (no IP literals, no `localhost`, no `.local`) can be walked around with a DNS name that points inside, and then any paired phone could make the Mac call an internal address. *Ruled out:* the hostname-text filter of the first version. *Known limits:* a new browser's push service has to be added to the list; subscriptions saved before the allowlist are not re-checked on send; the VAPID subject is `mailto:delilah@example.com`, which Apple may reject.

**115. Face ID is a lock on the app's screen, not on the token (2026-12-03).** The phone registers a WebAuthn passkey (relying party = the tailnet name, `webauthn-rs`, one credential per device) and, when the lock is on, asks for it on opening the app and on coming back to it. The gate only hides the app; the device token stays in `localStorage` and is never behind the passkey. The copy says so. *Why:* a PWA's JavaScript cannot keep a token behind Face ID (there is no secure storage for it); pretending otherwise would be false security. *Ruled out:* encrypting the token with the passkey (not tried: it would need a secret derived from the authenticator, which a web page cannot rely on across phones); treating the lock as a login. *Known limits:* anyone who can read the phone's browser storage has the token, so revoke a lost phone from the desktop; a new passkey replaces the old one with no assertion; any 409 while unlocking drops the lock; the success path of the ceremony needs a real iPhone to check.

**116. Theme override by `data-theme`, a `localStorage` mirror and `--ctl` (2026-12-03, spec 019).** Settings has a theme selector (Auto, Light, Dark). Forcing a theme sets `data-theme` on `<html>`; Auto removes it and `prefers-color-scheme` decides, so the light tokens are written twice (media query guarded by `:not([data-theme="dark"])`, and `[data-theme="light"]`). The daemon preference `theme` is the source of truth and wins over the `localStorage` mirror `delilah.theme`, which exists only so the attribute is set before the first paint. The menu bar pop-up is a webview of the same origin (`index.html#tray`), so it reads the same mirror and needs no Tauri event (inferred from the code, not run natively). Control borders use a new token `--ctl` (3:1 on every surface, WCAG 1.4.11) instead of the decorative `--bd2`; light `--tx3`, `--wait` and `--neutral` were darkened to pass, and light `--wait-on` is `#140c00` because white gives 4.20:1. Unified wording applies to labels only ("In my folder", merge and workspace words); descriptive prose that says "tu checkout" / "your checkout" is left as is. *Ruled out:* a Tauri event for the theme (not needed, same origin); recolouring `--bd2` (it would make every card border heavy).

**117. A generic Resizer, with the tree as an adapter (2026-12-03).** `Resizer`
(`app/src/components/ui`) takes the direction the panel grows (`grows: "left" | "right"`), its
limits and its strings, and works by drag, arrow keys (16 px, 48 with Shift), Home/End and
double-click reset, without re-rendering per pointer move (one commit on release). `TreeResizer`
is the adapter for the project tree: it keeps today's strings and the stored key
`delilah.tree-width` (value `String(Math.round(width))`, valid only within the limits), so
widths already saved still load. *Why:* the sidebar (spec A) grows the other way and needs the
same behaviour. *Ruled out:* separate components per side; deriving the direction from the text
direction (the app has no RTL). *Known limit:* the sidebar still has its own handle until spec A.

**118. The update notice is a disclosure, not a dialog (2026-12-03).** It holds actions but does
not block, and the app behind it stays usable, so it is a `role="group"` with Escape returning
focus to its pill. A test greps `app/src` and allows `role="dialog"` only in `ui/Dialog.tsx`,
so every dialog gets the focus trap and focus return. *Ruled out:* a modal for a status chip.
*Known limit:* the grep misses overlays with no role.

**119. A command registry, and ⌘K apart from ⌘P (2026-12-03).** `registerCommand({ id, label,
hint?, run, keywords? })` returns an unregister function (a duplicate id replaces the previous
one); `useCommands` reads them, and a React feature registers in an effect so its commands live
only while it does. ⌘K is a new palette over commands and tasks; ⌘P stays QuickOpen (files).
The label scorer folds accents. Other open modals block ⌘K. *Known limits:* the built-in
commands register only while the palette is open; ids are free strings (namespace them); a user
who bound Mod+K to another action gets a silent clash (first match wins).

**120. ⌘K passes through the terminal pane (2026-12-03).** `TerminalPane` hands the combo back
to the app, as it does for ⌘P. *Why:* a palette that does not open where the agent runs would
fail where it is most wanted. *Cost:* terminals that clear the screen with ⌘K lose that key;
rebind it in Settings → Shortcuts.

**121. A `SidebarShell` wrapper owns the sidebar width and its resize strip (2026-12-04, spec 022).**
`SidebarShell` renders `.side-shell` around `Sidebar`; it holds the width (`--side-w`, key
`delilah.sidebar-width`) and the `Resizer` (`grows="right"`, scope `.side-shell`, room taken from
the parent's width minus the main-column minimum, wide mode only). *Why:* `nav.sidebar` scrolls
(`overflow-y: auto`), which would clip a strip on its own edge; the wrapper does not scroll, so
the strip can protrude. It follows `TreeResizer`, and `App.tsx` only renders the wrapper.
*Ruled out:* the strip inside the nav with `position: sticky` (fragile, scrolls with the
content); a strip as a sibling in `.body` (the width would live in two places).

**122. The fold button sits at the top in both modes, at the same x (2026-12-04, spec 022).** It
is left-aligned in a top row of fixed height with its centre at x = 28 px, in wide mode and in
the rail, and the two bottom fold controls are gone. *Why:* the button does not move when the
sidebar narrows to the rail. *Ruled out:* right-aligned in wide mode (the common pattern): the
button would jump on every toggle.

**123. Default sidebar width 248, range 180–380 (2026-12-04, spec 022).** `Sidebar.css` had two
competing rules (`nav.sidebar` 248 and `.sidebar` 232); the more specific 248 won, so it is
today's effective width and the new default. The two rules are merged into one. A stored width
that is invalid or out of range falls back to 248. The spec 020 Resizer test used 232 only as an
example.

**124. `mainMin = 640` is a default for the main column, enforced twice (2026-12-04, spec 022).**
The task screen needs chat plus the file tree (320 min) and their chrome, so the sidebar leaves
at least 640 px to the main column. It is enforced by CSS `max-width: calc(100% - 640px)` on
`.side-shell`, which also covers startup, window resize and ⌘\ forcing wide mode in a narrow
window, and by the Resizer's room while dragging. When there is less room, the 180 minimum
wins. *Known limit:* 640 is a judgement, not a measurement; change it in `SIDEBAR_WIDTH`.

**125. Rail badges reuse `Count`, with a mark on avatars (2026-12-04, spec 022).** Inbox shows a
`hot` badge, Tareas a neutral one (all tasks, as in the wide sidebar), both top-right of the
icon, capped at `99+`, absent at 0, without widening the button. A project avatar with items
waiting gets the `.sb-hot` mark at its top-right, outside the letter box; its per-project count
stays. Accessible names carry the counts ("Inbox, N pendientes", "name, N tareas, espera
respuesta"). *Why:* the rail lost the Inbox count and the avatars were ambiguous (audit P1-2).
No new tokens. *Ruled out:* new badge styles (the `.cnt` language is enough).

**126. One counting rule: items need you, tasks wait (2026-12-04).** What "needs you" is lives in
one place (`needsYou.ts`, over `NEEDS_YOU` in `api.ts`, which mirrors `needs_you_kinds.json`):
the Inbox pill, the sidebar badge, the Dock and menu-bar badge, the popover and the status bar
count **items** ("N por resolver"); the board's "N esperan" chip and banner and the status bar's
"trabajando" count **tasks** (`waitingTasks`). Two blocking causes on one task are 2 items and 1
task. `NEEDS_YOU` is `BLOCKING` plus the kinds that wait for a decision (failed, branch,
base-stale, suggest-review, handoff); an item past its `expires_at` is not counted. *Ruled out:*
the daemon computing the count (an endpoint for what the client already has).

**127. Expiry is derived by the daemon, not stored (2026-12-04).** `expires_at` (additive, null
for anything that waits for a decision) is the item's `since` plus its kind's life
(`inbox_policy::life`: paused 24 h; PR opened and turn done 2 d; parent-task notices 7 d), set in
`collect()`: no migration (FR-024), and it survives restarts. Expired notices leave the list; with
`?include_expired=1` the daemon also returns those that lapsed in the last 7 days (the "Caducados"
history). The app decides with the daemon's absolute time. *Ruled out:* client timers (windows
and the badge would disagree) and an `expires_at` column (derivable data).

**128. Armed send with a 5 s cancel window (2026-12-04).** An answer that reaches the agent cannot
be recalled, so Undo after sending is a lie. In the Inbox, `A`/`D` (or the buttons) only arm a
choice; ⌘↵ or the confirm control starts "Enviando en 5 s · Cancelar", and only when the window
completes does the request go (`useDelayedAction`). A pending window is cancelled on unmount (the
app closes, the item vanishes, the task is archived) and then **never sent**. Documented
exceptions: the free-text reply textarea of an item sends directly (it is typing, not a hotkey),
and review comments are not armed here (the PR/review send path belongs to spec E).
*Known limits:* ⌘↵ is a document-level listener; a second ⌘↵ after the window fired can send
again (the daemon answers 404, so only an error toast shows).

**129. No merge-conflict detector (2026-12-04).** The `branch` item covers a failed branch
creation only; "behind its base" is `base-stale` and a blocked PR is `pr-blocked`. Detecting a
conflict needs git or PR probing outside this spec and overlaps spec E; it is a follow-up.

**130. Which items "Clear notices" may clear (2026-12-04).** `clearable` is "not `NEEDS_YOU`" (`vocab.ts`), and the daemon enforces the same: `POST /inbox/clear` skips, and a single dismiss answers 409 for, every needs-you kind (the blocking ones plus `base-stale`, `failed`, `branch`, `suggest-review`, `handoff`), because they wait on the user. Only notices (e.g. `pr-opened`, `turn-done`) can be cleared; dismissals last only while the cause is listed. *Resolved* (it was a known limit: the daemon used `BLOCKING`).

**131. Merge when green is a Delilah watcher armed only by a person (2026-12-04, spec 025).**
Amends 78 and 31. "Merge when green" (`PUT/DELETE /tasks/{key}/prs/{id}/merge-when-green`)
is a watcher inside the daemon (`pr_api/armed.rs`), not `gh pr merge --auto`: GitHub's
auto-merge needs repo settings and branch protection many repos lack, and Delilah must
re-check the account, the method and live subtasks. So it merges only while Delilah runs.
Only a person arms it (the UI; the agent has no route or prompt for it). The arm is pinned
to the head sha and the `gh` login at arm time: a new commit drops it (`head-changed`), a
different login drops it (`account-changed`), and the merge passes `--match-head-commit`
(the manual merge is pinned to the snapshot head too). The merge and the cancel race through
compare-and-set on the column, so a cancelled arm never merges. The manual route and the
watcher share one `merge_now`. Line comments on the diff are agent-only: they go to the
task's session through `forward::send` and are never posted to GitHub as a review.
*Ruled out:* `gh pr merge --auto`; the agent arming a merge; posting comments to GitHub.
*Known limits:* the `merge-failed` message is only logged; arms made before the pinning
(no head or login) skip those two checks; nothing merges while Delilah is closed.

**132. The task screen: Office out of the tabs, Dividir, Undo, `ended` tabs (2026-12-04).**
Spec 023 (Spec B of the rebump); supersedes the "Oficina tab" of #95 (floors stay).
- *Office:* not in the tab row; reached from ⋯ › "Oficina de la tarea" and from a floor of the
  global Office. The art and the Office | Flow selector are unchanged.
- *Dividir:* chat of one session plus terminal of another, offered only with a chat and a terminal
  and at least 900 px, and UI-only (no daemon state; the proportion is kept in `localStorage` as `delilah.split-ratio`, with the generic Resizer). *Why 900:* each pane keeps at least 360 px; the old proposal left the chat at 402 px.
- *Undo of "Marcar como hecha":* a reopen that returns the task to its previous phase, not
  offered if the PR already merged (a merge cannot be undone from here).
- *`ended` tabs:* only live sessions are tabs; an ended one is reopened read-only from the phase
  popover and does not get a tab by itself.
- *Chat detail:* the "Detalle" switch is stored as `delilah.chat-detail`, apart from the other view settings.
*Known limits:* Detalle hides only tool rows; the Autopilot chip has no step times; "Ver logs" is
not wired in the terminal pane; parent and subtask tasks keep the legacy header until spec I.

**133. Parent tasks have no agent surface; a never-started subtask can be detached (2026-12-08).**
Spec 026 (Spec I of the rebump); amends #102, where a task's place in the hierarchy only went one way.
- *Parent screen:* no agent, phase, Autopilot, saving mode, new Claude session or "reopen phase";
  the first tab is Subtasks. Ended sessions of a converted task stay readable. The legacy task
  header is gone: subtasks use the normal one plus "↳ PARENT".
- *Detach:* only for a subtask that never started, mirroring attach. *Why:* a started branch was
  cut from the integration branch and its PR targets it; moving it would mean rewriting history.
- *Jira:* detaching records the sub-ticket as skipped (and attaching clears it), so the next
  import does not silently undo the detach. *Ruled out:* a new column or table for it.
- *Ruled out for now:* "N commits behind" per row of the parent's list (a git fetch per subtask).

**134. A state is a shape and a name, not only a colour (2026-12-08, spec 027).**
Spec J of the rebump. One `StatusDot` (`components/ui/`) holds the shapes: diamond for error,
square for paused, ring for done or passed, a filled circle otherwise; colours and sizes stay.
A dot that is the only carrier of a state has an accessible name; a control with its own name
(sidebar rows) includes the state in it. "Connecting" is derived from "no answer yet", so the
connection keeps two states and nothing is disabled while connecting.
*Ruled out:* icons or text next to every dot (changes the current look); a third connection state.

**135. The phone answers like the desktop, and `/m` sends hardening headers (2026-12-21, spec 018 follow-up).** A permission card on the phone is armed first (Approve, Always allow in this task when the request has a rule, Deny), then sent with "Confirm", as in the desktop `AskCard`: one stray tap on a small screen cannot approve a command. The empty inbox says what last happened ("Last activity: …"), a failed load shows the error with "Retry", and the connection dot is a ring (online) or a diamond (offline), as decision 134. `/m` answers every file with `Content-Security-Policy` (`default-src 'self'`, `script-src 'self'`, inline styles allowed, no frames, no `object`), `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`; the HTML (index and SPA fallback) is `Cache-Control: no-store`, hashed assets stay immutable, the service worker and manifest `no-cache`. The bundle has no inline script or `eval`, so the policy needs no nonce. `connect-src 'self'` covers the live websocket on Safari 15.4+ only; an older iOS would need `ws:` added.
*Ruled out:* answering with one tap (kept for questions, whose options are the answer); a nonce-based CSP (nothing inline to allow).
