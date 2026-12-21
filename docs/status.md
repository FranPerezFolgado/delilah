# Status

What Delilah does today, what is pending, and the known problems. Update this
page when a feature lands or a decision is taken. Last updated: 2026-10-26
(public-repo onboarding, spec `008-public-repo-onboarding`, on its branch; before it, UI v2).

## Built

**Mobile access and the phone UI** (spec `018-mobile-ui`, decisions [#112](decisions.md), 113, 114, 115; built, still to be checked on a real phone): paired devices with revocable tokens, pairing by code or QR secret, the local/remote caller rule and a permission class per route (`auth/`); the devices API and the desktop Devices panel; the mobile switch (`/api/v1/mobile`); `/m/` serving the second Vite bundle (`DELILAH_MOBILE_DIR`); the phone app itself (Inbox with answer cards, Stop all and the digest, Tasks and Task with conversation, changes, history, details and a read-only terminal, New, More, Notices, Face ID lock); web push (VAPID, subscriptions, sender, `/push/*`, the service worker, the installable manifest); the device passkey (`passkey.rs`); `POST /sessions/stop-all`, `GET /tasks/{key}/history`, `GET /projects/{name}/branches`, `POST /tasks/{key}/attachments`; project templates. How to use it: [usage](usage.md#the-phone-app-m). Checked in a preview with curl and a Playwright smoke (`app/e2e/mobile.spec.ts`: pair, answer a fake ask, the card leaves Waiting); the Tailscale path, a real phone, a real push and Face ID were not. **Pending: voice** (dictating to a task from the phone).

**Usage and identity per agent** (spec `028-rebump-agent-usage`, Spec H of the 2026-12 rebump; decision [#136](decisions.md)): the status bar shows one usage segment per agent that has data (folded into "Uso de N agentes", a popover, past two); the agent is visible in the sidebar row, the task header, the Inbox (row and item) and the new-task dialog ("Agente": a line with one agent, a select with several). Front-end only: the agent comes from an optional `task.agent` (absent: Claude) and the usage from `GET /usage` `agents[]`. Per-project agent choice and other adapters are not built (spec G, Antigravity). Usage: [usage.md](usage.md).

**Empty states, errors and accessibility** (spec `027-rebump-states-a11y`, Spec J of the 2026-12 rebump; decision [#134](decisions.md)): status dots say the state by shape too (diamond error, square paused, ring done) and have an accessible name; "Conectando…" until the daemon first answers, "Reintentar" in the status bar and a re-fetch on reconnect; empty states for a board without tasks and a project without anything in the sidebar; Jira not connected says so and the import dialog leads to connecting. Usage: [usage.md](usage.md).

**Review and merge (spec 025, decision [#131](decisions.md)):** line comments on the diff with a review bar that sends them to the agent (`pr_api/review.rs`); a checks block with summary, omitted count and per-check "Reintentar" (`pr_api/checks.rs`); "Merge when green", a Delilah watcher armed by a person (`pr_api/armed.rs`, column `merge_when_green`, migration 0031), pinned to the head and account at arm time; `merge_now` shared with the manual merge.

**Task screen: sessions and terminal** (spec `023-rebump-task-sessions`, Spec B of the 2026-12 rebump; decision [#132](decisions.md), supersedes the Office tab of #95): two-row header with a phase indicator and popover, only live sessions as tabs and read-only reopened ones, Chat | Terminal | Dividir (two sessions, chat plus terminal, at least 900 px), the ⋯ menu (Office of the task, mark as done with Undo), the Autopilot chip with its trail and Pause, file icons, a Preview tab and ⌘K command, the Detalle switch and the ask card in the chat. Usage: [usage.md](usage.md).


**Project sessions in the terminal** (LIBRE-32, decision [#104](decisions.md)): project Claude sessions open in the terminal and have a view-only Chat | Terminal switch (idea conversations keep Chat).

**Parent tasks and subtasks** (spec `012-parent-subtasks`, decision [#102](decisions.md)): the integration branch pattern. Task `kind` (`normal` | `parent_task` | `subtask`) and `parent_task` (migration 0025); a parent task has a worktree and a pushed branch but no agent; subtasks start from `origin/<parent branch>` and their PRs target it; progress is derived on read; the parent task PR is a draft with "Mark ready" and the project setting `parent_task_merge`; update branch against the parent task's branch; archive/delete refused while subtasks are live; `make-parent-task` and `attach --parent` (API, CLI, UI); nested sidebar, subtask list, CLI `new --parent-task/--parent`, `ls` nesting. Jira sub-tasks import as Delilah subtasks (spec `013-jira-subtasks-import`, decision [#103](decisions.md)). Not yet: stacked PRs, more than two levels.

**Agent model per phase and per task** (decision [#100](decisions.md)): Settings › "Agent model" maps specify/plan/implement/review to opus, sonnet, opusplan, haiku or Claude's default (defaults: Opus to specify and plan, Sonnet to implement and review); a task may set its own model (new-task dialog, `model` on `POST /tasks`, `/runs` and `PATCH /tasks/{key}`). The model is chosen when each task session starts and stored on the session, so a resume never switches it. Optional, off by default: "Suggest a model when creating a task" (`POST /api/v1/model-suggestion`, a heuristic refined by a Haiku one-shot; the user applies it). Project sessions and idea conversations stay on Claude's default. Not yet: a model flag in the CLI.

**Workspace removal that finishes** (decision [#86](decisions.md)): before a worktree goes, the task's agents' process groups and its preview's group are ended and awaited; a `git worktree remove` that fails with the folder still there falls back to deleting it and `git worktree prune`, and a half-removed worktree can be archived again.

**Configurable workflow commands** (spec `011-configurable-task-start`, decision [#101](decisions.md); amends #15 and #46): the commands Delilah sends on its own are a per-project setting (`ProjectSettings.workflow`: `single` with the built-in prompt, a message or nothing, or `phased` with plan, implement and review). Presets (built-in prompt, nothing, Spec Kit `/feature`, Spec Kit oficial), a skill list for the project (`GET /api/v1/projects/{name}/skills`), placeholders `{ticket}` `{title}` `{task}` `{spec_dir}` with `{{ }}` literals, 422 field errors with stable codes, and a per-task start override (`project` | `prompt` + `start_message` | `none`) in the new-task form, the backlog, the API and the CLI (`--no-prompt`). Saving mode, autopilot and the hand-offs exist only for phased workflows and send the project's commands. Migration 0024 gave existing projects the `/feature` preset, so they behave as before; new projects start with a built-in prompt. Request prompts (`--prompt`, `POST /runs`) are now templates (a literal brace is doubled).

**Portfolio README** (spec `014-portfolio-readme`, decision [#105](decisions.md); amends #82): `README.md` is now a portfolio page (problem, what it does, architecture, key decisions, how it was built, status, install) with the install detail in [usage.md](usage.md#install); `CONTRIBUTING.md` states the personal-project stance (issues and PRs welcome, no support commitment). Dependabot is unchanged pending the owner's decision.

**Public-repo onboarding** (spec `008-public-repo-onboarding`; decisions [#79](decisions.md) to [#83](decisions.md)):
- **Docs:** README first written for newcomers (since rewritten as a portfolio page, decision [#105](decisions.md)); the full reference in [usage.md](usage.md); an index in [docs/README.md](README.md); docs translated to English; history moved to `docs/archive/` and `specs/` with their own READMEs. The English board screenshots come from `app/e2e/screens.spec.ts` (`DELILAH_SCREENS_LANG`, `DELILAH_SCREENS_ONLY`, `DELILAH_SCREENS_OUT`).
- **Install:** `scripts/install.sh` and `scripts/test-install.sh` (both run in CI, with shellcheck). `release.yml` publishes `SHA256SUMS` and a build-provenance attestation; the `release.sh` dry run prints the `SHA256SUMS`.
- **Community files:** `LICENSE` (MIT), `CODE_OF_CONDUCT`, `CONTRIBUTING`, `SECURITY`, issue forms, a PR template, dependabot. Repo description and topics set; private vulnerability reporting enabled.
- **Changelog:** `CHANGELOG.md` via git-cliff (`cliff.toml`); `scripts/bump-version.sh` regenerates it and the release check requires the version's section.
- **CLAUDE.md** has no personal notes (those go in the ignored `CLAUDE.local.md`).
- **English fallback** in the UI and the native menu ([#81](decisions.md)).
- Secret scan of the history: 0 findings.

**UI v2** (spec `007-ui-v2`, the redesign of [ui-redesign.md](archive/ui-redesign.md); decisions [#68](decisions.md) to [#78](decisions.md), and [#84](decisions.md) for the toasts):
- **Tokens and themes:** `styles.css` holds only the tokens (dark and light, following the OS) and the base; every component has its own CSS. The terminal and the editor read the same tokens (`theme.ts`) and change theme live. Guards in `tokens.test.ts` (contrast), `styles.test.ts` (type/radius scale, allowed colours) and `inline-style.test.ts` (inline-style ratchet).
- **Kit** (`components/ui/`, one barrel): Button, IconButton, Toggle, Segmented, Menu, Dialog, ConfirmDialog, Toast (store with keyed/merged toasts, "×N", collapsed stack with "+N" and "Close all", timers paused while expanded: hover, focus or "+N"), Skeleton, Row, OptionCard, StatusBadge, InboxKind, PrChip, PhaseBars, Icon.
- **Shell:** the sidebar (spec `022-rebump-sidebar-shell`: fold button at the top, width resizable 180–380 px with drag, double click and keys and remembered, titles on one line with ellipsis and tooltip, rail count badges and waiting marks; collapses to a rail with ⌘\ or below 1300 px, a task filter, the 6 most urgent tasks per project with "Show N more"), the statusbar (connection, "N working · N waiting for you · N paused · N with errors", usage, "Logs"), and the disconnected state (a banner over the content with the age of the data and "Retry now"; `connection.ts`). Logs, first run ("Getting started") and the notices: no bars over the views; the waiting toast (8 s) bottom-right, and quota, paused autopilots and the update pill in the statusbar ([#108](decisions.md)).
- **Every screen redone:** Inbox, board, task screen (header with phase and PR chip, task tab, Chat / Terminal tab, Changes, PR, setup), Jira, projects and project view, settings (with the auto-update preference), "New task", backlog task, project settings, quick open, delete task, idea proposals.
- **Inbox:** the three-axis vocabulary (`vocab.ts`), notices you can remove one by one or all with "Clear notices" and bring back with "Undo" (`inbox_dismissals`), the new notices "Finished its turn" (a secondary session finished its turn) and PR opened, and the empty state with the last activity.
- **Chat | Terminal per session**, with `sessions.runtime` as the session's own override (`POST /sessions/{id}/runtime`, `delilah runtime --session`); inline answers to questions and permissions; a pending permission makes the task "Waiting for you".
- **Tasks:** reopen a done task (`Done → WaitingForUser`, "Undo" after "Mark as done", `delilah reopen`); PR merge from the PR tab ("Merge", with the repo's allowed method and the `gh` account guard); setup failure detail (command, exit code, duration, tail, full log); base update ("main moved ahead N commits · Update branch", a merge, never a rebase); Jira sub-tasks; the board's PR chip and "Done" dates (`PrSummary.number`, `Task.finished_at`).
- **Checkout is now the default** when nothing says otherwise (`POST /runs`, `delilah run|new`; decisions 16 and 57).
- **Widths and scale:** breakpoints at 1300 px (rail) and 1200 px (overlays), the task header compacts at 960 px of main area (`useWidth.ts`); the sidebar, Inbox, Jira, task screen and board at width.
- **Per-component English** in `i18n/en/` (a coverage test finds literals missing a translation); the old code, LEGACY CSS and orphan keys are gone.
- **Preview seed** (`scripts/seed-preview.sh`) with every state of the redesign, and a fake `gh` that merges.
- **Before / after record:** `docs/redesign/antes/` and `despues/` (the same 46 screens; see [redesign/README.md](redesign/README.md)).

**Core (MVP-0):**
- The Cargo workspace and the task state machine.
- Tasks in SQLite behind the HTTP API.
- Parent workspaces with selective submodules, and plain repo projects.
- Claude in a PTY, with `delilah attach`.
- Pausing on usage limits and resuming after the reset.
- macOS notifications.
- The CLI: `run`, `new`, `ls`, `attach`, `usage`, `resume`, `done`, `archive`, `rm`, `project`.

**Jira:**
- Cloud, Data Center and sample data, with the token in the Keychain.
- An Orca-style list: assigned or reported, open or done, grouped by status or epic, with sub-tasks under their parent and a current-sprint filter.
- "Analyse with Claude", and submodule suggestions from a read-only Claude pass.
- Import of a ticket's sub-tasks (spec `013-jira-subtasks-import`, decision [#103](decisions.md)): "Create parent task" in the Jira view, an offer on the parent task screen for sub-tasks that appeared later, skips, the Jira status on each subtask, and `delilah jira import`. One way (Jira → Delilah), pulled when a screen opens, never in the background, never writes to Jira.

**Desktop app** (Tauri + React):
- The daemon is bundled and run by launchd.
- Native window, configurable shortcuts and a folder picker.
- A board by phase, and spec tracking per task.
- The task header shows the phase (and done/total while implementing) before the status; hidden for backlog and finished tasks.
- A task screen in Orca's style: tabs (task, sessions, Changes, files), the project tree, ⌘P, and tabs remembered per task.
- Changes (diffs), a CodeMirror editor that reloads on disk changes, and a Markdown preview.
- The Inbox, with replies, AskUserQuestion answers (with a configurable panel position) and review suggestions.
- Live updates over WebSocket, the Dock badge, and notifications.
- A menu bar icon (idle, working, waiting on you) with the Dock badge's count beside it; a right click lists what waits on you, what is working and what is paused (decision 109); a left click opens a popover that answers permissions and questions with options in place, with the working and paused tasks and the usage bars; it also pops up by itself, without taking focus, when one arrives while you are elsewhere (decision 110).

**Fresh task bases:**
- A new task's branch starts from `origin`'s default branch as just fetched (by sha, no upstream), in both modes, per submodule for a parent. A failed fetch warns ("Branch may be behind": Inbox item plus banner on the task screen) and the task goes on. See decision 66.

**Work modes:**
- Tasks in the user's checkout (the default) or in a worktree.
- A terminal task stays "Working" while the sub-agents its turn left running work, instead of "Waiting" ([#97](decisions.md)).
- Free tasks (`LIBRE-n`), and a backlog with notes.
- Deleting tasks.
- Project sessions (read-only Claude in the checkout), which can be turned into a task.
- "New task with Claude": an idea conversation per project, shown as a chat view (no terminal) with Claude's replies, question cards, a text field, queued messages and "Stop". Claude ends with a `Nueva tarea` ("New task" card) confirmation card; `Crear` ("Create") makes a backlog task with the brief as notes and the history event "Created from the conversation «label»". Project sessions can create tasks the same way, task sessions cannot. The history survives restarts (`--resume`). The sidebar groups a project's idea conversations in one "Ideas" row (count, waiting highlight) that opens the waiting, last shown or newest idea. See [architecture.md](architecture.md) and decisions [#34](decisions.md), [#35](decisions.md), [#36](decisions.md), [#59](decisions.md).

**Chat view and chat mode (experimental):**
- Every Claude session of a task or project has a chat view next to the terminal (a Chat / Terminal switch per session, remembered as the task's view): your messages, Claude's text, tool cards (Bash, Edit/Write diffs, Read, Glob…, the full input and result on demand) and question cards, built from the session's transcript; a text field with queued messages and "Stop". `tasks.view` only sets what opens first.
- Chat mode runs a task's Claude on `claude -p` with stream-json in and out instead of a PTY (`delilah new/run --chat`, "Chat mode (experimental)" in the dialogs, `tasks.chat_mode`). Claude's text appears live over `GET /sessions/{id}/live`; hooks still drive states, phases, Inbox, usage limits (from `rate_limit_event`), saving mode, autopilot and the PR flow. No terminal in that mode (409 on the terminal routes, `delilah attach` says why).
- "Allow?" cards (conversation and Inbox) answered by Delilah: "Allow once", "Always allow in this task" (only when a bounded rule exists; remembered in `tasks.allowed_tools`, see [ADR-001](adr/ADR-001-chat-mode-allow-always-allowlist.md)) and "Deny" with a reason. Bash prefix rules are applied only by the daemon, only to chat-mode requests, and only for bounded arguments.
- Working indicator ("Working" with a clock and the current step), sub-agent cards with their latest one-line steps, an "In the background" strip (with "Stop", which also asks Claude to stop each background task) and self-started turns ("Claude continues") in chat mode. The turn end is held while background work runs, so the task stays "Working"; messages and the Chat/Terminal switch follow ([#88](decisions.md), [architecture.md](architecture.md#chat-mode)).
- Background notifications are readable items in the chat ("Subagent finished · label · duration · N tools · tokens" / "Command finished · label · code N"; failed or stopped flagged) with an expandable report in Markdown, hand-backs included (folded into their notification by `task_id`). Limits: when Claude Code drops a notification in favour of a hand-back, no metrics are shown; reports are cut at 16 KB ([#98](decisions.md)).
- Switch between chat mode and the terminal keeping the conversation (`delilah runtime <KEY> chat|terminal`, "Terminal" in the switch of a chat-mode session, "Probar modo chat (experimental)" in the chat view of a terminal task), refused while the agent works or waits. See decisions [#67](decisions.md) and [architecture.md](architecture.md#chat-mode).

**PR loop:**
- Delilah finds the PR of a task's branch with the user's `gh` (no token of its own), per repo for a parent, and the user can link one by URL or unlink it.
- Multiple PRs per task (feature 015): links are per PR URL (several in one repo, the parent repo `.`, repos outside the workspace labelled `host/owner/name`); the agent's own `gh pr create` output, read from the PostToolUse hook (`pr_loop/capture.rs`), is a link source (`linked_by` `agent`); a closed PR is marked `replaced_by` when a newer one on the same head branch is linked; notices, autofix retry and the Inbox act per PR (`pr_url`); archive needs every counted PR merged, waits out a working turn, and runs a forced detection first (`pre_archive_detect`); the release heads come from `archive_heads`; Link by URL accepts any readable repo. Migration 0027.
- A "PR" tab with the title, state, CI checks, review state and comments, and a PR badge on the board and the sidebar.
- The Inbox shows failed CI, changes requested and new comments (from anyone but the signed-in account), and "Ask the agent to fix it" sends them to the agent, only when the user chooses.
- "Open PR": pushes the branch and opens the PR from a proposal, per submodule for a parent; offered while any repo of the task has no open PR.
- **CI autofix** ([#99](decisions.md), spec `010-ci-autofix`): opt in per task (a "Fix CI" toggle in the PR tab, `--autofix` / `--no-autofix` on `delilah new|run`, `delilah autofix <KEY> on|off|retry`) with a project default (`delilah project set <name> ci-autofix off|autopilot|always`, a select in the project settings). When a task's PR has all its checks finished with a failure and the agent is idle, Delilah types the failed checks into the agent's session, up to 3 attempts per PR and once per commit. It stops, with an Inbox item ("Retry autofix"), when the limit is reached, the agent ends its turn without pushing, or there is no session. Merge, close, archive, delete and toggling off cancel it. Reviews and comments are still forwarded only by the user. See [architecture.md](architecture.md#ci-autofix-autofix).
- A task whose PRs are all merged is done and archived on its own, unless that would lose work (every repo is checked, also those without a PR, which keep their branch); one notification per merge; a half-finished archive is finished by a manual archive.

**Branch names:**
- A task's branch is named from its title: Claude (haiku) proposes a short name, with fallbacks to a slug of the title and then to the key. Jira tasks get `feature/<KEY>-<short-name>`; a free task gets that proposal only when it is started with a branch typed or a project template, else it starts without a branch and takes the spec folder's name (decision 65).
- A taken name (local or remote, in any repo of the workspace) gets `-2`, `-3`…; a branch is never reused or renamed.
- A "Branch" field in the start dialog shows the proposal and accepts a name; `delilah run --branch` is normalised the same way.
- `Task.branch` (from the stored workspace) is shown on the task view.

**Project settings** (spec `004-project-config`, personal to the install, in `projects.settings`):
- A settings screen (Projects › Settings) and `delilah project show|set|unset`: default workspace mode, optional branch template, shared entries, setup command, always/never submodules.
- A project's optional branch template (null by default, then the proposal above applies) decides the branch format; the "Branch" field of the new task form shows the template's branch at once and then the daemon's answer (decision 49); `delilah new|run` take `--checkout` / `--worktree`.
- Shared entries are copied or linked into new worktrees.
- A setup command runs in the new worktree as a read-only Setup session; a failure leaves the task in `setup-failed` with retry, skip and cancel (UI banner and `delilah setup`).

**Playground** (`app/src/playground/`, specs `004-agent-playground` and `008-playground-redesign`; decisions [#89](decisions.md) to [#95](decisions.md)):
- A building with one floor per task or project (newest on top, a miniature of each). A floor is an office of pixel characters at desks (pixtuoid's art, MIT, 1x), with poses for starting, thinking, editing, reading, running, supervising, waiting and paused, and a caption of the current tool. Desk slots stay fixed.
- The task screen has an "Oficina" tab right after Overview (a dot when an agent of the owner waits) with the floor and "Flujo", a toggle remembered in `localStorage` (`delilah.office.view`). Flujo draws the agents, helpers and every tool call as a graph (pan, zoom, fit) with a timeline of buttons; a failed call is marked.
- Helpers for sub-agents walk to the lounge when they finish; a stack of paper on each desk grows with the session's tokens (fresh spend from the transcript, #93).
- Activity history in memory (200 events x 64 sessions) behind `GET /api/v1/activity/history`; `GET /api/v1/activity` also carries `tokens`.
- The waiting counter, click to open the task's terminal, and "Abrir en ventana" (a separate Tauri window where a floor opens in place, or a named tab in a browser).
- Stale banner while offline, still poses with reduced motion, animations paused when hidden.

**Other:**
- Spanish and English, including what Delilah tells Claude.
- Help › Ver logs.
- Optional Remote Control for Claude sessions.
- Previews (`scripts/preview.sh`) to try a branch next to the installed app.
- Phases moved by the user, by spec files and by agent signals; archiving that never blocks in the checkout, and a forced archive for worktrees.

**Saving mode** (a fresh Claude session per phase, opt-in per task):
- Option on new tasks, backlog items and running tasks (also `--saving-mode` / `--no-saving-mode` in the CLI), with its default and "save notes first" in Settings.
- The session chain on the task screen; the planning → implementation handoff is offered (task screen and Inbox), the review starts on its own and is announced.
- Recovery of an interrupted handoff on the scheduler tick; retry after a failure.
- Session tabs and the task's Sessions list name phase sessions after their step ("Spec y plan", "Implementación", "Revisión"), live or stopped; the primary outside saving mode reads "Claude principal" (LIBRE-24).

**Task name and branch from the first analysis** ([spec](../specs/005-task-name-from-spec/spec.md)):
- Free tasks with no typed branch and no project template start without a branch (decision 65; the rest are named at start, #37/#49); the branch is named like the spec folder Spec Kit makes (or by Delilah), and the title becomes the spec's title once, with "Restore".
- A guard hook makes the branch before the first edit outside `specs/` or a commit/push/PR; failures show in the Inbox with "Retry".
- The title is editable in the task screen on any non-archived task.

**Autopilot** (a task runs plan → implement → review → draft PR on its own; opt-in per task, spec workflow only, implies saving mode):
- Option on new tasks, backlog items and running tasks (`--autopilot` / `--no-autopilot`, `delilah autopilot <KEY> on|off|resume`), a mark in the task header, and the chain's preview and PR steps.
- The implementation starts without asking; a stalled step gets one nudge, but a turn that ends while background subagents run is not a stall (no nudge, no pause; the step boundary and handoffs still run); questions with one "(Recommended)" option are answered in the hook; permission prompts, other questions and a blocked review pause it into an Inbox item (*Resume autopilot* / *Carry on by hand*).
- The review writes an outcome file; if ready, the project's preview starts and a draft PR opens per repo (title and body from the review, a loopback preview URL appended). Interrupted finishes recover on the scheduler tick.
- "Create and launch on autopilot" on the idea card.
- Waiting on background work is not a stall (decision #39): the fake Claude gained a `stop` object form (`{"message", "background"}`), a `write` step and per-command scenarios (`<task>.<command>.json`), and `crates/delilah-e2e/tests/autopilot.rs` covers a run that waits on subagents and one real stall (one nudge, then pause).
- See [architecture.md](architecture.md) and decisions [#38](decisions.md) to [#48](decisions.md).

**Dev workflow** (for working on this repo, not a product feature): CI on every PR (`.github/workflows/`), fmt/clippy/tests gating each implementer (`.claude/verify.sh`), a hook guarding the installed app, `scripts/bump-version.sh`. Decisions [#49](decisions.md) and [#50](decisions.md).

**Previews of a task** (a project's `preview_command`, a field in the project view): started by the daemon in the task's workspace, URL detected from its output, stopped with the task. "Lanzar" / "Parar" and the URL in the task header. For this repo set it to `scripts/preview.sh`.

**End-to-end tests:**
- `scripts/e2e.sh` runs 17 flows against a fake Claude, `gh` and Jira, each with its own daemon, temp home and free port: 11 API/CLI (Rust, `crates/delilah-e2e`) and 6 UI (Playwright, `app/e2e`, plus a smoke check). Both layers also run in CI on every PR. See [development.md](development.md#end-to-end-tests).

**Auto-update** (0.8.0):
- Tauri updater against GitHub Releases: a notice with the open-session count, "Later" / "When they finish", menu item and Settings › Updates; release builds only.
- The daemon copies the database to `backups/` before migrating after a version change.
- `make release` / `make release-dry-run` and the tag workflow `.github/workflows/release.yml`.
- **Close button on every notification** (spec `016-notification-close-button`, decision [#107](decisions.md)): a shared `Notice` and `CloseButton` in the kit and a `useDismissals` hook; every toast, task-screen bar and notice has an X (the global bars it covered were removed by [#108](decisions.md)). Dismissal is client-side, by signature, in memory. Known limits: the `keeps` bar ("not archived") in `TaskView` keeps its own close button; an A to B to A change inside one React batch is not observed, so the bar stays closed.
- **Generic Resizer, keyboard-safe dialogs and ⌘K palette** (spec `020-generic-resizer`, decisions [#117](decisions.md) to [#120](decisions.md)):
  - `Resizer` in `app/src/components/ui` (a keyboard-operable separator with drag, arrow keys, double-click reset) and the `TreeResizer` adapter for the project tree, which keeps its stored key `delilah.tree-width`; `storedWidth` holds the read/write of a width.
  - Dialogs keep Tab inside and return focus to what opened them (`ui/Dialog`); the update notice is a disclosure (`role="group"`), not a dialog.
  - The Sidebar and Inbox lists keep keyboard focus across refreshes (`useKeptFocus`).
  - ⌘K command palette over a command registry (`registerCommand` / `useCommands` in `commands.ts`), separate from ⌘P; it lists commands and tasks, and also works inside the terminal pane.
- **Inbox and board** (spec `024-rebump-inbox-board`, decisions [#126](decisions.md) to [#130](decisions.md)):
  - Every state that shows "Te espera" or "Error" has an Inbox item; one counting rule (`needsYou.ts`): items in the Inbox pill, sidebar badge, Dock/menu-bar badge and status bar, tasks on the board.
  - Notices expire (`expires_at`, derived by the daemon, no migration), show "caduca en N", have ✕ with "Deshacer", "Limpiar avisos" in their group header, and a 7-day "Caducados" history.
  - Keyboard triage (J/K, arrows, Enter, Esc); `A`/`D` only arm, ⌘↵ confirms and a 5 s cancel window runs before anything is sent; "Permitir siempre" shows its rule or is disabled with the reason; "Resuelto" row and focus on the next item.
  - Board: columns of at least 164 px, edge indicators with the waiting count, one banner, "N esperan" chip. Sidebar: attention first and "Ver las N tareas…". Status bar folds at 860 px and keeps Logs and "Ajustes".

- **Parent tasks and subtasks on the new design (spec 026):** the parent task screen with a Subtasks tab and no agent controls, "↳ PARENT" in a subtask's header, hierarchy on board cards, "N commits behind" in a subtask's PR tab, and convert/attach/detach (`delilah detach`).

## Pending and known problems

- **Parent tasks (spec 026), known limits:** the parent's subtask list does not show "N commits behind" per row; a started subtask cannot be detached.

- **Task screen (spec 023), known limits:**
  - "Detalle" hides only tool rows; the Autopilot chip shows no step times; "Ver logs" is not wired in `TerminalPane`.
  - No e2e for 8 sessions or Dividir at 360 px (needs real sessions); `TaskScreen.tsx` is about 1080 lines and `ContextPanel` hosts the preview hooks.
  - "Eliminar tarea…" has no separator before it (the `ui/Menu` has none); the Dividir disabled reason wording differs from the spec.
- **Review and merge (spec 025), known limits:**
  - the `merge-failed` message of an arm is only logged, not stored on the drop;
  - snapshots saved before the spec have `checks_total` None until the next read;
  - arms made before the head/account pinning (no `head` or `armed_by`) skip those two checks, though they still merge pinned to the snapshot head;
  - an arm merges only while Delilah runs (no `gh pr merge --auto`);
- **Inbox and board (spec 024), known limits:**
  - No merge-conflict detector: the `branch` item is a creation failure only; "behind" is `base-stale`, a blocked PR is `pr-blocked` (decision 129).
  - "Listo para revisar" shows the daemon's notice text, not the agent's own summary, and no checks data.
  - Review comments are not armed (spec E's area); the free-text reply sends directly (decision 128). A second ⌘↵ after the window fired can re-send (404, error toast).
  - The tray still says "Te esperan" and `GlobalNotices` has its own task phrasing; the "Resuelto" row sits after the group rows.
  - The target crops `docs/redesign/objetivo/024-*.png` and the result screenshots are not produced.

- **Generic resizer, known limits** (spec 020, open MEDIUM/LOW review findings):
  - ⌘K: a user who already bound another action to Mod+K gets a silent clash (the first match wins).
  - The sidebar now adopts `Resizer` (spec 022); the tree and the sidebar use it.
  - The built-in palette commands register only while the palette is open and duplicate the `App` action switch; command ids are free strings that can collide with an `ActionId` (namespace new ones, e.g. `resize.*`); the modal guard reads `document.querySelector('[aria-modal]')`.
  - `session.ts` (editor layer) imports `components/ui/storedWidth`: the layering is inverted; `Resizer`'s focus rescue is hard-wired (the `aria-controls` toggle, then `main`) and needs a positioned parent.
  - The dialog audit is a regex on `role="dialog"` (overlays without a role, such as InboxView, JiraView and Menu, are not checked); focus return after closing the update notice by its pill or an outside click is untested.
  - Scroll position kept across a refresh is not asserted (jsdom has no layout); `useKeptFocus` is duplicated in Sidebar and InboxView; the tree toggles in `TaskHeader` have no `aria-controls` (focus falls back to `main`), and when the last Inbox row goes, focus goes to `main`.

- **Mobile, known gaps:**
  - "Save to backlog" does not store the base branch (the task has no column for it; `POST /tasks` only validates it); a started task does use it.
  - the agent list (`GET /agents`, spec 016) is not on this branch: the phone offers Claude only and ignores an `agent` field.
  - Face ID and web push need a manual check on an iPhone over HTTPS: the passkey success path and a real push are not covered by tests. The VAPID subject is `mailto:delilah@example.com`, which Apple may reject.
  - Face ID is a UI lock only (decision 115); registering a new passkey replaces the old one without an assertion, and any 409 while unlocking drops the lock. The phone refuses to re-register because the options exclude the existing credential.
  - open sockets keep streaming after a device is revoked or expires (the token is checked when the socket opens); push subscriptions saved before the host allowlist are not re-validated on send.
  - saving a push subscription marks the current inbox as seen, so an item that arrived just before it is never pushed; a phone left on a screen with no HTTP calls keeps retrying its live feed after a revoke instead of returning to pairing.
  - the phone can answer permissions and questions, so a leaked phone can approve what an agent runs (by design: revoke it); any paired device can keep the Mac awake and upload images (no per-task cap).
  - `/m` has no CSP, `nosniff`, `Referrer-Policy` or `no-store` headers while the token sits in `localStorage`.
  - the phone cannot attach images from the conversation box (only in New); the phase sheet is not offered for queued or done tasks; stop-all answers 200 even if a stop failed.
  - a phone shows "No remote request yet" until the first paired request, so the desktop panel looks idle during setup.
  - the desktop build also copies `app/public/m/` into its `dist/`.
- **Multiple PRs, known limits:**
  - the capture of `gh pr create` output works on the Bash call's output as a whole: in a chained command such as `cat f; gh pr create`, the outputs of both parts can mix, and a PR URL printed by the other part would be linked;
  - `autopilot/finish.rs` and the open-PR head check (`has_open_pr` in `pr_api/open.rs`) still look only at the repo, not the head branch, for repos that are not the parent's `.` (the fake `gh` cannot set a head branch);
  - migration 0027 is one-way (decision 106).

- **Public repo, pending:**
  - the first tagged release, to verify `SHA256SUMS` and the attestation end to end (SC-007);
  - the community profile at 100% after merge (SC-008);
  - the pre-announcement audit (a separate task);
  - the `delilah` CLI is not shipped with the app: it only comes from source;
  - security hardening of the installer and release workflow: pin third-party actions to SHAs, split the release job (build apart from publish, so the publish step has fewer permissions).
- **Workspace removal, known limits:** what an agent started in a process group of its own (or any child of a stream-mode agent, which shares the daemon's group) is not ended before the removal; the retried deletion usually outlasts it. Folders left behind before this fix are not swept: archiving their task again removes them.
- **Fresh bases, known limits:**
  - parent worktrees still need the network to init submodules;
  - the repo's config (`core.sshCommand`, credential helpers) is trusted during the fetch;
  - git and ssh never prompt (no terminal, no askpass, `credential.interactive=never`), but a macOS keychain access dialog raised by a credential helper still can, bounded by the 30 s deadline;
  - the fetch lock lives in the git crate (process-wide), not in the daemon's state;
  - a branchless task in checkout mode is not rebased: its branch starts from where the folder is (decision 66).
- **Branch guard is best-effort:** it matches substrings of Bash commands and does not resolve symlinks, so an unusual command can write before the branch exists.
- **End-to-end tests, pending and known:**
  - the UI quick-open test covers the file quick open (the UI has no task switcher);
  - the UI layer shares one daemon per run (tests are serial and use their own repos and projects);
  - the real-Claude smoke test (`--real-claude`) is opt-in, uses the subscription and is not run by default;
  - measured: API layer 57 s (including the build), UI layer 30 s; 10 consecutive full `scripts/e2e.sh` runs all green (78–105 s each), no flaky tests; the installed Delilah stayed untouched (same PID, health OK) and an interrupted run (Ctrl-C) leaves no daemons behind.
- **Auto-update, pending:**
  - the maintainer's key and secrets (T005 of `specs/005-app-auto-update`): until the public key replaces `REPLACE_WITH_UPDATER_PUBKEY`, `check.mjs` refuses to release;
  - the first tagged release, which verifies the workflow end to end (draft lookups, asset name, relaunch into the new version, daemon and plugin version);
  - next step: `vX.Y.Z-rc.N` tags published as GitHub prereleases (no `--latest`, so `releases/latest` and installed apps ignore them) to rehearse the pipeline. Needs the workflow to accept `-rc` tags and publish with `--prerelease`, and `check.mjs`, `manifest.mjs` and `versions.mjs` to accept the suffix. No update channel in the app: one fixed endpoint;
  - third-party actions are pinned to major tags, not SHAs.
- **Idea conversations, still missing:**
  - the idea conversation itself still runs in a PTY and shows no live text (chat mode covers task sessions only);
  - deleting conversations (the history is kept for good);
  - the usage-limit notice does not show in the conversation view;
  - the "Created from the conversation" label is not shown in the backlog view, only once the task starts;
  - `/hooks/claude` has no authentication, so a local process that knows a project session id could forge a `Nueva tarea` card (the user still has to click `Crear`).
- **Agent permissions** (spec `009-chat-mode-permissions`, decision [#87](decisions.md)): the `agent-permissions` preference (Settings › Agent permissions: Auto by default, or "Claude's default") sets the mode of task and project sessions in both runtimes, so chat mode (`claude -p`, which ignores the user's interactive default) no longer asks for every action. A CLI that rejects the mode at start (only its "invalid mode" text is verified; the one for an account without auto has not been seen) shows a hint to try "Claude's default": in the failure reason of a task (terminal), in the start error (chat), and as an Inbox error item on a project session (which does not fail).
- **Agent permissions, limits:** auto mode's own classifier decides; the spike found no harmless action that auto escalates, so whether an escalation arrives as `can_use_tool` or `permission_denied` is unverified; only `can_use_tool` becomes a card (and pauses autopilot), `system/permission_denied` is currently ignored (no card, no pause); the default widens the terminal for users whose Claude default is not auto; running sessions keep their mode until relaunched.
- **Chat mode, limits and known problems:**
  - chat mode now gets the `agent-permissions` setting (Auto by default) and no longer asks for routine work (see the two Agent permissions bullets above);
  - experimental: a stuck chat-mode agent has no terminal; switch back with `delilah runtime <KEY> terminal` (refused mid-turn: press "Stop" first);
  - only task Claude sessions: project sessions, idea conversations and shells always use a PTY;
  - the stream-json input protocol is thinly documented and may change between Claude versions; the transcript format is not a public contract (unknown lines are skipped);
  - `Notification` and `StopFailure` hooks, and the `rate_limit_event` status when a limit is hit, were not observed in print mode; the status line does not run there; `--remote-control` is hidden;
  - "Always allow" is bounded on purpose (more prompts: `npm install x` is remembered only as that exact command); allowlisted prefixes take only workspace-relative paths (`is_safe_prefix_tail`), but `cargo`/`npm`/`go`/`make test|build` run the repo's own code; there is no view to review or revoke a task's remembered rules; rules stored before the allowlist that no longer pass are ignored;
  - images show as a placeholder; thinking blocks are not shown, and a sub-agent shows one-line steps (the last 50), not its nested conversation; finished background rows drop on the next turn or after 60 s;
  - a turn end held for background work is released 30 s after the set empties if no follow-up turn starts; progress is live-only (lost on a daemon restart);
  - in terminal mode the turn end is held only behind sub-agents the `Stop` lists as running (not background shells); a sub-agent that never sends `SubagentStop` keeps it held until the next prompt, Stop or exit ([#97](decisions.md));
  - held-Stop heuristics not yet confirmed against Claude Code (review of 010): a late Stop is told from the current turn's by a 1 s window after the turn's init, not by `prompt_id`; a user line that never gets its own init leaves the next self-started turn marked as the user's; a row that never gets an end event keeps the Stop held, with no upper bound, until the next turn, Stop or exit; a Stop hook that arrives after Stop with background still running is held instead of applied; the conversation GET and the `/live` progress snapshot are not versioned, so a slow GET can show a stale snapshot until the next change;
  - the stream shapes used for background work (`system/task_*`, `background_tasks_changed`, `parent_tool_use_id`, `stop_task`) are undocumented by Anthropic, captured from Claude Code 2.1.x ([spike](archive/spikes/2026-10-24-claude-stream.md)); an older daemon fails to decode the history of a task with an `agent-resumed` event (downgrade only);
  - the API has no token: any local process without an `Origin` can type into a session or answer a permission.
- **Saving mode, pending:** one session per orchestrate phase (cutting inside implementation).
- **Saving mode, known problems:**
  - the old live session keeps `primary = true` in memory until it exits (~3 s);
  - `PATCH` of `saving_mode` is not atomic with the other backlog fields;
  - an unparsable `handoff` JSON fails the whole task list;
  - the English history says "Moved to Implement" (it reuses the phase-name keys);
  - a CLI older than the daemon fails on `step-started` events: ship them together;
  - rolling the daemon back after using saving mode needs the `step-started` rows tolerated.
- **The real usage-limit payload** has never been observed. When it first happens on a real project, check `hooks.jsonl` against `delilah-agents::limits` (see the [spike](archive/spikes/2026-10-19-claude-pty.md)).
- **SpecKit dirties the checkout.** Each `/speckit-plan` writes its block into CLAUDE.md, and a dirty checkout blocks new checkout tasks. Proposed: ignore that block in the clean-checkout check.
- **The archive refusal message** (`workspace: . has uncommitted changes…`) names neither the task nor the files. It should list them.
- **Moved state:** the installed app's state was copied from `fixtures/dev-home` on 2026-10-20. Those tasks' worktrees still live in `fixtures/dev-home/workspaces/` (absolute paths in the DB): do not delete that folder. The fixture `PROJ-*` tasks need `DELILAH_ALLOW_FILE_PROTOCOL`, which the installed daemon lacks.
- **Live sessions lost:** FEAT-4 and FEAT-5 lost their live sessions when the dev daemon was killed. Their conversations can be resumed from the task.
- **Autopilot, known limits:**
  - previews are lost on a daemon restart (memory only, not adopted again);
  - a preview's child process that ignores SIGTERM once its leader has exited is left running ([#44](decisions.md));
  - `handoff` and `autopilot` call each other (as do `autopilot::pause` and the inbox's types): when they grow, give `handoff` a small policy hook that autopilot implements;
  - no time or token caps: a running autopilot is bounded only by one nudge per step and the usage limit;
  - an autopilot stored before `review_session` existed does not auto-recover a finish;
  - a destructive option the agent marks "(Recommended)" would be picked automatically ([#43](decisions.md));
  - the end-to-end run with a real Claude (quickstart) is tried by hand in a preview.
- **Optional next steps for previews:**
  - a "Delilah Preview" Tauri build (another identifier and port) for native-only features;
  - a browser MCP so the agent inside a task can see the preview UI.
- **Project settings, open items:**
  - the settings screen, the setup banner and the new task form were never checked in a browser during that feature's reviews (API and CLI were);
  - low: no test for the "Settings saved" confirmation; a PATCH that changes a project's kind does two non-atomic writes; the Spanish "unknown submodule" message omits the path; the CLI's 422 output is untested end to end; no migration test over pre-existing rows; `ß`/`Æ` become hyphens in branch slugs;
- **PR loop follow-ups:**
  - **CI autofix, known limits:** an attempt whose session exits without a `Stop` hook stays "fixing" until the next turn or a green head; the attempts reset when a head goes green, so the cost is bounded per commit, not overall; the prompt carries check names and links from GitHub, which an outsider can influence (fork PRs, external status apps), so the defence is the data framing plus the agent's permission prompts.
  - **CI autofix, upgrade:** tasks that are live and on autopilot get autofix on (migration 0022), with their PRs' current head counted as already sent, so no old failure fires. The daemon, CLI and app must ship together: an older daemon rejects the new `ci_autofix` project setting, and after a downgrade it cannot read the new `autofix-*` history events or the `pr-autofix` inbox kind (say so in the release notes).
  - cross-linked PRs of a changeset (each PR names the others);
  - saving lessons to QMD when a task merges;
  - "Open PR" against a base other than the default branch.
- **UI v2, open items** (from the reviews in `specs/007-ui-v2/progress.md`):
  - **Structure:** `TaskScreen.tsx` (~900 lines) and `App.tsx` (~570) should be split (a data hook plus panes; `useRoute` / `useAppData` / a shell). Deferred on purpose to its own behaviour-neutral PR. Also ~60 raw `<button>` outside the kit and Spanish literals as kind keys where neutral keys would do.
  - **Inbox notices:** the `turn-done` / `pr-opened` rows in `pr_notices` accumulate (never resolved) and their text-hash ids change with the language; `pr_notices` is still the table of those two notices, and a rename to a neutral `notices` is pending ([#74](decisions.md)). Downgrade: an older binary refuses a database at version 21 (say it in the release notes).
  - **Colour:** light `--tx3` on `--side` is 4.43:1 (listed in `KNOWN_LOW` in `tokens.test.ts`); darken to #686b72 and drop the entry. A colour-blind mode is not built.
  - **Tests:** `setup::tests::exit_zero_runs_the_task_and_launches_the_agent` fails in some full daemon runs, and `conversation::a_message_sent_while_a_card_is_pending_is_queued` and `preview::a_running_one_outlives_the_url_timeout` are flaky under load (they pass alone). After adding a file under `i18n/en/`, run `rm -rf app/node_modules/.vitest-cache` (the glob list is cached; `--no-cache` does not bypass it).
- **Playground limits:**
  - the office shows only the last of several parallel tool calls as the action (Flujo shows each);
  - tokens count the session's own transcript only: sub-agent (helper) spend is missing, so a stack can look low during heavy delegation;
  - the art is the 1x pixtuoid set, so there are no hairstyles (hair colour varies);
  - agents launched before the update have no `PreToolUse` hook in their settings, so they show no actions until relaunched;
  - history `seq` and `started_at` restart with the daemon (clients refetch on reconnect); a malformed `history` query gets a plain-text 400;
  - the native "playground" window (Tauri) has not been checked; the office floor, building and Flujo were checked in a browser preview with live agents;
  - `tasks/<KEY>/hooks.jsonl` has no rotation (pre-existing).
- **Deprecated, kept:** the `projects.workflow` column and `Project.workflow` (a free string, always `feature` before; migration 0024 normalised it to `project`/`prompt`) are ignored for new tasks and still returned by the API; `delilah project add --workflow` only warns. Remove them in a later migration.
- **Workflow commands, known limit:** the "Spec Kit (oficial)" preset does not reach `tasks.md` by itself in saving mode (`/speckit-specify` stops after `spec.md`); the user extends the plan command (see usage).
- **Mobile access:** analysed (decision 96, [research](../specs/008-mobile-access-analysis/research.md)); next: roadmap step 1, device auth.
- **Everything else in [vision.md](vision.md):** more agents, portable context, declarative workflows, `delilah.toml`, gates and budgets.
- **Testing:** test the whole flow on a real project with a real ticket.
