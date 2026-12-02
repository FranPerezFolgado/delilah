# Provider contract (`delilah-agents`)

No shared trait yet (architecture review): the daemon branches on `AgentKind`.

```rust
// delilah-agents
pub fn capabilities(kind: AgentKind) -> Capabilities; // terminal, hooks, questions, permission_answers, usage_windows
pub mod antigravity {
    pub fn turn_command(l: &TurnLaunch) -> Command;
    pub fn parse_line(line: &str) -> Vec<AgentEvent>;
    pub fn classify_failure(exit: Option<i32>, stderr: &str, result: Option<&Value>) -> FailureKind;
}
// delilah-daemon::agent_events
fn hook_for(event: &AgentEvent) -> Option<(Signal, Value)>; // synthetic hook for apply_signal
```

## `AgentEvent` → `apply_signal`

| AgentEvent | Signal | synthetic `hook` fields | other sinks |
|---|---|---|---|
| SessionStarted | SessionStarted | `hook_event_name: "SessionStart"` | `sessions.conversation` = id |
| TurnStarted (Delilah sent a prompt) | PromptSubmitted | `"UserPromptSubmit"`, `prompt` | user entry |
| ToolStarted / CodeEdited | Working | `"PostToolUse"` on ToolDone, `tool_name` | step entry, `phases`/`on_code_edit` via apply_signal |
| TextDelta / Usage | — | — | live text, stored entry, progress |
| TurnEnded | TurnEnded | `"Stop"`, `last_assistant_message` | — |
| TurnFailed{Crashed/Other/TimedOut} | TurnFailed | `"StopFailure"`, `error` | resumable failure text |
| TurnFailed{NeedsLogin} | NeedsUser | `"Notification"`, `message` = login hint | Inbox attention |
| TurnFailed{QuotaExhausted} | — | — | `stream_events::pause_on_limit` (resume_at) |

No `transcript_path` is ever set, so `trusted_transcript` and `limits::limit_reset` stay inert for agy. Hook names follow what `claude::classify` maps, and a unit test checks each row against `apply_signal`.

Capabilities: Claude = all true. Antigravity = `terminal:false, hooks:false, questions:false,
permission_answers:false, usage_windows:false`. The flow checks a capability before it
relies on it: no question cards (the agent decides), no permission cards, no usage bars.

## agy mapping (from research Part 1; the investigation completes it)

| agy | AgentEvent |
|---|---|
| `init` (conversation_id) | `SessionStarted{conversation}` + `TurnStarted` |
| `step_update` agent_response `text_delta` | `TextDelta` |
| `step_update` tool ACTIVE | `ToolStarted{name, input=tool_info.parameters}`; `CodeEdited` for write/replace/sed tools |
| `step_update` tool DONE | `ToolDone` |
| `step_update` with `usage` | `Usage{tokens}` |
| `step_update` error_message (no text) | ignored (seen in successful turns) |
| `result` status SUCCESS | `TurnEnded` |
| `result` other status / exit without result | `TurnFailed{classify_failure(..)}` |
| unknown event or field | ignored, logged once |

Flags per turn: `-p <text> --output-format stream-json [--conversation id] [--model m]
[--effort e] [--json-schema s] --print-timeout <limit+60s|0> --sandbox
[--settings '<inline json>']`. cwd = worktree, env = `env.rs` clean env + agy PATH.
Never `--dangerously-skip-permissions` (research D6).
