# Spike: Antigravity CLI (`agy`) headless (2026-11-26)

`agy` **1.5.18** (`agy --version`), macOS, run from throwaway folders outside the repo with
`--sandbox`, trivial prompts and a hard kill on every probe. Login probes used an empty
`HOME`. Planning probe (events, resume, `--mode plan`, first sandbox test) is in
[research.md](../../../specs/016-agent-providers/research.md) Part 1.

**Limit of this spike.** On the machine of this run the real profile had no usable login
(`agy` log: `Auth mode is unspecified`, `error getting token source: You are not logged
into Antigravity`), so no probe could get a model answer. Everything that needs a model
turn (the shape of `structured_output`, tool-level effects of deny rules, a multi-turn
long-lived process) is marked **not observed** and is resolved by documentation or by a
design that does not depend on it. Nothing below is invented: each item says whether it
was observed, read from agy's own embedded docs or changelog (`agy changelog`, `strings`
on the binary), or constructed.

## Summary

| | Question | Answer |
|---|---|---|
| (a) | Events | Observed in the planning probe; new: a `command_result` event for read-only slash commands |
| (b) | Long-lived process | Input format found and accepted; multi-turn **not observed** (no model). Stay with one process per turn (D3) |
| (c) | Deny / limit tools | `permissionOverrides` is **not** a settings key (it is a hook output field). Deny rules: `--settings '{"permissions":{"deny":[…]}}'` (observed to load) and a `PreToolUse` hook in `<worktree>/.agents/hooks.json`. Whether they stop a `run_command` is **not observed** |
| (d) | Not logged in / quota | Logged out: observed, exit 1, `status:"ERROR"`. Quota: constructed from the changelog text (see below) |
| (e) | SIGINT / SIGTERM | Observed: partial `result` with `status:"ERROR"`, `error:"interrupted"`, exit 1; conversation id survives |
| (f) | `--json-schema` | The schema is echoed in `init.json_schema`; where the answer lands is **not observed** |
| (g) | Slash commands / skills | Expanded in print mode; observed; where agy looks and what `--disable-slash-commands` does |
| | Models / effort | Listed below |

## (d) Not logged in: observed

`env -i HOME=<empty dir> agy -p "say hi" --output-format stream-json --sandbox`, stdin
closed (`</dev/null`):

- stderr: `Authentication required. Please visit the URL to log in:` plus a Google OAuth
  URL, then `Waiting for authentication (timeout 60s)...`, `Or, paste the authorization
  code here and press Enter:`, and after 60 s `Error: authentication timed out.` and
  `error: authentication failed or timed out`.
- stdout: **no `init` event**, one line only:
  `{"event":"result","result":{"conversation_id":"","status":"ERROR","response":"","error":"authentication failed or timed out",…,"finished_reason":"error"}}`
- exit code **1**, after **about 60 s** (agy blocks waiting for a pasted code; the OAuth
  URL is printed even with no TTY; with stdin open it would wait for it).
- Samples: `crates/delilah-e2e/fixtures/agy/login.jsonl` and `login.stderr` (the OAuth
  `code_challenge` and `state` are replaced by `REDACTED`).

A second, different failure was seen with the real profile when the token source is
unavailable (`Auth mode is unspecified`): agy prints `init`, then **hangs with no further
output and never exits** (probes killed at 90 to 120 s). Without `--print-timeout` there
is no result at all. So Delilah must always pass `--print-timeout` or enforce its own turn
limit (D3, `turn_limit_minutes`); the hang is not classified as "needs login" by agy.

### The print timeout is a trap in two shapes

`--print-timeout 15s` on that hanging turn gives
`{"event":"result",…"status":"ERROR","error":"print timeout after 15s with the turn still in progress; the response is partial",…,"finished_reason":"print_timeout"}`,
and on stderr `[agy] print timeout …` and a machine-readable line
`AGY_ERROR: {"short_error":"…","status":"DEADLINE_EXCEEDED","retryable":false,"reason":"print_timeout"}`.
The process did **not** exit by itself after the result (killed at 60 s): the daemon must
kill the process group after a `result`. With `--input-format stream-json` the same
timeout gave `"status":"SUCCESS"` with an empty `response` and `finished_reason:"print_timeout"`.
So the parser must read `finished_reason` and an empty response, not only `status`.

## (d) Quota exhausted: constructed

Not reproducible (no model turn, and burning a real quota is not acceptable). Sources:

