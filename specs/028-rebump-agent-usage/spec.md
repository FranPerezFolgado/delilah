# Feature Specification: Rebump: usage and identity per agent (Spec H)

**Feature Branch**: `028-rebump-agent-usage`
**Created**: 2026-12-21
**Status**: Approved (autopilot; open points settled with the defaults listed below)
**Input**: Spec H of `docs/redesign/specs-plan.md`: "Agente visible en filas de Bandeja, cabecera y nueva tarea; un segmento por agente en la barra de estado (se pliega a «Uso de N agentes» con más de 2) (`StatusBar.tsx` ~67–85), glifo fijo de agente en la barra lateral". Zone: `StatusBar.tsx`, `Sidebar.tsx` and the rows, header and dialog it names. The mock `rebump-2026-12.html` is structure only: **the current app look wins**.

## Scope decision: H without G

The plan listed G (agent per project, multi-agent) as H's dependency. G left the rebump on 2026-12-14 and goes with the Antigravity spec; only the Claude Code adapter exists. H is still meaningful, because the data it needs already exists or degrades cleanly:

- `GET /usage` already answers `agents[]`, one entry per provider with its `windows` or `null` (built for the phone's "Más").
- `NewTask.agent` (the agent a task starts on) already exists in `api.ts`; `GET /agents` is read by `api.agents()`, which falls back to Claude when the daemon has no route.
- A task has **no** `agent` field today. H reads an optional `Task.agent` (absent means Claude). **No daemon change**: when an adapter lands, the daemon sets the field and H needs nothing else.

Out of scope, on purpose: choosing an agent per project or per phase, switching agent mid-task, the `agy` adapter, a daemon-side agent registry, `delilah task agent`.

## What exists today

| Item | Today | Gap |
|---|---|---|
| Status bar usage | `usage.rate_limits` only, labelled "Claude" in code | one fixed provider; no per-agent segments, no fold |
| Inbox row / detail | kind, title, text | no agent |
| Task header | status, PR chip, phase indicator | no agent |
| New-task dialog | project, notes, where, start, model | no agent line |
| Sidebar task row | status dot, title, N/M, PR badge, key | no agent glyph |

## User Scenarios & Testing

### User Story 1 - Usage per agent in the status bar (P1)

1. **Given** only Claude reported usage, **then** the bar shows today's segments ("Claude 5 h 12 %", "Claude Semana 3 %") exactly as before.
2. **Given** two agents with data, **then** each has its own segments, in the order of `agents[]`, each labelled with its `label`.
3. **Given** more than two agents with data, **then** the bar shows one button "Uso de N agentes"; it opens a list with every segment, closes with Escape or a click outside, and shows the hot/full colour of its worst window on the button.
4. **Given** an agent whose `windows` is null, **then** it has no segment (nothing to measure); if no agent has data the existing placeholder stays ("Uso de Claude: llega con el primer turno de un agente").
5. **Given** an older daemon with no `agents`, **then** the legacy `rate_limits` become the Claude entry.
6. **Given** any window at 80 % or more, or full with a reset time, **then** the hot/full rules of today apply per segment.

### User Story 2 - The agent is visible where a task shows (P1)

1. **Given** a task, **then** its header, its Inbox row and its Inbox detail head show the agent's glyph and name; an absent `agent` is Claude.
2. **Given** the new-task dialog, **then** an "Agente" line is always there: a select when `api.agents()` offers more than one, otherwise the single agent's name as text. The chosen agent goes in `NewTask.agent` only when it is not Claude.
3. **Given** a parent task, **then** it shows no agent (it never runs one); a backlog task shows none either.

### User Story 3 - A fixed glyph in the sidebar (P2)

1. **Given** a task row in the sidebar, **then** a small glyph of its agent sits before the key; the glyph is the same for the same agent on every screen and has an accessible name.
2. **Given** the 56 px rail, **then** nothing changes (no per-task rows there).

### Edge Cases

- An unknown agent id (a daemon newer than the app) shows its capitalised id and a monogram glyph; it never breaks a row.
- `agents[]` entries repeat an id: the first wins.
- Long labels truncate with a tooltip; at ≤ 860 px the usage group keeps folding as today.
- The glyph is not the only carrier: the name is in the accessible name and tooltip.

## Requirements

- **FR-001** One module (`agents.ts`) owns agent identity (id → name, glyph); Claude has a fixed glyph, any other id gets a monogram. Callers never branch on an id.
- **FR-002** `AgentMark` (`ui/`) renders glyph and optionally name, with an accessible name.
- **FR-003** `StatusBar` takes `usage: AgentUsage[]`; `App` builds it from `GET /usage` (`api.usageByAgent()`), falling back to the legacy report.
- **FR-004** Fold at more than 2 agents with data: "Uso de N agentes" (pluralised) with a popover list.
- **FR-005** `Task.agent?: string` in `api.ts`; no change to `api.rs`.
- **FR-006** Header, Inbox row and detail, new-task dialog and sidebar row show the agent as in the user stories.
- **FR-007** English strings in `i18n/en/`; the coverage test passes.
- **FR-008** The current look stays: same fonts, spacing and tokens; the glyph is a small text monogram in `--tx3`/`--tx2`.

## Success Criteria

- With one agent nothing in the status bar changes except nothing; the new glyph and name appear in the four places.
- With three fake agents in a preview the bar folds and the list shows nine segments' worth of data.
- `cd app && npx tsc --noEmit && npx vitest run` pass; `cargo test --workspace` untouched.

## Open points settled (defaults)

1. Always show the agent, even with one agent (the brief says so; it also teaches the model before a second adapter exists).
2. The fold list is a popover opened by a button (no new kit component beyond `AgentMark`).
3. Glyph for Claude: `✳`; other agents: the first letter of the name in a rounded box.
4. No daemon change; the optional `Task.agent` is the whole contract.
5. Parent tasks and backlog tasks show no agent.
6. Implementation ran inline (three small packages, shared files `api.ts`/`App.tsx` make parallel writers a conflict risk).
