# Using Delilah

The reference for the command line, the desktop app, project settings, Jira and
sessions. For what Delilah is, see the [README](../README.md).

## Contents

- [Install](#install)
- [Getting started](#getting-started)
- [Command line](#command-line)
- [Desktop app](#desktop-app)
- [Parent tasks and subtasks](#parent-tasks-and-subtasks)
- [Jira](#jira)
- [Sessions](#sessions)
- [Resource usage](#resource-usage)
- [Building from source](#building-from-source)
- [Uninstall](#uninstall)
- [Updates](#updates)

## Install

One line, which downloads the latest release, verifies its checksum and installs
`Delilah.app` in `/Applications` (use `DELILAH_INSTALL_DIR=~/Applications` if that is not
writable):

```bash
curl -fsSL https://raw.githubusercontent.com/FranPerezFolgado/delilah/main/scripts/install.sh | bash
```

### Why the app is unsigned

Delilah is not signed with a paid Apple Developer account, so macOS blocks a copy
downloaded with a browser. Trust comes from checksums and build attestation instead
(see decisions [#79 and #80](decisions.md)). The script above is not affected: it
downloads with `curl`, which does not quarantine files.

### Manual download

1. Download the DMG from the [latest release](https://github.com/FranPerezFolgado/delilah/releases/latest)
   and drag Delilah to `/Applications`.
2. Allow it to open, by either route:
   - run `xattr -dr com.apple.quarantine /Applications/Delilah.app`, or
   - open it once, then go to System Settings › Privacy & Security and choose
     **Open Anyway**. Right-click › Open no longer works since macOS Sequoia.

### Verify a download

From the folder with the downloaded assets:

```bash
shasum -a 256 -c SHA256SUMS --ignore-missing
gh attestation verify Delilah_aarch64.app.tar.gz --repo FranPerezFolgado/delilah
```

The checksum only shows the download is intact (`SHA256SUMS` comes from the same
release). The attestation shows the file was built by this repository's release
workflow; `SHA256SUMS` itself is attested too.

### Build from source

You need the Xcode Command Line Tools, Rust and Node 22 or later:

```bash
git clone https://github.com/FranPerezFolgado/delilah.git && cd delilah/app
npm install && npm run dist
cp -R src-tauri/target/release/bundle/macos/Delilah.app /Applications/
```

Details in [Building from source](#building-from-source).

### Updates and uninstall

Updates install from inside the app and are not quarantined; see
[Updates](#updates). To remove Delilah, see [Uninstall](#uninstall).

## Getting started

1. Install (see [Install](#install)) and open Delilah.app: it starts the daemon.
2. On first run, "Getting started" opens: choose "Add a project" and pick a git repo
   (or a parent repo with submodules).
3. Press "New task", type the ticket, a title and what you want done, then "Start":
   Delilah builds the task's workspace and starts Claude Code on it.
4. Follow it on the board and answer its questions and permission requests from the Inbox.

A new task starts with a built-in prompt (the ticket and title, no skill needed). To start
with your own skill or workflow instead, open the project's Settings › "Flujo de trabajo",
pick a skill from the list or write a message, or choose a preset; see
[Project settings](#desktop-app).

The desktop app is described in [Desktop app](#desktop-app).

### Command line (optional)

The `delilah` command is not installed by the app. Build it from source (needs Rust):
`cargo build --release -p delilah-cli`, then use `target/release/delilah` or put it on your
PATH. See [Command line](#command-line).

## Command line

The `delilah` command is a separate binary (crate `delilah-cli`). The `.dmg`, the app
tarball and `install.sh` do not put it on your PATH (the app bundles only the daemon,
`delilahd`, which it starts itself, and there is no "install CLI" menu item). To use it,
build it and link it yourself:

```bash
cargo build --release -p delilah-cli
ln -s "$PWD/target/release/delilah" /usr/local/bin/delilah   # or any folder on your PATH
```

```bash
# Terminal 1: the daemon (state in ~/.delilah, API on 127.0.0.1:7420)
cargo run -p delilah-daemon

# Terminal 2: register projects once
delilah project add ~/work/platform --kind parent   # parent repo with submodules
delilah project add ~/dev/projects/signal --kind repo # a single repo, Orca-style

# Run a task: builds the workspace and starts Claude Code on it
delilah run PROJ-1234 --project platform --submodules svc-payments,svc-orders --title "Card retries"
delilah run SIGNAL-12 --project signal --title "Better feed"
delilah run SIGNAL-16 --project signal --title "Question" --no-prompt   # agent opens with no first message
delilah run SIGNAL-17 --project signal --prompt 'Investiga {title}'    # this task's own first message (a template)

# Or save it to the project's backlog for later (no workspace, no agent), then start it
delilah new SIGNAL-13 --project signal --title "Feed cache" --notes "Look at the TTL first"
delilah new --free --project signal --title "Try a lighter JSON parser"   # named LIBRE-n
delilah run SIGNAL-13     # starts the backlog task in its project; its notes reach the agent

delilah new SIGNAL-14 --project signal --title "Feed cache" --worktree   # --checkout or --worktree; neither: the project's setting, else the checkout
delilah run SIGNAL-13 --checkout   # same flags; neither: the backlog task's choice, else the project's setting, else the checkout

# Chat mode (experimental): the agent runs without a terminal, the conversation is the only view
delilah run SIGNAL-15 --project signal --title "Feed tags" --chat   # also on `delilah new`
delilah runtime SIGNAL-15 terminal   # move a task's agent to the terminal and back (chat | terminal)
delilah runtime --session <ID> chat # only that session (no key needed); the task's setting stays the default

# Per-project settings (see "Project settings" below)
delilah project show signal                          # effective settings (workflow included), defaults marked
delilah project set signal workspace worktree        # checkout | worktree
delilah project set signal branch 'feature/{ticket}-{slug}'
delilah project set signal setup 'npm ci'
delilah project set signal shared add .env --copy    # --copy | --link; neither: automatic
delilah project set signal shared rm .env
delilah project set signal submodules always add svc-common   # always|never add|rm <path>
delilah project unset signal setup                   # back to the default
delilah project unset signal workflow               # back to the built-in prompt (the workflow itself is edited in the app)
delilah setup retry|skip|cancel SIGNAL-13            # when a task's setup failed or is running

delilah new --parent-task --project signal --title "Checkout revamp"   # a parent task (integration branch), in the backlog
delilah new --parent LIBRE-1 --title "Cart API"   # a subtask of LIBRE-1 (takes its project)
delilah make-parent-task LIBRE-4                  # turn a normal task into a parent task
delilah attach LIBRE-5 --parent LIBRE-4           # make a never-started task a subtask (`attach` alone is the terminal)
delilah detach LIBRE-5                            # make a never-started subtask a normal task again

delilah ls                 # tasks and their state (subtasks nested under their parent task, with [merged/total])
delilah attach PROJ-1234   # live terminal of the agent; Ctrl-] detaches
delilah usage              # subscription usage windows, as Claude reports them
delilah resume PROJ-1234   # resume a task paused by the usage limit right away
delilah done PROJ-1234     # mark it done and stop its agent
delilah reopen PROJ-1234   # bring a done task back (needs its workspace; not an archived one)
delilah archive PROJ-1234  # remove its workspace (a worktree with unpushed work needs --force)
delilah rm PROJ-1234       # delete the task for good: stops its agent, releases its workspace
                           # (the branch stays); a worktree with unpushed work needs --force
```

A task whose turn ends on a usage limit is paused until the window resets; the
daemon then resumes it on its own and tells the agent to carry on. The daemon
sends macOS notifications when a task needs you, pauses, resumes or ends
(`DELILAH_NOTIFY=0` turns them off).

To try Delilah without real repos, `scripts/make-fixture-parent.sh` creates a fake parent repo in `fixtures/parent-env/` (git-ignored) whose four modules (`svc-payments`, `svc-orders`, `svc-billing`, `common-lib`) are submodules backed by local bare repos. With it, start the daemon with `DELILAH_ALLOW_FILE_PROTOCOL=1`
(its submodules use `file://`).

## Desktop app

A Tauri 2 shell around a React UI (`app/`). The UI only talks to the daemon's HTTP
and WebSocket API, so the shell could be swapped for Electron without touching it.

```bash
# 1. The daemon: against the fake repos (fixtures/, created on first run)…
scripts/dev-daemon.sh
#    …or against your real projects
cargo run -p delilah-daemon

# 2. The app (first time: npm install)
cd app && npm run tauri dev

# Delilah.app and a .dmg in app/src-tauri/target/release/bundle/ (builds delilahd too)
cd app && npm run dist
```

`npm run dev` alone serves the same UI at http://localhost:1420 for a browser.

**The interface (UI v2).** Dark and light follow the Mac, and the terminal and the editor
change theme with it. In Settings, "Theme" ("Tema") picks Auto (follows the Mac, the default), Light or Dark; the choice is kept by the daemon and applies to the app, the menu bar pop-up and the terminal and editor. The window has the sidebar, the main area and, at the bottom, a
statusbar: "Connected" (or "No connection to delilahd · retrying…"), "N working · N waiting for you · N paused · N failed", "N with autopilot paused" (opens the Inbox), the Claude usage
(red at 100 % with "back at HH:MM"), the update pill when there is one, and "Logs" (opens the log view; Help ›
View logs and ⌘⇧L do too). No notice bars sit over the views. With the daemon away the app keeps the last data under a banner
with its age ("Data from 2 min ago"), "Retry now" and the command to start it; it
reconnects by itself. The sidebar folds to a rail with ⌘\ (and by itself below 1300 px of
window); the fold button sits at the top of the sidebar, in the wide sidebar and in the rail.
Drag its right edge to resize it (180–380 px, 248 by default); a double click resets the
width, the arrow keys move it (Shift+arrows in bigger steps), Home and End jump to the
limits, and the width is remembered. Titles stay on one line with an ellipsis and show the
full text in a tooltip. In the rail, Inbox shows its count in the hot colour and Tareas
a neutral count (capped at "99+", nothing at 0); a project's avatar gets a waiting mark at
the top right, and the tooltips give the names with their counts. The sidebar lists each project's most urgent tasks with "Show N more", a task filter, and
"Delete task…" in a task's menu. The first time (no project) "Getting started" walks
through adding a project, connecting Jira (optional) and creating the first task. The same
words mean the same thing everywhere: a task is Backlog, Working, Waiting for you, Paused,
Done or Error; an Inbox item is a Question, a Permission or a Notice; a PR is Draft,
Open, Checks failing or Merged. Amber is only for "Waiting for you". Starting is "Start",
stopping is "Stop", going somewhere is "Open…". Narrow windows keep every function: the
task header compacts below 960 px of main area and the panels become overlays below 1200 px.
Over the app, short notices warn when a task waits for you ("Answer"), when Claude's usage is
almost out, when a limit is reached ("resumes at…") or when an autopilot pauses.

**Previews.** To try a branch while the installed Delilah keeps working (e.g. when
Delilah's own agents build Delilah), `scripts/preview.sh` runs that checkout's
daemon on 750N and its UI on `http://localhost:150N`, with state in
`fixtures/preview-home-N`; several worktrees get different slots. The daemon lets
that UI in with `DELILAH_UI_ORIGIN`, and the UI finds it through
`VITE_DELILAH_URL`. `--fresh` starts empty, `--no-ui` runs only the daemon,
`--notify` turns notifications on. Ctrl-C stops both.

**End-to-end tests.** `scripts/e2e.sh` runs the API/CLI and UI flows against a fake Claude, safe next to the installed app (see [development.md](development.md)).

The bundle carries `delilahd` inside (`Delilah.app/Contents/MacOS/delilahd`). When
the installed app opens, it installs a LaunchAgent
(`~/Library/LaunchAgents/dev.delilah.daemon.plist`) and launchd keeps the daemon
running from then on: at login, after a crash, and with the window closed, so
agents keep working. Opening a newer app restarts the daemon with the new binary.
The Delilah menu has "Restart the daemon" and "Stop the daemon"; the log is
`~/Library/Logs/Delilah/delilahd.log`. Development builds (`tauri dev`) leave
launchd alone and expect `scripts/dev-daemon.sh`.

**Board and specs.** The Tasks view is a board with one column per SpecKit phase:
Specify, Plan, Implement, Review and Done. The daemon reads the
task's spec folder in its workspace every few seconds and works out the phase from
the files: no `plan.md` yet means Specify, `plan.md` means Plan, unchecked
items in `tasks.md` mean Implement, all of them checked means Review. The
folder is `specs/<folder>/` in the workspace (or in one of its submodules), the one
whose name has the ticket key or the branch name, or failing that the one the
branch has been writing to (a `specs/` kept in `.gitignore` counts too). Inside a task you see the phases, the spec's documents
and the `tasks.md` checklist with the item the agent is on. Phase changes go to
the task's history. Delilah only reads these files; the repo stays the source of
truth.

The board's columns are at least 164 px wide and share the width; when they do not fit it scrolls
sideways, with a shadow on each edge that hides tasks and the number of waiting tasks hidden
there. A long title is cut at two lines (full text on hover). One banner at the top says how many tasks
wait for you and goes to the Inbox, and the "N esperan" chip in the header also filters the board
to the waiting tasks (click again to show all). The sidebar lists waiting tasks first, then
running, then the rest, with "Ver las N tareas…" (opens the board) for the hidden ones. At 860 px
or less the status bar folds its counters and meters, and keeps "Logs" and the "Ajustes" button
(opens Settings).

The task screen's header shows the task's phase (step number and name) next to its status, with the progress ("Implement · 4/12") while implementing.

Without SpecKit the phase comes from what the agent does: its first edit to code
(outside `specs/` and `.specify/`) means Implement, and `gh pr create` or
`git push` means Review. When the agent stops with commits on its branch, the
Inbox asks "Move to review?". These signals and the spec files only move a
task forward; you move it anywhere by clicking a phase in the task's phase bar,
and asking for a review ("Review changes") moves it to Review.

**Saving mode.** Every turn of a Claude session re-reads the whole conversation, so
long tasks get expensive. With "Saving mode" on (a checkbox when creating a task or
saving it to the backlog, a toggle on a running task, `--saving-mode` /
`--no-saving-mode` in `delilah run` and `new`), each phase runs in a fresh session.
The first one ("Spec and plan") stops once `tasks.md` is written; the Inbox and the
task screen then offer "Implement in a new session" (which also approves the
tasks) or "Keep going here" to carry on in the same session without saving mode. The
implementation session ("Implement") starts from the spec files; when every
item is checked, a "Review" session starts on its own, reviews the branch and
commits (it never pushes). The task screen shows the chain of sessions, with the
earlier ones finished and reopenable; the newest is the main one. Before each
change the outgoing session saves its notes with `/save-session`. If a handoff
fails, the Inbox shows it with "Retry"; after a restart Delilah finishes or
re-offers it. In Settings: "Saving mode by default" (new tasks) and "Save notes
before switching session" (on by default). Needs the spec files: without a
`specs/` folder there are no handoffs. Only for tasks that follow a project with a phased
workflow (see "Project settings"): turning it on elsewhere is refused. The handoffs send the
project's own implement and review commands.

**Agent model.** Delilah picks the Claude model of each task session when it starts.
In Settings, "Agent model" sets one per phase (Specify, Plan, Implement, Review):
Opus, Sonnet, Opus plan (Opus while planning, Sonnet otherwise), Haiku, or Claude's
default (no `--model`). Out of the box: Opus to specify and plan, Sonnet to
implement and review. A task can override it with "Model" in the new-task dialog
("Per Settings" follows the phases). A session keeps the model it started on, even
when resumed, so its prompt cache is not lost; a change applies to the next session
(with saving mode, each phase is one). With "Suggest a model when creating a task"
on (off by default), the dialog shows "Suggest": Delilah sizes the task from its
type, labels, description and workflow, asks Haiku to confirm, and shows the
suggestion with a reason; "Apply" sets it. Project sessions and idea conversations
always run on Claude's default.

**The task screen (spec 023).** The header has two rows. Row 1: key, a one-line title (the
full title in a tooltip), status, agent, a phase indicator "Fase · n/5" (for example
"Implementar · 3/5"), the Autopilot chip when it is on, and the **⋯** menu. Row 2: the tabs, with
the live sessions first, then Changes, PR, Files and, only while the project's preview runs,
**Preview**; Chat | Terminal | **Dividir** and the context-panel toggle stay fixed on the
right, and with many sessions the tabs scroll or fold into "▾". Nothing moves when you change tab.
- *Phases.* The indicator opens a popover with the five phases (terminada, en curso, pendiente)
  and "Abrir" or "Ver sesión" for the ones that have a session. Only **live** sessions are tabs;
  a session that ended closes its tab and stays in the popover, where "Ver sesión" opens it as a
  **read-only** tab ("Sesión terminada: solo lectura", no input). "Reabrir fase" starts a new one.
- *Dividir.* Two different sessions side by side: the chat of the current one and the terminal of
  another, chosen in "Junto a …". It needs a chat and a terminal and a window of at least
  900 px (otherwise it is disabled, with the reason in its tooltip), hides the context panel,
  and has a draggable divider (arrows, Home/End, double-click for 50/50; the width is remembered).
- *⋯ menu.* "Oficina de la tarea" (the Office is no longer a tab; it is also reached by clicking
  a floor in the global Office), "Marcar como hecha" and, for a done task, "Reabrir", plus
  "Eliminar tarea…". After "Marcar como hecha" a toast offers **Deshacer**: it reopens the task
  in the phase it had. It is not offered once the task's PR has merged.
- *Autopilot chip.* "Autopiloto · n/4" opens the trail of what it did on its own and a
  "Pausar autopiloto" button; it says when it will stop and tell you.
- *Files* show an icon per file type. *Preview* is a tab with the running preview; the ⌘K command
  "Iniciar vista previa" starts it. *Detalle* (context panel, Chat view) is a switch that shows or
  hides the tool rows of the conversation; a question from the agent is a card in the chat.

**Autopilot.** A task can run on its own up to the PR: "Autopilot" (next to "Saving
mode", which it turns on; a toggle on a running task, `--autopilot` /
`--no-autopilot` in `delilah run` and `new`, `delilah autopilot <KEY> on|off|resume`).
Only for tasks that start with the project's phased workflow (a task with the built-in prompt, a custom message or no first message is refused). The implementation starts without asking, the
review runs the project's checks, and when it reports the branch ready Delilah starts
the project's preview (if it has one) and opens a draft PR with your `gh`. A step that
stalls gets one nudge; questions that have an option marked "(Recommended)" are
answered for you. Anything else (a permission prompt in the task's session, a question without a
recommendation, a blocked review, a failure) pauses it: the header shows "Autopilot
paused" with the reason, and the Inbox offers "Resume autopilot" or "Carry on by
hand". Autopilot waits while the agent's background subagents run, and only nudges or
pauses when the agent has really stopped. In the terminal too, a task whose agent ended its turn while its sub-agents still work stays "Working", not "Waiting", until they report back, and no "is waiting for you" or "finished its turn" notification is sent meanwhile. On the idea card, the autopilot option creates the task and starts it.
Delilah pushes and opens the PR without asking again, so turn it on only where that is
what you want. It never merges on its own: only a person merges, or arms "Merge when green" (PR tab).

**Task previews.** A project can have a preview command (field in the project view;
for Delilah itself, `scripts/preview.sh`). "Start preview" in a task's header runs it in the
task's workspace, shows the URL it prints and "Stop" stops it; it also stops when the
task ends. A restart of the daemon does not bring a preview back.

**Chat view and chat mode (experimental).** Every Claude session of a task has a Chat /
Terminal switch above its tabs; the chat shows your messages, Claude's replies, tool
cards (commands, diffs, file reads; click one for its full input and result), question
cards and a text field, and queues what you write while Claude works ("Stop"
interrupts). The switch is the only view control: what you pick is remembered as the
task's view (the new task dialog's "View" sets the first one). Each session has its own
switch, so one Claude of a task can be in chat mode and another in the terminal
(`delilah runtime --session <ID> chat|terminal`).

Chat mode goes further: with the chat-mode option in the new task dialog or
`--chat` on `delilah new` / `delilah run`, the task's Claude runs without a terminal
(`claude -p` with a stream), so its text appears as it is written. Hooks still drive
the task's state, the Inbox, usage-limit pauses, saving mode, autopilot and the PR
flow. There is no terminal in that mode (`delilah attach` says so). "Terminal" in the
switch (or `delilah runtime <KEY> terminal`) restarts the agent in a terminal with
`--resume`, keeping the conversation; it is refused, with the reason next to the switch,
while the agent works or waits for you (wait, answer, or press "Stop"). A terminal
task goes the other way with the switch (or `delilah runtime <KEY> chat`). Project sessions
always run in a terminal and open in the Terminal view; their Chat | Terminal switch only
changes the view (no restart, no confirmation, kept while the screen is open). Idea
conversations open in Chat.

While Claude works the chat shows what it is doing ("Working" with a clock and the current
step), sub-agents appear as cards with their latest steps (one line each, not their whole
conversation), and background commands and sub-agents are listed in an "In the
background" strip with "Stop". The task stays "Working" until that work ends; if Claude
resumes on its own afterwards the chat says "Claude continues: background task finished".
While background work runs you can type to Claude, but the Chat / Terminal switch answers
"Background work is running: wait for it to finish or press Stop".

When a background task finishes, the chat shows one row for it: "Subagent finished" ("Subagente terminado") with
its label, duration, number of tools and tokens, or "Command finished" ("Comando
terminado") with the label and exit code; failed or stopped ones are flagged. Click the row to read the report as Markdown
(remote images load only when you click them). When Claude hands the result back to the
conversation, that report appears inside the same row. Reports are cut at 16 KB, and a
hand-back whose notification Claude Code dropped shows no metrics. Messages from other
Claude sessions ("Another Claude session sent a message…") are not shown as your
messages; a prompt that contains `<task-notification>` anywhere counts as one from an
agent, not from you.

When a chat-mode agent needs a permission it shows a permission card (also in the
Inbox) with the tool and what it will do: "Allow once", "Deny" (with an
optional reason that Claude is told) or "Always allow in this task". The last one is
remembered per task, for all its sessions (autopilot included), and only for bounded
rules: a command from a short list of safe ones (`git status`, `ls`, `cargo test`…) with
plain arguments inside the workspace (no quoting, chaining, `-exec`-style flags or paths
outside it), otherwise that exact command; the exact file for an edit; the exact host for
a web fetch. When no safe rule exists the card offers only "Allow once". Anything
else asks again.

**Playground.** A view (in the sidebar) that draws your live Claude sessions as a
building: one floor per task or project, newest on top, each with a miniature. A
floor is an office with a pixel character at a desk per session, in fixed slots, so
a character never jumps when another leaves. What the character does says what its
session does:

- *arriving*: the session is starting; *thinking*: Claude is working with no tool in flight;
- *typing* (editing or writing), *reading* (reading or searching), *terminal* (running a command), *busy* (any other tool), with a caption under the desk such as `Edit src/lib.rs`, and the monitor glows in a colour per kind of tool;
- *phone*: "Supervisando", Claude is waiting on a sub-agent it launched in the foreground (one in the background leaves it thinking);
- *waiting*: it needs you (a `?` bubble, highlighted); *paused*: the usage limit stopped it (`zzz`).

The caption is the tool plus its target, cut to 40 characters. File contents never
show and a `WebFetch` shows the host only. When Claude launches sub-agents,
**helpers** appear next to the desk, each with a role (researcher, implementer,
reviewer or generic), and walk to the lounge when they finish. A **stack of paper**
on each desk grows with the tokens the session has spent (new input and output; cache
reads and sub-agents' own spend are not counted).

Click a floor to open the task's **Oficina** (also ⋯ › "Oficina de la tarea"; it is no longer a tab). It shows the floor and, with the toggle on its
right, **Flujo**: a graph of the agents, their helpers and every tool call, with
failed calls marked, and a timeline beside it. Drag and scroll to pan and zoom, or use
the +/-/fit buttons; click a node or a timeline row to find the other. The toggle
remembers your choice. The header counts the agents waiting for you ("N esperando");
**clicking a character opens that task on the session's terminal**, where you answer.
"Abrir en ventana" moves the playground to its own window to keep it on a side
screen: closing that window really closes it, a floor opens inside it with a back
button, and a click on a character brings Delilah to the front with the task. In a
plain browser it opens a named tab instead.

With reduced motion in the system the characters stay in still poses, animations
pause while the window is hidden, and while the daemon is unreachable a
"Reconectando…" banner shows the last known state. Actions come from Claude's
hooks, so **an agent started before this update shows no actions until it is
relaunched** (it still shows thinking, waiting and paused).

**Inbox.** Everything that waits on you, from every task, most urgent first:
what an agent asks at the end of its turn (its last message, with a box to answer
it right there), a permission it needs (answered in its terminal, or with the permission card for a task in chat mode), a failed turn,
tasks ready for review, paused by the usage limit (with "Resume now") or failed.
Each item opens the task on the right tab, and questions and permissions can be
answered inline; ⌘I opens it. Every task that shows "Te espera" or "Error" has an item.
- **Counting.** The Inbox pill, the sidebar badge, the Dock and menu-bar badge and the status bar
  count **items** ("N por resolver"); the board and the status bar's "trabajando" count **tasks**.
  A task with a question and a failed CI is 2 items and 1 task. A zero is not shown.
- **Notices** (what does not block an agent: "Finished its turn" of a secondary session, a PR
  opened, paused) expire by themselves and say "caduca en N h/d" (paused 24 h, PR opened and
  turn done 2 d, others 7 d); the "Caducados" group keeps the last 7 days. Remove one with ✕
  (the toast offers "Deshacer"), or all with "Limpiar avisos" in the group header (also with
  "Deshacer"). What waits on an answer never expires.
- **Keyboard.** J/K or the arrows move through the items, Enter goes to the detail's main
  control, Esc back to the list. `A` and `D` do not answer: they arm "Permitir una vez" or
  "Denegar", and ⌘↵ confirms. After confirming, "Enviando en 5 s · Cancelar" runs before
  anything reaches the agent (nothing is sent if you cancel, close the app or the item goes away);
  once sent there is no Undo. The free-text reply box sends directly. "Permitir siempre" shows
  the rule it creates (command and scope: this task) and is disabled, with the reason, when there
  is none.
- **Resolving.** A resolved item collapses to a "Resuelto" line and the focus moves to the next
  one. With nothing left it says "Todo al día" with a link to the board.
With nothing waiting it also shows the last activity. The daemon keeps what each session waits for from its hooks,
so it survives a restart (`GET /api/v1/inbox`, `POST /api/v1/sessions/{id}/reply`).

**Toasts.** Tasks that wait for you show one grouped toast, not one per task: "{key} is waiting
for you" with "Answer" for one, "{n} tasks are waiting for you" with "View" (opens the Inbox) for
several. A task leaves the group when it stops waiting or you open its screen; closing the toast
empties it. Identical repeated toasts merge into one with "×N" (up to "×99+"). With more than one
toast they collapse into stacked cards (the newest in full plus a "+N" button); hover, focus or
click expands the stack and the button becomes "Hide notices". "Close all" shows whenever there
is more than one toast, collapsed or expanded. Timers pause while it is expanded. Toasts sit
bottom-right, above the statusbar. Info toasts last 6 s, errors without an action 12 s and the
waiting toast 8 s; a refresh does not bring it back, only a task that starts waiting does.

**Closing notifications.** Every notification in the app has an X: the toasts, the bars above
the views (now only the disconnected banner), the base-stale, setup, status, Jira and PR
notices on the task screen, and the "up to date" chip of the update pill. Usually the X only
hides it. Where there is a matching action it does that: on a toast it closes the toast, on the
"up to date" chip it dismisses it, and on a base-stale bar it does what "Discard" did. The update
panel keeps its own buttons ("Later", "Cancel", "Close"). A closed bar comes back when what it reports changes (a different status, a
new count of Jira sub-tasks, another PR problem). Closing is kept in memory only: it can reset
when you reopen the screen, and on restart. While the daemon is offline the disconnected banner has an X, but the screen stays greyed and the status
bar still shows the lost connection. Inbox cards keep their own buttons and native
notifications are not affected.

**States without colour and empty screens.** Status dots also differ in shape: a diamond is an
error, a square is paused, a ring is done or passed, a filled circle is anything else; hovering
(or VoiceOver) names the state. Until the daemon first answers, the status bar says
"Conectando…"; while it is unreachable it offers "Reintentar", and the data is fetched again
as soon as it comes back. A board with projects but no tasks offers "Nueva tarea" and "Traer de
Jira", and a project with nothing in it says "Sin tareas" in the sidebar.

**Pull requests.** Delilah uses your own `gh` (signed in as you; it stores no
token) and checks every 30 s. Every PR a task opens is tracked, one card each: those of
the task's branch (per submodule, and the parent repo itself, for a parent), several in
the same repo, those of other repos, and the ones the agent opens with `gh pr create`
(tagged "agent"; also when `gh` says the PR already exists). The task moves to Review
when it has one. "Link by URL" accepts a PR of any repo `gh` can read (outside repos show
as `host/owner/name`); "Unlink" removes one. A closed PR replaced by a newer one on the
same branch stays on screen, muted and marked "replaced", and no longer counts. The task
is archived only when every counted PR is merged, and never while the agent is mid-turn
(the next check after its turn ends does it). Before archiving, Delilah searches the
repos once more for a PR it had missed. "Ask the agent to fix it" and the retry of CI
autofix act on the PR you chose, not on the repo's first one. Pointing `DELILAH_GH_BIN` at another
binary swaps `gh` (previews use a fake one).

- **The "PR" tab** (next to Changes) shows the title, number and link, draft, open,
  merged or closed, each CI check, the review state and the comment count, the
  account `gh` uses and when it was last checked. "Update" checks at once. If `gh`
  is missing, signed out or has no access to the repo, the tab says so.
  - **Checks block:** a summary pill above the list ("Checks en verde", "N checks fallan",
    "N en curso") and, when GitHub reports more checks than Delilah reads (100), a line with
    how many are omitted. A failed GitHub Actions check has **"Reintentar"**, which re-runs
    that job (`gh run rerun --job`); other checks (external statuses, no run id) have none.
  - **"Merge when green"** (next to "Merge"): asks for confirmation, stating the PR, the method
    and that it only merges **while Delilah is open**. When armed the tab shows a banner "Se
    fusionará cuando todo esté en verde · <method>" with "Cancelar". Delilah (not GitHub)
    merges once the checks pass. Only you arm it; the agent never does. A PR with no checks
    cannot be armed (use "Merge"). The arm is tied to the commit and the `gh` account you saw
    when you armed it. It stops, and the tab says why, if the PR is closed, merged, a draft or
    has changes requested, if a new commit arrives (`head-changed`), if the `gh` account
    changes, if the method is no longer allowed, or if the merge fails (`merge-failed`, with
    an item for the problem). Failing checks leave it waiting. Arming a PR that is already
    green merges at once.
- **The PR badge** on the board cards and the sidebar shows the same state at a glance;
  for a parent with several PRs it shows the worst one.
- **Inbox items:** CI failed, changes requested and new comments on the PR, from
  anyone but you. Each opens the PR, or "Ask the agent to fix it" sends it to
  the task's agent as comments to consider (never on its own), or "Discard" it.
  They count on the Dock badge. A new failing commit raises a new item; the same one
  never twice. With CI autofix on, a failure it handles raises no notification of its own.
- **CI autofix.** Turn on "Fix CI" in the PR tab (also `--autofix` / `--no-autofix` in
  `delilah new` and `run`, and `delilah autofix <KEY> on|off`) and a red CI is sent to the
  agent without you pressing anything. A new task gets it from its project: in the project
  settings, "Fix CI automatically" is "Never", "Only on autopilot tasks" (the
  default) or "On every task" (`delilah project set <name> ci-autofix off|autopilot|always`).
  A task with it on shows a mark on its PR badge, and each PR card says "Autofix:
  watching", "Fixing CI: attempt N of 3" or "Autofix: stopped" with the reason.
  - *When it sends:* once all the head commit's checks have finished and at least one
    failed, and the agent is waiting for you (it has finished its turn; not while it works,
    waits on a permission prompt or an open question, or the task is paused by a limit).
    Otherwise it waits for that. The agent is told which checks failed (names and links
    from the PR, marked as CI data, not as your instructions), to read the logs with
    `gh run view --log-failed`, fix it, and commit and push to the same branch; not to
    force-push or open another PR. The history shows "CI autofix: attempt N of 3".
  - *Limits:* 3 attempts per PR, and a commit is sent once. A green head ends the attempt
    ("CI fixed") and gives the PR its 3 attempts back. Reviews and comments are never sent
    by themselves.
  - *When it stops:* after 3 attempts that did not fix it, when the agent ends its turn
    without pushing, or when there is no agent session to send to. You get one notification
    and an Inbox item "CI autofix stopped" with the reason; "Retry autofix" (also in the PR
    card, or `delilah autofix <KEY> retry --repo <path>`) gives the PR its attempts back and
    tries again at once. A green head clears it. Turning the toggle off, a merged or closed
    PR, archiving or deleting the task cancel it: nothing more is sent, and a turn already
    running is not interrupted.
  - *Pressing "Ask the agent to fix it"* on a CI item still works; it does not send a commit
    autofix already sent.
  - *Security:* check names and links come from GitHub and can be influenced by others
    (pull requests from forks, external status apps). The defence is that the agent is told
    they are data, and its own permission prompts. Don't run autofix with permissive or
    bypass permission modes on PRs you don't trust.
- **"Open PR"** (in the PR tab, once the branch has commits, and while some repo of the task has no open PR) shows a title and
  description to edit (the Jira link and the commit subjects), "Draft", and for a
  parent a "Submodule" picker, on the first free submodule with commits. It pushes the branch and opens the PR against the
  default branch; if anything fails, nothing is linked and the error is shown.
- **"Merge"** (PR tab) merges an open, non-draft PR whose checks passed, with the
  method the repository allows (the tab shows the method and what will happen) and only
  while `gh` is still the account the tab showed. Each check shows its time and the review
  comments their file and line. The task is then archived as below; Delilah merges only when you press
  "Merge" or arm "Merge when green", never on its own.
- **"Update branch"** appears under the task header as "main moved N commits ahead" when the
  base moved on: it merges the base into the branch (never a rebase), refuses with a
  reason if the workspace has tracked changes or the merge conflicts (then the branch is
  left as it was), and clears the "Branch may be behind" notice.
- **Archive on merge.** When all of a task's PRs are merged, Delilah marks it done and
  archives it without asking: back to your previous branches in checkout mode, the
  worktree removed otherwise, and the local task branches deleted (never the parent's
  and never on GitHub). Every repo counts, also one without a PR: if any has uncommitted changes or
  commits the PR does not contain (or, without a PR, unpushed ones), or cannot be
  fetched, nothing is removed and the Inbox says why, with "Archive anyway". A PR
  closed without merging only notifies. You get one notification per merge, "merged and archived" or "merged, not archived". If branches are left, the Inbox lists them (also once the task is
  archived) and archiving by hand finishes it.

**Questions with options.** When the agent asks with Claude Code's
`AskUserQuestion` (as the `feature` workflow does), Delilah shows the question and
its options in the Inbox and on the session's tab: one click answers, as if
chosen in the terminal, and the agent goes on. Several questions or multiple choice
send with "Answer"; you can also type your own answer, or "Answer in the
terminal" to answer there. It works through a `PreToolUse` hook in the session's
settings that waits (up to a day) for the answer. If the daemon is away, the
question simply shows in the terminal.

**macOS.** The Dock icon counts what blocks an agent. While you are in another
app, each new item of the Inbox is a notification with the agent's own words
(and a task resuming after the usage limit is one too). Coming back to Delilah
within 10 minutes (e.g. from the Dock icon) opens that item on its tab. Clicking
the notification itself does not bring Delilah forward: Tauri's notifications
report no clicks on desktop, and in development builds they are even sent as
Terminal. While the app is open the daemon stays quiet; when it is closed, the
daemon notifies as before.

**Menu bar icon.** While the app is open, Delilah also sits in the menu bar: an
empty ring when nothing is going on, a ring with a dot while an agent works, and a
filled disc with the Dock's count beside it when something waits on you.

A click on it opens a panel under the icon. At the top, three counters: what waits on
you, what is working and what is paused. Up to three permissions and questions with
options show as the same cards as the Inbox, so you can allow, deny or pick an answer
right there. Below come the rest of what waits on you, the tasks working (with their
phase bars), the ones paused by the usage limit (with the time they come back) and the
Claude usage bars. Clicking a line, or the open icon at the top, brings Delilah forward
on it. The panel hides when you click elsewhere or press Esc.

When a permission or a question with options arrives while you are in another app, the
panel comes down by itself (besides the notification). It does not take the keyboard
from what you are typing in; one click on it answers. Left alone it goes back after 45
seconds, and as soon as its last card is answered elsewhere. To stop it popping up,
untick "Pop up when a permission or question arrives" at the bottom of the panel.

A right click shows the menu instead. It
lists "Waiting on you", "Working" (with the phase) and "Paused by the usage limit"
(with the time it comes back), up to 8 lines each; clicking a line brings Delilah
forward on that item or task. "Open Delilah" and "Quit Delilah" close the menu. The
icon goes away with the app (⌘Q).

**Projects.** The sidebar groups everything by project, as in Orca: the project,
its sessions, then its tasks by urgency. A project's screen works like a task's,
but on your own checkout: "Ask Claude" (or "+" on the project) starts
Claude in a terminal (the header switch shows the chat of the same session), in **read-only** mode (`--permission-mode plan`). It reads, searches and
explains, but does not edit, and nothing is created. "Permitir cambios en esta
session" restarts it in normal mode on the same conversation. "Turn into a task" turns
that Claude into a free task's primary session, keeping its conversation: the task
works in your checkout, the folder the conversation belongs to. A project session can
also propose tasks (see "New task with Claude" below).

**Project settings.** In Projects, "Settings" on a project opens its settings.
They are personal to your Delilah (stored by the daemon, nothing is written in the
repo) and the same ones can be edited with `delilah project show|set|unset`.
Whatever is not set keeps its default, which `show` marks.

- **Workflow** ("Flujo de trabajo"): what Delilah sends the agent on its own. Two shapes:
  - *Single*, one start for every task: "Prompt integrado" (the default: a plain message
    with the ticket and title, e.g. "Work on the task PROJ-12: Retry payments.", plus the
    notes pointer; no skill, no slash command), "Mensaje propio" (a command or message
    you write) or "Nada" (the agent opens with no first message and the task waits for
    you).
  - *Phased*, three commands: plan (the first message), implement (sent when the plan is
    done) and review (sent when the implementation is). Only a phased workflow offers saving
    mode and autopilot, and its hand-offs (including autopilot's) send these commands.
    All three must be filled in.

  The "Preset" menu fills the fields in one click: *Prompt integrado*, *Nada*, *Spec Kit
  (`/feature`)* (`/feature {task}`, `/orchestrate {spec_dir}` and a review message; what
  Delilah always sent before, and what projects that existed already were migrated to; the
  review text is in Spanish unless the language is English) and *Spec Kit (oficial)*
  (`/speckit-specify {title}`, `/speckit-implement`, a review message). The official
  preset has a limit: with saving mode the plan session must stop once `tasks.md` exists,
  but `/speckit-specify` alone stops after `spec.md`, so extend your plan command to run
  specify, plan and tasks (the old dotted commands are edited by hand too).
  Each command field has a list of the skills and slash commands found for the project (the
  project's `.claude`, yours in `~/.claude`, and enabled plugins' as `plugin:name`, with
  their descriptions and where each comes from; `CLAUDE_CONFIG_DIR` is ignored on purpose
  and symlinked skills are skipped, as is a project `.claude` folder that links elsewhere;
  a folded multi-line `description` is shown on one line), or type any text. A command naming a skill that is
  not found shows a warning but can be saved. Placeholders: `{ticket}` (the key),
  `{title}`, `{task}` (the title for a free task, the key otherwise: so
  `/feature {task}` on a free task starts `/feature <title>`) and `{spec_dir}` (the task's
  spec folder; only in the implement command). Write `{{` and `}}` for literal braces. A blank
  command, an unknown placeholder or a lone brace is refused next to the field. A new
  project has no workflow of its own and uses the built-in prompt. The `workflow` string of
  `delilah project add --workflow` is deprecated and ignored (it warns).
- **Where it works** (workspace mode): "In my folder" (checkout) or "Isolated copy" (worktree), for new tasks. Unset by
  default, and then tasks run in your checkout. A task started
  without saying where follows it (CLI, ideas, the autopilot idea option); the
  new task form preselects it, and a
  backlog task keeps the choice you saved on it. `delilah project show` prints
  `checkout (default)` when unset. Before this redesign an unset setting meant a
  worktree for everything but the form: scripts that relied on it now get the checkout
  (with its clean-folder rule) unless they pass `--worktree`.
  `--checkout` / `--worktree` on `delilah new` and `delilah run` override it.
- **Branch template** (branch, optional): empty by default, and then Delilah proposes a
  descriptive name for each task (`feature/PROJ-12-retry-payments`). With a template,
  e.g. `fix/{ticket}-{slug}`, the template decides the format: `{ticket}` is the key
  and `{slug}` is Claude's short proposal (the title made safe for a branch name if
  Claude fails: lower case, no accents, hyphens, at most 40 characters). If the slug
  comes out empty the `/`, `-`, `_` and `.` around it are dropped. The "Branch" field of
  the new task form shows the branch the task will get and you can edit it; what you
  type wins over the template. `delilah project unset <name> branch` goes back to the
  proposal.
- **Shared files**: files or folders of the checkout that a **worktree**
  needs but git does not carry (`.env`, `node_modules`). Each is copied or linked
  (a symlink to the original); "Automatic" links folders and copies files. What
  already exists in the worktree is left alone, and a missing source or an unsafe
  path (outside the project, or inside `.git`) is skipped and noted in the task's
  `workspace.log` without stopping the task.
- **Setup command**: a command (e.g. `npm ci`) that runs once in a
  new worktree, after the shared entries and before the agent starts. It runs in
  your login shell with a 10 minute limit, as a read-only "Setup" tab of the task
  with its full output (also in `tasks/<KEY>/`). If it succeeds the agent starts.
  If it fails, times out or is cancelled, the task stops as `setup-failed` with the
  end of the output, and offers "Retry setup", "Start without setup" and "Cancel setup" (a
  running setup can be cancelled too; the whole process group is stopped). The same
  from the terminal: `delilah setup retry|skip|cancel <KEY>`. If the daemon restarts
  during a setup, the task shows it as interrupted and can be retried. A failed
  setup task can be archived. The failure banner shows the command ("Copy command"), the
  exit code or "Timed out" / "Cancelled", the duration, the end of the
  output, "Open the full log" and "Open a terminal here". Checkout tasks do not run the setup.
- **Always / never included submodules** (parents): "always" ones are added to
  every run; "never" ones are not offered in the new task form's picker. A rule
  that names a submodule that no longer exists is rejected with an error pointing
  at the settings.

Errors in the form appear next to the field (and as `field: message` in the CLI).

**New tasks.** From a Jira ticket or **free** (no ticket: Delilah names it `LIBRE-n`
and starts it with the project's workflow, e.g. `/feature <what you want to do>` on the
`/feature` preset or the built-in prompt otherwise). The agent works either **in my
folder** (default: a branch in your folder, or in the chosen submodules of a
parent; one task at a time, with the checkout clean; archiving goes back to the
branch you were on and keeps the task's branch; files left uncommitted stay in your
folder and never block it) or **in an isolated copy** (a worktree)
(several tasks in parallel without touching your folder).
The task's branch starts from `origin`'s default branch as Delilah has just fetched it
(for a parent, each chosen submodule from its own), not from what your folder had
checked out; your local `main` is not touched. A name that is already taken gets `-2`
(see below), so the task never lands on an old branch. A free task that starts without
a branch (see below) starts its worktree there too, so the branch it gets later starts
fresh; in your checkout it starts from where your folder is. If the fetch fails (offline, no access) the task starts anyway from the
last known state and warns "Branch may be behind": an item in the Inbox and a
banner on the task screen, with "Discard". It never blocks the task, and archiving
clears it.

**The start of one task.** The new-task form and the backlog task screen show what the
task will send first ("Al empezar"): "El del proyecto" (the default; saving mode and
autopilot are offered only when it is a phased workflow), "Mensaje propio" (another skill or
message for this task, chosen from the same list as in the project settings, with the same
placeholders) or "Nada". A custom message must not be blank (Start and Save are disabled
until it has text). A backlog task keeps its choice: starting it later runs it even if the
project's workflow changed in between; "El del proyecto" follows the project's workflow at
that moment. A Jira task started with the built-in prompt or a phased plan command also gets
where its ticket was saved; a message you wrote is sent as written (plus the notes). From the terminal, `--no-prompt` (same as `--workflow none`) starts with no first
message and `--prompt <text>` gives the task's own message; `--workflow` accepts
`project`, `prompt`, `none` or `feature` (an alias of `project`). A request prompt
(`delilah run --prompt`, `prompt` in `POST /runs`) is a template like the settings'
commands: `{title}`, `{ticket}` and `{task}` expand, and an unknown placeholder or a lone
brace is refused with 422. **This changed:** before, the text was sent as typed, so a
literal `{` or `}` must now be doubled (`{{` `}}`).

**Finished tasks.** "Mark as done" offers "Undo" for a moment; later, "Reopen"
(or `delilah reopen`) brings a done task back while its workspace still exists. The board's
"Done" cards show the PR chip (#n and its state) and the finish date. Jira tickets show
their sub-tasks (with the count done) under the parent.

**The task's branch.** Delilah names it from the title: Claude proposes a short name
and the branch is `feature/<short-name>`, or `feature/<KEY>-<short-name>` for a Jira
ticket (a free task's `LIBRE-n` is left out). If Claude does not answer in time, the
name comes from the title, and failing that from the key. The start dialog has a
"Branch" field that fills in the proposal about a second after you stop typing the
title; type your own name there and it is kept, or empty it to let Delilah choose.
A name already used (as a local branch or on a remote, in any repo of the task) gets
`-2`, `-3`…: a branch is never reused. `delilah run --branch <name>` is cleaned up
the same way (`feature/` added once, spaces and accents turned into `-`/letters). The
branch shows on the task's screen and stays the same for the whole task. The one
exception is a free task with no branch typed in a project without a template: see
the next paragraph.

**Branch and name from the analysis.** A free task started with no branch typed and in a
project without a branch template starts without a branch of its own
(in a worktree, detached at your project's HEAD; in your checkout, nothing is
switched). Once the agent writes the spec, the task takes the spec's title (the task
screen shows "Before: ..." with "Restore", and you can edit the title in place at any
time) and a branch named like the spec folder (`005-my-feature`), also in the chosen
submodules of a parent. If the agent edits code or commits before that, Delilah makes
the branch first. If it cannot, the Inbox shows it with "Retry". Without a
branch, "Open PR" is refused. A typed branch, a project's template, and Jira tasks follow the paragraph above
(and keep the ticket's title).

**New task with Claude.** Third option in the "New task" dialog, next to Jira
and Free (after choosing the project), and on the project's screen and its "+".
Instead of a form you tell Claude your idea in a conversation view, without a
terminal: its replies, its questions as cards (like the Inbox's) and a text field.
You can write while it works (the message waits for the end of its turn) or press
"Stop". Claude reads the code (read-only, it cannot edit) and ends with a
`New task` card with a title and a brief (the idea, a summary, affected areas and
open questions). "Create" puts the task in the project's **backlog** with that brief as
its notes, and its history says "Created from the conversation «name»"; you review or
edit it and start it as any other. The conversation stays open and keeps its history,
also after restarting Delilah. Project sessions ("Ask Claude") can create
tasks the same way; a task's own sessions cannot. In the sidebar a project's ideas
appear as one "Ideas" row (with their count, highlighted when one is waiting for you)
that opens the waiting idea, else the last one shown, else the newest; on the project's
screen each idea is a tab.

**A task's screen.** As in Orca, a task opens with tabs in the middle and the
project tree on the right (⌘B shows or hides it). The tabs are the task itself
(status, actions, spec, history), its sessions, Changes when opened, and files.
Each task remembers its tabs when you switch tasks or reload the app. ⌘P finds a
file by part of its name (the workspace's files as git sees them, submodules
included) and opens it in a tab.

**Resizing the tree, dialogs and ⌘K.** The project tree's edge is a handle: drag it,
or focus it and press ←/→ (16 px per press, 48 with Shift) and Home/End for the
smallest and largest width; double-click resets it. Delilah remembers the width.
Dialogs keep Tab inside them and give focus back to what opened them when they close.
The list in the sidebar and the Inbox keep the keyboard focus when they refresh.

⌘K opens the command palette: type to filter commands and tasks (tasks read
«KEY · title»), ↑/↓ move, Enter runs, Esc closes. With nothing typed it shows 5
commands and the 4 latest tasks; it never shows more than 9. It also works while the
terminal has focus. ⌘P stays the file finder.

- **Sessions** are tabs with their live terminal: the primary Claude, extra Claudes
  and shells. "+ Claude" and "+ Terminal" in the task, or ⌘⇧T and ⌘T, start one
  as a new tab. ⌘W closes the active tab: a terminal closes at once, a working
  Claude asks first, and the primary one never closes (it ends with the task). A
  stopped session offers "Reopen". ⌃Tab and ⌃⇧Tab move between tabs. In saving
  mode each phase's session is named after its phase ("Spec y plan",
  "Implementación", "Revisión"), also once it is no longer the current one; outside
  saving mode the primary reads "Claude principal".
- **Changes** lists what the branch changed in each repo of the workspace (each
  submodule of a parent), with line counts and the diff of each file. It compares
  against where the branch started (its merge-base with `origin/HEAD`, or `main`), so
  commits, uncommitted edits and new files all count. Arrow keys or j/k move through
  the files. When every item of `tasks.md` is checked, the task offers to review the
  changes or start a "Review" session with Claude. ⌘S saves a file, ⌘F searches.
  **Line comments:** each diff line has a comment button; the comments are drafts (kept in
  the browser) shown in a review bar with their count. "Send" gives them all to the task's
  agent as the person's review comments (1 to 50, 2000 bytes each; two batches if too large);
  with no session or a paused agent the drafts stay and the message says why. They go to the
  agent only, never to GitHub.
- **The tree** marks the branch's changes. **Files** open in CodeMirror 6, with the
  language picked from the file name. The agent works on the same files, so an open
  file reloads by itself when it changes on disk. If you had unsaved edits, the
  editor asks which version to keep rather than overwrite either one. Files above
  1 MB and binaries are not editable. Paths are confined to the workspace, symlinks
  included.
- **Markdown** files (`.md`, `.markdown`) switch between the source and a rendered
  preview with the button over the editor or ⌘⇧V; the preview shows unsaved edits and
  each tab keeps its mode. Specs, Inbox messages and Jira descriptions render the
  same way (GitHub-flavoured: tables, task lists, quotes, links, `https:` images),
  keeping their single line breaks. HTML in the text shows as text. Web links open in
  the browser. In a workspace file, relative links open the file in a tab and relative
  images load from the workspace; in tickets and Inbox messages a remote image waits
  for a click, so viewing them tells no third party.

**Live updates.** The app does not poll. The daemon announces what changed on
`GET /api/v1/events` (a WebSocket sending topics like `{"type":"inbox"}`) and the
app fetches only that again, so a question reaches the Inbox in well under a
second. If the connection drops (the daemon restarts or updates), the app
reconnects by itself and fetches everything again. A full refresh every 30 s
stays as a safety net.

**Agent permissions.** Settings › Agent permissions chooses how Claude decides what needs
your approval, for task and project sessions in both the terminal and chat mode: "Auto"
(the default) lets Claude's auto mode handle routine work, so it stops asking for every
command; "Claude's default" launches Claude with no mode flag. It applies to sessions you
start or reopen from then on; running ones are not restarted. Idea conversations and
read-only sessions keep their own modes. If Claude refuses the mode at start, the error
says to try "Claude's default" (checked with Claude's "invalid mode" error; the wording for
an account without auto mode has not been seen yet). Actions auto mode still escalates show
as permission cards in chat mode.

**Language.** Spanish or English, picked in Settings › Language (Automatic follows the Mac: Spanish if the Mac is in Spanish, English for any other language). It
covers the interface, the Mac menu (from the next time the app opens), the
notifications, and what Delilah writes to Claude (the message after a usage
limit, the review prompt, the ticket handed over), so the agent answers in that
language too. Texts are written in Spanish in the components, wrapped in `t()`;
the English ones are in `app/src/i18n/en/<Component>.ts` (Automatic gives English unless the Mac is in Spanish). In development the console warns of
any text without a translation.

**Help.** Help › View logs (⌘⇧L) shows the daemon's last lines live, to see what is
going on while testing.

## Phone access (Tailscale)

The phone reaches the daemon over your own Tailscale network; nothing is opened to the internet.

1. Install Tailscale on the Mac and on the phone and sign in to the same tailnet.
2. In Settings › General › "Mobile access", type the Mac's tailnet name (`machine.tailnet.ts.net`) and turn the switch on. The daemon then serves the phone app at `/m/`.
3. Run the command shown there in a terminal on the Mac (`tailscale serve --bg <port>`), or press "Copy" first. It publishes the daemon to the tailnet over HTTPS.
4. In Settings › General › "Devices", press "Pair a phone", then scan the QR with the phone's camera or open `https://<tailnet name>/m/` and type the 6-digit code. The code lapses after five minutes.
5. To remove a phone, press "Revoke" next to it: its next call is refused and it has to be paired again.

The panel also shows when the last remote request arrived. With the switch off, `/m/` answers 404. If the phone app was not built (`npm --prefix app run build:mobile`), `/m/` answers 503; the release bundle ships it.

### The phone app (`/m/`)

Open `https://<tailnet name>/m/` and pair; then "Add to Home Screen" so Delilah opens like an app (notices need that on iPhone). The phone shows Spanish or English depending on the phone's language. A bar at the top says "Connected" or "Offline · last seen at …"; while offline, or when what you see may be old, the buttons that act are disabled. Bottom navigation: Inbox, Tasks, New, More.

- **Inbox ("Bandeja").** The same cards as the desktop Inbox. "Waiting" (default) holds what blocks an agent: permission requests (Approve / Deny), questions (tap an option, or write your own answer; several questions or multiple choice end with "Send") and plans (Approve plan / Ask for changes). "All" also shows finished work and notices, which you open or dismiss. A card you answer leaves "Waiting" and stays in "All" as a result line; one answered on the desktop disappears. "Stop all" (shown only when agents are working) asks for confirmation and stops every working Claude session at its current turn; what is queued stays. "+ Idea" saves a quick idea to a project's backlog. While you were away, a "While you were away" card sums up what arrived since the last time you pressed "Got it".
- **Tasks and a task.** A list of tasks with a phase filter, subtasks nested, and live state; tapping "Move" changes a task's phase (after a confirmation). A task has four tabs: *Conversation* (the chat, with a box to write to the agent; Markdown is shown safely, with no HTML or images), *Changes* (files and diff), *History* (events, loaded in pages) and *Details* (PR and CI, Jira ticket, stop the agent, mark done or reopen, resume the autopilot). A *Terminal* tab shows read-only output when the agent runs in a terminal; nothing you type reaches it.
- **New.** Start a task from the phone: project, base branch (the default one first), a title or prompt, templates saved per project (Settings › project), and images from the camera or library. "Review and start" shows what will run; "Save to backlog" keeps it for later.
- **More.** The Mac (awake or may sleep, "Keep awake", usage bars with the 80 % mark), links to Notices and Face ID, and what stays desktop-only: the interactive terminal, editing settings and projects, deleting or archiving tasks, opening pull requests.
- **Notices ("Avisos").** "Turn on notices" asks the phone for permission and subscribes it to web push. Choose what to be told (permissions, questions, plans, finished, failures), quiet hours (the Mac's local time), "Send a test" and "Turn off notices". A notice carries the task key, never its content, and tapping it opens that card in the Inbox. The app icon shows how many cards wait. It needs the home-screen app over HTTPS.
- **Face ID.** More › Face ID › "Lock with Face ID" creates a passkey on the phone; from then on the app asks for it on opening and when you come back to it. It only locks the screen of the app: it does **not** protect the access token, so anyone who gets into the phone's browser storage still holds the token (revoke the phone if it is lost). If the Mac turns mobile access off, or loses the passkey, the lock is dropped instead of leaving the phone stuck.
- **Pairing a phone.** Settings › General › Devices › "Pair a phone" shows a QR and a 6-digit code (five minutes, five wrong tries). The QR opens the app with the secret in the address, which is removed from it right after use; you then only name the phone. The phone stays signed in for 30 days from its last use. The list shows each phone with its last activity and a "Revoke" button.
- **The mobile switch.** Settings › General › "Mobile access": the tailnet name, the on/off switch, the `tailscale serve` command and when the last remote request came. Off means a phone gets 403 and `/m/` answers 404.

What a paired phone can do: read everything, answer permissions and questions (which includes approving what an agent asks to run, and sending it messages), start tasks and stop agents. It cannot change settings or projects, delete or archive tasks, open pull requests or see the devices list (403).

## Parent tasks and subtasks

For a feature split into several pieces that land together, Delilah supports the
*integration branch* pattern: a **parent task** owns a branch, its **subtasks** are normal
tasks that branch from it and open their PRs into it, and the parent task's own PR takes the
whole thing to the default branch. (This has nothing to do with a "parent" project, a repo with
submodules.)

- **Create.** "New task" offers a kind: normal or parent task. A parent task has no agent,
  workflow or autopilot, and starts in the backlog. A subtask is created from the parent task's
  screen ("New subtask") or with `delilah new --parent KEY`; it takes the parent's project.
- **Start.** Starting the parent task makes its worktree and pushes its branch to `origin`; it
  stays *Running* and shows "N/M subtasks merged" instead of an agent. Subtasks cannot start
  before that (`parent-task-not-started`); they branch from `origin/<parent branch>`, in
  parallel. If the remote branch is gone, "Push branch again" on the parent task puts it back.
- **Subtask PRs.** They target the parent task's branch and merge by squash by default.
  "main moved ahead" becomes "N commits behind" the parent task's branch, and **Update branch**
  merges it in (a merge, never a rebase). When a subtask PR merges, the subtask is archived
  and the parent task's progress moves.
- **Parent task PR.** "Open PR" on the parent task opens it as a **draft** (if the branch has
  no commits, the app offers an empty commit). When every subtask is merged, the Inbox and the
  PR tab suggest **Mark ready** (`gh pr ready`). It merges with the project's "Parent task
  merge method" (Project settings; default merge commit).
- **Progress.** Counted live from the subtasks: a subtask archived without merging is dropped
  and no longer counts. The sidebar nests subtasks under their parent, with an N/M badge.
- **Archive and delete.** A parent task with live subtasks cannot be archived or deleted, not
  even with force; the message names them. If its PR merges first, it stays Done and the
  Inbox says it was not archived.
- **The parent task screen.** It has no agent, phases or Autopilot. Its first tab is
  **Subtasks**: how many are merged, the branch, the list, and the actions "New subtask",
  "Open PR (draft)" and "Mark PR as ready" (disabled until every subtask is merged). The "⋯"
  menu offers done/reopen, copy branch name, archive and delete.
- **A subtask's screen** is the normal task screen, with "↳ PARENT" in the header to go to its
  parent task. Its PR tab says how far it is from the parent branch.
- **On the board**, a subtask card shows "↳ n" (the parent task) and a parent task card shows
  "Parent task · N/M merged".
- **Convert, attach, detach.** On a backlog task, "Make parent task", "Attach to parent task…"
  and, on a subtask, "Detach from KEY". On a started task, "⋯" › "Make parent task" converts it
  (a running task keeps its workspace); attach and detach show as disabled, since they only work
  on a task that never started (`already-started`). A detached subtask goes back to the backlog
  as a normal task; if it came from Jira, the next import leaves it out until you attach it back.
- **From Jira.** A ticket's Jira sub-tasks can become subtasks; see [Jira](#jira).
- **Not supported.** A subtask based on another subtask (stacked PRs) and more than two levels.

## Jira

Until it is connected the Jira view says so above the form, and the import dialog offers
"Conectar Jira". If the view cannot load, it shows the error with "Reintentar".

Connect it from the app's Jira view: Jira Cloud (email + API token),
Server/Data Center (personal access token) or built-in sample data. The token is
kept in the macOS Keychain. "Analyse with Claude" opens a new task prefilled from
the ticket; for parent projects, "Suggest with Claude" runs a quick read-only
Claude pass (haiku) that picks the submodules and says why. The agent gets the
ticket as `~/.delilah/tasks/<KEY>/ticket.md`.

**Sub-tasks as subtasks.** A ticket with Jira sub-tasks shows "Create parent task" in the
Jira view. The dialog lists the sub-tasks and asks for a project; confirming creates the
parent task for the ticket and a subtask for each ticked sub-task (the ticket's key is the
task's key, so there is no other link). Which rows start ticked:

- Ticked: not done, and assigned to you or to nobody.
- Unticked: done, or assigned to someone else (you can tick them).
- Not offered: a sub-task whose task cannot be reused (shown as a conflict with the reason).

Tasks that already exist are reused, not duplicated. If the ticket already has a task, it is
**converted** into the parent task (it keeps its status; refused with a reason if it has an
open PR or a running session, or is archived or already a subtask). If a sub-task already has
a backlog task in the same project, it is **attached** to the parent task; one that started,
belongs to another project, or is already someone's subtask is left out and the dialog says
why.

On a parent task whose ticket has new sub-tasks, the subtask list shows a banner ("N new
sub-tasks in Jira") that opens the same dialog. The preview is pulled when the screen opens
(and after the dialog); nothing polls Jira in the background. A row can be **skipped**
("Skip"): it is not offered again, appears under "Skipped (n)" and has "Undo". Each linked
subtask shows its Jira status, and "not in Jira any more" when it was moved or deleted there
(the subtask is left alone). Without a Jira connection the list stays quiet, with a note.

The sync is one way: nothing is ever written to Jira, and a renamed Jira sub-task does not
rename the subtask.

From the CLI, `delilah jira import KEY` prints the preview (parent action, and per sub-task
its status, assignee, action and a `*` for the ticked ones) and writes nothing. To write:
`--defaults` (the ticked ones) or `--add K1,K2` (exactly those), `--project P` (needed when
the parent task is created), `--skip K1,K2` and `--unskip K1,K2`. It prints what was created,
attached and left out, and exits 1 on a refusal.

## Sessions

A task's workspace can hold several sessions: its primary Claude
(whose turns drive the task's status), extra Claude sessions (e.g. "Review
changes", to review the branch) and plain terminals with your login shell. A usage
limit hit by any of them pauses the task; after the reset the primary and the
paused ones carry on. A session that stopped (the daemon restarted, the process
ended) can be reopened: Claude picks its conversation back up with `--resume`.

### The agent of each task

Each task says which agent runs it: a small glyph on its sidebar row (`✳` for Claude), the name beside
the status in the task header, in each Inbox item, and as the "Agente" line of the new-task dialog (a
choice when more than one agent is available; Claude otherwise). The status bar shows the subscription
usage of each agent that reports it; with more than two they fold into "Uso de N agentes", a list that
opens on click and closes with Escape.

## Resource usage

Delilah adds little on top of the agents themselves: a small Rust daemon and a Tauri
window that uses the system WebKit, with no bundled Chromium. Measured on 2026-10-23 on
an M4 Pro (12 cores, 24 GB, macOS 26.3.1) with Claude Code 2.1.292. RSS and CPU come
from `ps`, sampled every 5 s and summed over each process tree (100% CPU = one core).
The script is [scripts/sample-resources.py](../scripts/sample-resources.py).

**Delilah with 12 agents running** (2 min, app window open, live updates flowing):

| Process | Processes | RSS avg | RSS max | CPU avg | CPU p95 |
|---|---:|---:|---:|---:|---:|
| `delilahd` (daemon) | 1 | 18 MB | 23 MB | 1.1% | 1.8% |
| `delilah-app` + its WebKit processes | 4 | 177 MB | 278 MB | 8.0% | 16.2% |
| **Delilah's own overhead** | 5 | **~195 MB** | | **~9%** | |
| The 12 agents (Claude Code + MCP servers, builds, tools) | 111 | 2.55 GB | 3.2 GB | 54% | 104% |

The agents account for over 90% of the memory, about 210 MB each. That is the same
`claude` binary every client runs, so what changes from one client to another is the
shell around it.

**Other clients' shells**, each opened on this repo and sampled for 60 s:

| Client | Engine | RSS avg | CPU avg | App size | Measured |
|---|---|---:|---:|---:|---|
| **Delilah** (daemon + app) | Rust + system WebKit | **~195 MB** | **~9%** | **26 MB** | with 12 agents running |
| Zed | Rust, native GPU UI | 180 MB | 1.6% | 175 MB | idle, no agent session |
| Orca 1.4 | Electron | ~600 MB | 1.9% | 642 MB | idle (a restored `claude` left out) |
| Claude desktop | Electron | 829 MB | 35% | 615 MB | with 4 Claude Code sessions |
| VS Code | Electron | 914 MB | 12% | 1.4 GB | idle, no Claude extension |
| Cursor | Electron | 1.29 GB | 64% | 1.0 GB | idle; indexing just after opening |

Delilah was measured under load and the others mostly idle, so this is unfavourable
to Delilah. Only Zed is in the same range, and Zed is an editor, not an orchestrator. In
Zed and VS Code an agent session adds its adapter or extension on top. Orca keeps a
background daemon (~22 MB) after you quit it, as `delilahd` does.

**Disk.** Most of the disk goes to the workspaces, not to Delilah: each task is a full
worktree with its own build output. With six Rust workspaces `~/.delilah` took 32 GB,
almost all of it `target/` dirs (4.7 to 17 GB each). Task files take 147 MB and the
database under 5 MB. Any client that isolates tasks in worktrees pays this cost;
archiving a finished task (`delilah archive`) removes its workspace and frees it.

## Building from source

Delilah is not signed, so the simplest way is to build it on the Mac that will use
it. Needs Xcode Command Line Tools (`xcode-select --install`), Rust (rustup), Node
22+, git and Claude Code logged in.

```bash
git clone https://github.com/FranPerezFolgado/delilah.git && cd delilah/app
npm install
npm run dist   # tauri build, with a .dmg that needs no Finder automation
# Install it
cp -R src-tauri/target/release/bundle/macos/Delilah.app /Applications/
open /Applications/Delilah.app
```

The `.dmg` in `src-tauri/target/release/bundle/dmg/` also works on another Apple
Silicon Mac. Copied over (AirDrop, a download), macOS will say the app is damaged
or from an unidentified developer, because it is not signed or notarized. Once it
is in /Applications, clear the quarantine flag:

```bash
xattr -dr com.apple.quarantine /Applications/Delilah.app
```

State lives in `~/.delilah` (database, workspaces, task files) and the Jira token
in the Keychain. To remove it, see [Uninstall](#uninstall).

## Uninstall

1. Stop the daemon from the app menu (Delilah → Stop the daemon), then quit the app (⌘Q).
2. Delete the app: `/Applications/Delilah.app`.
3. Delete the daemon's LaunchAgent: `~/Library/LaunchAgents/dev.delilah.daemon.plist`.
4. Optional: delete `~/.delilah` (database, workspaces, task files, backups). This
   discards your tasks and their workspaces; skip it if you may reinstall later.
   The Jira token lives in the Keychain and can be removed there.

## Updates

Delilah updates itself from the versions published on GitHub. A pill in the statusbar
("Delilah X.Y.Z available") opens a panel that says a new version is available and how many open sessions (terminals included) a restart would
interrupt. It never installs without your confirmation: "Update now" installs right
away, "Later" hides that version until the next manual check or the next launch, and
"When they finish" waits until no session is left open. It checks 10 s after launch
and every 6 h; you can also check from the menu (Check for updates…) and from
Settings › Updates ("Check now"). Development builds (`tauri dev`, previews) do not
update. Before migrating after a version change, a copy of the database is saved in
`~/.delilah/backups/`. How to publish a version: [development.md](development.md#releasing).