- agy's changelog: turns on accounts with an empty prepaid wallet reported `You have
  exhausted your quota on this model.`; since a later version they stop at once with
  `Your organization's prepaid balance is insufficient. Contact your administrator to add
  funds.`. Temporary capacity errors are `503` / `MODEL_CAPACITY_EXHAUSTED` and agy
  retries them itself, so they never reach Delilah as quota.
- the binary contains the Google error field name `quotaResetDelay`, so a reset delay may
  come with a real `RESOURCE_EXHAUSTED`; no sample shows it, so a reset time is **not
  guaranteed** (the design keeps the "now + 1 h when unknown" fallback).
- `/usage` shows a quota refresh countdown, but it is interactive-oriented and was not
  tried in print mode.
- the failure goes through the same channel as every other agy failure observed: a final
  `result` with `status:"ERROR"`, an `error` string, `finished_reason:"error"`, and the
  string repeated on stderr (`error: …`, `AGY_ERROR: {…}`).

`crates/delilah-e2e/fixtures/agy/quota.jsonl` is therefore **constructed** from that
shape (init + ERROR result carrying the changelog text); it must be replaced by a real
capture the first time one is seen. Patterns for D12: stderr or `error` containing
`exhausted your quota` / `prepaid balance` / `RESOURCE_EXHAUSTED`; a reset time only if a
`quotaResetDelay`-like value is present.

## (e) SIGINT and SIGTERM mid-turn: observed

Both on a turn in progress (after `init`):

- stdout gets a final line `{"event":"result","result":{…"status":"ERROR","error":"interrupted",…}}`;
  stderr `error: interrupted`; exit code **1**. SIGINT and SIGTERM behave the same.
- the `conversation_id` of the interrupted run is reusable: `--conversation <id>` printed
  the same id in `init`. An **unknown** id does not fail: agy starts a new conversation
  and prints `warning: conversation "<id>" not found` on stderr (so the daemon should
  compare the `init` conversation id with the stored one and flag a mismatch).
- Consequence: Stop = SIGTERM to the process group, then SIGKILL after a grace period;
  an `interrupted` result is "turn interrupted", not a crash.

## (g) Slash commands and skills in print mode: observed

- `-p "/<name> …"` resolves the command or skill before the model (changelog: print-mode
  expansion since early releases). Read-only built-ins answer without a model:
  `/permissions`, `/hooks`, `/skills`, `/help`, `/config`, `/changelog` print tab-separated
  lines (text mode), and in `--output-format stream-json` they come as
  `{"event":"command_result","command":{"name":"permissions","data":{…}}}` followed by
  `result` with `status:"SUCCESS"` and the text in `response`, `conversation_id:""`.
- `/skills` listed a workspace skill `<worktree>/.agents/skills/<name>/SKILL.md` and the
  user's own `save-session` skill, so `/save-session` resolves in print mode (what it does
  with the model was not observed).
- Where agy looks (embedded docs, not all re-verified): skills in `.agents/skills/*/SKILL.md`
  (also `_agents/`), global `~/.gemini/…` and `~/.agents/skills`; legacy workflows in
  `<workspace>/.agents/workflows/*.md` (also `.agent/`, `_agents/`) are deprecated in favour
  of skills; commands and skills of Claude Code (`~/.claude/commands/*.md`,
  `~/.claude/skills/*/SKILL.md`) are discovered. A project `.claude/commands/<x>.md` and
  `.agents/workflows/<x>.md` were not listed by `/skills` (that list is skills only), so a
  project **workflow command is not confirmed to expand**; Delilah sends workflow commands
  unchanged (FR-019) and the Antigravity workflow-command path must be checked on a
  logged-in run.
- `--disable-slash-commands`: the text `/help` goes to the model as literal text (the turn
  then hung as above). The embedded message says `pass --disable-slash-commands to send
  /<name> to the model as literal text`. Delilah must not pass it.
- The binary also contains `warning: slash commands are unavailable for this run; the
  prompt was sent without expansion.` (not triggered in these probes).

## (c) Deny rules and sandbox

- **`permissionOverrides` is not a settings key.** It is an output field of a `PreToolUse`
  hook (`{"decision":"ask","permissionOverrides":["command(npm test)"]}`). The planning
  note ("Settings has a `permissionOverrides` key") was a misreading of agy's builtin
  hook docs. `--settings '{"hooks":…}'` fails: `--settings: unknown setting "hooks"`.
- **`--settings '{"permissions":{"allow":[…],"deny":[…],"ask":[…]}}'` is accepted** (observed
  with `/permissions`, rule syntax `command(rm *)`, `file_write(**)`, `read_file(<path>)`,
  `mcp(server/tool)`), and so are `toolPermission` and `agentMode`. Per key it **replaces**
  the user's list (our `deny` array replaced the profile's own `deny` entry; `allow` stayed
  merged from the profile): an agy run still inherits the user's allow rules, which
  includes unrelated MCP tools, and Delilah can't make that hermetic from `--settings`.
  agy also adds built-in `ask` rules for destructive commands (`git push`, `git reset
  --hard`, `rm -rf`, …). Changelog: headless runs honour persisted `permissions`, file
  access, sandbox and auto-execution policies, and benign permission denials do not fail
  the run.
- **Hooks** are the hard deny: `<workspace>/.agents/hooks.json` (observed loaded by
  `/hooks`) with `PreToolUse` and `matcher` (`run_command|write_file`) running a command
  that prints `{"decision":"deny","reason":"…"}`. Hook files are merged with the user's.
  Writing `.agents/hooks.json` into the worktree breaks the "no files in the worktree"
  rule (CLAUDE.md), so it is not used (see the decision below).
- Whether a `deny` rule really stops `run_command` or `write_file` in print mode is
  **not observed** (no model). `--dangerously-skip-permissions` is never passed.
- `--sandbox`: from the changelog, the terminal sandbox restricts commands, blocks reading
  `~/.config` and `~/.git-credentials`, and runs a network proxy with path rules; commands
  that would leave it are asked or reviewed (Auto mode). `--mode %s is unavailable
  (terminal sandbox unavailable)` falls back to the default mode with a message. The
  planning probe saw `touch` outside the folder succeed under `--sandbox`; `run_command`
  has a `BypassSandbox` argument, so "outside the sandbox" is a per-call decision of the
  model. Treat `--sandbox` as defence in depth, not confinement.
- Default `Agent Mode`: since a recent release headless runs start in **Auto** where
  available (changelog), not "request review"; `init.permission_mode` still printed
  `request-review`. Headless plan approval proceeds by itself.

## (b) Long-lived process: partly observed

`agy --input-format stream-json --output-format stream-json -p= …` reads NDJSON from stdin.
Syntax found by trial (error messages name the Go types): each line is
`{"event":"user","message":{"content":"<text>"}}`; `"event"` is mandatory
(`stream input message is missing the "event" field`), `"message"` must be an object,
and other event names are ignored with a warning (`ignoring unsupported stream input
message event "user_message"`). `-p` must be written `-p=` (or put last) or it takes
`--input-format` as its prompt. A bad line ends the process with a `result` `ERROR`.
Several turns, interrupting and exit were **not observed** (they need a model). The same
print-timeout rules apply (SUCCESS with empty response). It does not beat one process per
turn for what Delilah needs, and the failure modes above (no exit after `result`) make
supervising a long-lived process harder: D3 stays.

## (f) `--json-schema`: partly observed

`--json-schema '{…}'` (string or file path) is accepted; `init` echoes it as
`init.json_schema`. The changelog says follow-up turns in a `--json-schema` conversation
get reminders to return the structured output and that "for stream-json, only applicable
to the final result". The field name inside `result` (`structured_output`?) was **not
observed**. Delilah does not use `--json-schema` in this feature (no step needs it); open
it again when one does.

## Models, effort, version

- `agy --version`: `1.5.18`.
- `--effort`: `low|medium|high|xhigh|max` (from `agy --help`).
- `--mode`: `accept-edits`, `auto`, `plan`.
- `agy models` (tab separated id and label):
  `gemini-4-hydrogen-{high,xhigh,medium,low}`, `gemini-3.8-flash-{high,medium,low}`,
  `claude-sonnet-4-6`, `claude-opus-4-6-thinking`, `gpt-oss-120b-medium`. The effort is
  part of the id for the Gemini models, so `--effort` and the id can disagree; the model
  string is stored as is (D7) and `effort` stays optional.
- Other flags relevant to Delilah: `--print-timeout <dur>` (0 waits), `--log-file`,
  `--add-dir`, `--conversation|--resume|-r`, `--continue`.

## What this changes

- D3: unchanged (one process per turn), plus: always pass `--print-timeout` (or enforce
  the turn limit), kill the process group after the `result`, treat `interrupted` as a
  stop, not a crash.
- D6: the opt-in stays; deny rules come from `--settings` `permissions` (not `permissionOverrides`)
  and are best effort until verified on a logged-in run; no hooks file in the worktree.
- D12: the three patterns and the two traps above (no `init` + exit 1 for login; a hang
  with `init` only; `print_timeout` with `SUCCESS`); quota is constructed.
- Not done, needs a logged-in `agy` (follow-up for whoever runs it first): (b) several
  turns, (c) a deny rule actually blocking a tool, (f) the structured output field,
  (g) a project workflow command expanding, a real quota sample.
