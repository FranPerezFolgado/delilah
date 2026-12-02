# Data model: Agent providers

## Migration `0028_agent_provider.sql` (additive, nullable; NULL = Claude, FR-004)

```sql
ALTER TABLE tasks    ADD COLUMN agent        TEXT;  -- 'claude' | 'antigravity'; NULL = Claude
ALTER TABLE tasks    ADD COLUMN phase_agents TEXT;  -- JSON {"plan"?:agent,"implement"?:agent,"review"?:agent}
ALTER TABLE tasks    ADD COLUMN agent_model  TEXT;  -- model for a non-Claude agent (free string)
ALTER TABLE sessions ADD COLUMN agent        TEXT;  -- the agent that actually ran it; NULL = Claude
```

No data rewrite. Claude keeps `tasks.model` / `sessions.model` (`AgentModel`) untouched.
`sessions.conversation` (existing) holds the agy `conversation_id`.

## Entities

| Entity | Fields (new in bold) | Rules |
|---|---|---|
| `AgentKind` (core) | `Claude`, `Antigravity`; serde `"claude"`/`"antigravity"` | unknown strings are rejected by the API |
| `Task` | **agent**, **phase_agents**, **agent_model** | `phase_agents` only when `saving_mode`; cleared when saving mode goes off (FR-016). Changing `agent` resets `model`/`agent_model` unless given (FR-024) |
| `PhaseAgents` | plan?, implement?, review? | a phase without an entry falls back to the task's agent |
| `SessionRecord` | **agent** | set once at spawn from `agent_for(task, step)`; never changes (a change of agent = a new session) |
| Preference `default-agent` | `"claude"\|"antigravity"` | unset means Claude |
| Preference `antigravity` | `allow_unattended: bool=false`, `turn_limit_minutes: u32=120` (0 = none), `model: string?`, `effort: string?` | Antigravity sessions are refused while `allow_unattended` is false (research D6) |
| `AgentStatus` (memory) | agent, available, version?, reason? | refreshed at start and by `GET /agents?refresh=1` |
| Conversation entry (existing table `conversation_entries`) | kind `user`/`claude`/`card` reused; `body` adds `agent` | agy text → `claude` kind (the neutral "agent reply"; renaming the kind is out of scope) |

## Session states for Antigravity

```
spawned ──init──▶ working ──result SUCCESS──▶ turn ended (Signal::TurnEnded)
   │                 │──result ERROR / exit≠0──▶ classify_failure:
   │                 │      NeedsLogin     → attention "Antigravity needs login" (resumable)
   │                 │      QuotaExhausted → Event::LimitReached{resume_at}
   │                 │      Crashed/Other  → Signal::TurnFailed{reason}
   │                 │──deadline──▶ kill → TurnFailed "timed out" (resumable)
   │                 └──Stop──▶ kill → TurnEnded (stopped by user)
   └──daemon restart while working──▶ TurnFailed "interrupted", resumable via conversation id
```
