# Research: Task screen (spec 023)

Decisions taken in autopilot (spec Q1–Q5 defaults apply). Each: Decision / Why / Alternatives.

## R1 File icon set (Q1)
**Decision**: inline rounded badges with 1–2 letters per extension in a small `FI` map (ts/tsx, js, rs, json, md, css, html, toml/yaml, sh, sql, png/svg, lock, default). **Why**: no dependency or bundle cost, same look in both themes, letters carry meaning so it is not colour-only. **Alternatives**: Material icon theme (richer, +bundle), monochrome category icons (less scannable).

## R2 Where the right-hand "context panel" lives
**Decision**: it is today's `.tpanel` (file tree, `with-tree`, `--tree-w`, `TreeResizer`) extracted as `ContextPanel` and extended with sections (Archivos, Detalle, Autopilot/Ahorro switches, Vista previa). **Why**: it already has the toggle (⌘B, `delilah:toggle-tree`), width persistence and focus handling; a new panel would duplicate them. **Alternatives**: a second panel (more chrome, two resizers).

## R3 Dividir without re-mounting terminals
**Decision**: keep all session panes mounted as today (`tterm … off`); Dividir only changes CSS layout and which two are visible, with the generic `Resizer` setting a CSS variable. **Why**: terminals lose scrollback and the PTY attach cost if re-mounted. **Alternatives**: render two fresh `TerminalPane`s (simpler, loses state).

## R4 Read-only finished session tab
**Decision**: a tab entry with `readOnly: true` created from the phase popover; it renders the session transcript through the existing pane with input disabled and a banner. "Reabrir fase" = existing `api.reopenSession(id)`. **Why**: no contract change. **Alternatives**: a modal transcript (loses the "tab" mental model in the mock).

## R5 Chat "Detalle"
**Decision**: a persisted two-level preference (resumen | completo) in the context panel; the conversation renderer hides tool-call and thinking rows at "resumen" (default). If the renderer exposes no such rows to hide, the switch is implemented over what exists (tool-call blocks) and the rest is left as is, noted in the PR. **Why**: FR-015 asks for the move and the default, not a new renderer. **Alternatives**: new renderer (out of scope).

## R6 Autopilot trail
**Decision**: derive steps (done, current, pending, n/4) from the data the task already carries (phase, history/events the UI already receives); times only if present. **Why**: no daemon change (FR-031). **Alternatives**: new endpoint (rejected: contract change).

## R7 Undo of "Marcar como hecha" (Q3)
**Decision**: store `{previousPhase, previousStatus}` locally at click; Undo = `api.reopen` + `api.setPhase(previousPhase)`; not offered when done merged the PR (response/status says merged). Toast uses spec C `Notice`/toast pattern with a 8 s window; afterwards the same action stays available as "Reabrir tarea". **Alternatives**: server-side undo (contract change).

## R8 Office entry (decision 95 superseded)
**Decision**: remove the tab; "Oficina de la tarea" in ⋯ and the global floor click open the same `OfficeTab` as a view that replaces the tab body, with a "Volver a la tarea" control. The Office component and CSS are untouched. **Alternatives**: keep the tab hidden behind a setting (contradicts FR-017).

## R9 Responsive limits
**Decision**: Dividir hidden below 900 px (`useWidth`); at ≥1100 px each pane ≥360 px by clamping the resizer range to the container (`room`). Tabs overflow keeps the existing overflow menu with a count; the right group is `flex: none`.

## R10 E2E
**Decision**: update selectors in `screens.spec.ts`, `task-screen.spec.ts`, `chat.spec.ts`, `widths.spec.ts` for removed Oficina tab, live-only session tabs and the new header; add `B-*` captures. The permission-card failure is pre-existing and left alone.
