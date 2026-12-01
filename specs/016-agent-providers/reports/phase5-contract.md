# Phase 5 contract review — AgentEvent pump, session agent field, 409 chat_only_agent, provider resolution

Diff range: `8ada087..b3299e1`
Contract specs consulted: `specs/016-agent-providers/contracts/http-api.md`, `contracts/provider.md`

---

## Contracts touched

1. **ConversationEntry `user` kind** — daemon `conversation_stored.rs` → `GET /api/v1/sessions/{id}/conversation` → `app/src/api.ts`
2. **ConversationEntry `tool` kind (shaped from `marker`)** — `conversation_stored.rs::shape` → conversation API → `app/src/api.ts:ToolEntry`
3. **`SessionRecord.agent` field** — SQLite `sessions` table / `GET` session payload → `app/src/api.ts:Session.agent`
4. **409 `chat_only_agent`** — `POST /api/v1/sessions/{id}/runtime` → `app/src/components/SessionViewSwitch.tsx::humanError`
5. **AgentEvent → Signal mapping** — `agent_events.rs::hook_for` → `hooks::apply_signal` (internal)
6. **`AgyPrefs` / `DEFAULT_AGENT_PREF`** — `PUT /api/v1/preferences/antigravity` → `providers.rs::AgyPrefs` (new endpoints, additive)
7. **`recover_interrupted_agy` start-up call order** — `permissions.rs::reconcile_lost` (internal)

---

## Findings

### HIGH — `user` entry missing `from` field

```
[RISK] ConversationEntry user kind
  producer: crates/delilah-daemon/src/conversation_stored.rs:57
  consumer: app/src/api.ts:609
```

`record_user` stores `{ "text": .., "state": "delivered", "agent": "antigravity" }`.
The TS type requires `from: "view" | "terminal"` on every `kind: "user"` entry.
Any UI code that destructures `from` without an optional guard (`entry.from`) will get
`undefined` at runtime.  The `has_transcript` guard in `conversation.rs:314` retains
`state == "delivered"` entries only when there is no transcript — which is always the
case for Antigravity — so these entries reach the client.

**Fix:** add `"from": "view"` to the JSON literal in `record_user`, or narrow the TS
type to `from?: "view" | "terminal"` and audit every consumer.

---

### OK — shaped `tool` entry matches `ToolEntry`

```
[OK] ConversationEntry tool kind (shaped from marker)
  producer: crates/delilah-daemon/src/conversation_stored.rs:95-111
  consumer: app/src/api.ts:572-589
```

`shape` emits `{ kind:"tool", tool, summary, input, tool_use_id:"agy-{id}", result:null,
is_error:false, truncated:false }`.  `ToolEntry` requires exactly these fields; optional
fields `diff`, `path`, `message_id` are absent — that is fine (TypeScript optional).
No gap.

---

### OK — `SessionRecord.agent` / `Session.agent` wire shape

```
[OK] Session.agent field
  producer: crates/delilah-daemon/src/store_sessions.rs:464 / run.rs:1718-1727
  consumer: app/src/api.ts:476 (agent?: AgentKind)
```

The daemon writes `"claude"` or `"antigravity"` (via `AgentKind::name`); the TS type
is `AgentKind = "claude" | "antigravity"`, optional.  Additive: old sessions with
`agent = NULL` resolve to `"claude"` before the GET response is sent.  Compatible.

---

### OK — 409 `chat_only_agent` reason code

```
[OK] POST /api/v1/sessions/{id}/runtime → 409 chat_only_agent
  producer: crates/delilah-daemon/src/runtime_api.rs:107-115
  consumer: app/src/components/SessionViewSwitch.tsx:26-32
```

`humanError` matches on `e.message` English substrings, not on `e.reason`.  The new
`chat_only_agent` reason is not checked by any existing consumer; the unrecognised
message falls through to the generic `"No se pudo completar la acción"` string.
This is acceptable behaviour — the UI shows a generic error rather than a targeted one.
No breakage; a future UI improvement could match `reason === "chat_only_agent"`.

---

### OK — AgentEvent → Signal mapping matches contract table

```
[OK] hook_for / apply_signal
  producer: crates/delilah-daemon/src/agent_events.rs
  consumer: crates/delilah-daemon/src/hooks.rs (apply_signal)
```

Every row in `contracts/provider.md` is implemented.  `FailureKind::QuotaExhausted` and
`Interrupted` return `None` from `hook_for` and are handled by their own sinks
(`pause_on_limit`, the pump's interrupt path), matching the table's "—" entries.
`TurnStarted` emits `Signal::PromptSubmitted` with `"UserPromptSubmit"` as specified.

---

### OK — `AgyPrefs` / preference endpoints (new, additive)

```
[OK] PUT /api/v1/preferences/antigravity  PUT /api/v1/preferences/default-agent
  producer: crates/delilah-daemon/src/providers.rs
  consumer: app/src/api.ts (not yet declared — endpoints are new)
```

Entirely new routes; no existing consumer is affected.  `AgyPrefs` is `#[serde(default)]`
so a stored JSON that is missing any field deserialises safely.

---

### OK — `recover_interrupted_agy` call order in `reconcile_lost`

```
[OK] permissions.rs::reconcile_lost start-up sequence
  producer: crates/delilah-daemon/src/sessions.rs::recover_interrupted_agy
  consumer: crates/delilah-daemon/src/permissions.rs::reconcile_lost
```

`recover_interrupted_agy` runs before the `WaitingForUser` scan.  An interrupted
Antigravity task transitions away from `Running`, so the subsequent loop correctly
skips it (it is no longer `WaitingForUser` with a pending ask).  Order is safe.

---

## Summary

| Severity | Count | Finding |
|---|---|---|
| HIGH | 1 | `user` entry missing `from` field — `conversation_stored::record_user` |
| OK | 6 | All other contracts |

VERDICT: ⚠️ NEEDS CARE
