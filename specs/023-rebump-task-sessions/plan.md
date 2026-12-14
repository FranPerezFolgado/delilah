# Implementation Plan: Task screen — sessions and terminal (Spec B, rebump 2026-12)

**Branch**: `023-rebump-task-sessions` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: `specs/023-rebump-task-sessions/spec.md`; open decisions Q1–Q5 resolved with their defaults (spec, "Clarifications"); technical choices in [research.md](research.md).

## Summary

Rework the task screen's frame without touching the daemon: a two-row header (row 1 key, title, status, agent, "Fase · n/5" indicator, Autopilot chip, ⋯ menu; row 2 tabs, then Chat | Terminal | Dividir and the context-panel toggle), tabs only for live sessions (finished ones are reached from the phase popover and open read-only), Dividir with two different sessions and the generic resizer of spec C, the Office tab moved into ⋯ → "Oficina de la tarea" (the Office itself is not edited), file icons by extension, the Preview tab only while it runs, ⋯ with reopen / mark as done + Undo, and the agent's question answerable in the chat. Frontend only (`app/src`): no API, migration, daemon or version change.

## Technical Context

**Language/Version**: TypeScript, React (Vite) in `app/`
**Primary Dependencies**: none new (icons are inline; the generic `Resizer`, `Menu`, `Dialog`, `Notice`, `Button`, `Icon`, `PhaseBars` from `components/ui/` are reused)
**Storage**: `localStorage` only: Dividir ratio (`delilah.split-ratio`) and chat detail level (`delilah.chat-detail`); no daemon storage
**Testing**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; all: `npx vitest run`. E2E: `app/e2e/*.spec.ts`; screens with `DELILAH_SCREENS`. Known failure in `screens.spec.ts` (permission card) is pre-existing.
**Target Platform**: macOS Tauri app and the same UI in a browser preview (`scripts/preview.sh`)
**Project Type**: desktop app (web UI part only)
**Performance Goals**: tab switch and Dividir drag do not re-mount terminals (panes stay mounted, hidden with `off` as today); no re-render per pointer move while dragging
**Constraints**: do not edit the Office (`playground/*` art, layout, CSS) except its entry point; `styles.css`/tokens come from spec 0 (use existing variables, no new colours); strings through `t("…")` with `i18n/en/*` entries; component CSS next to the component; existing tab semantics (roles, labels, overflow menu) kept
**Scale/Scope**: ~7 new small components, 4 reworked (`TaskScreen`, `TaskTabs`, `SessionChain`, `SessionViewSwitch`) plus `TaskHeader`, `FileTree`, `PreviewControl`, `AskCard`; ~12 test files updated or added; e2e selectors updated

## Constitution Check

`.specify/memory/constitution.md` is still the unfilled template: no project gates. CLAUDE.md rules apply and are respected: tests first, no version bump, docs updated (`docs/status.md`, `docs/usage.md`, `docs/decisions.md`: decision 95 superseded), nothing touches the installed daemon (checks via `scripts/preview.sh`), PR targets `rebump-2026-12`. No violations.

## Design decisions (details in research.md)

1. **Component split, TaskScreen shrinks.** `TaskScreen.tsx` is the hub (tabs, panes, session lifecycle). New behaviour goes into new files that TaskScreen only wires: `TaskHeader` (row 1), `TaskTabs` (row 2 tab strip), `PhaseIndicator`, `AutopilotChip`, `TaskMenu` (⋯), `SessionViewSwitch` (Chat|Terminal|Dividir), `SplitPane`, `ReadOnlyBanner`, `FileIcon`, `ContextPanel` (the right-hand panel: today `.tpanel` with the tree; it gains sections). One package owns `TaskScreen.tsx` (integration), the others only create or edit their own files.
2. **Two rows.** `TaskHeader` renders row 1 and the container of row 2; row 2's left part is `TaskTabs` and the right group (`SessionViewSwitch`, context toggle) is `position: sticky`/flex-shrink-0 so it never moves with tabs (FR-002/003). Title clamps to one line (`text-overflow: ellipsis` + `title`). Status is a single control; long technical errors are summarised and the detail sits in a `<details>` disclosure.
3. **Phase indicator and tab rules.** `PhaseIndicator` shows "Fase · n/5" (n from `headerPhaseOf`/`COLUMNS` in `phases.ts`) and opens a popover (`Menu`-like, `aria-expanded`) listing phases with state and "Abrir" / "Ver sesión". `TaskTabs` gets only sessions with `live`; ended sessions leave the strip and appear in the popover; "Ver sesión" opens a tab flagged `readOnly` (tab model in `editor/session.ts`: new kind flag, no API) showing `ReadOnlyBanner` with "Reabrir fase" → existing `api.reopenSession`. `SessionChain` (saving mode) keeps its data and its Abrir/Reabrir, rendered as the popover's rows (FR-010).
4. **Dividir.** `SessionView` becomes `"chat" | "terminal" | "split"`. `viewOf/chooseView` (TaskScreen) store the view per session as today (decision 72) and a task-level `splitWith: sessionId`. `SplitPane` mounts the current session's chat and another session's terminal side by side with the generic `Resizer` (limits 25–75 %, default 50 %, remembered); both panes reuse the already-mounted `TerminalPane` elements (CSS layout change, not re-mount). The context panel is hidden while split. Disabled with reason when < 2 sessions; unavailable below 900 px (`useWidth`).
5. **Detalle in the context panel.** A "Detalle" switch (summary | full) in `ContextPanel`, persisted (`delilah.chat-detail`), read by the conversation view; the conversation defaults to summary (FR-015). If the conversation renderer has no detail levels, the switch hides tool-call and thinking rows (research.md R5).
6. **Terminal states (FR-016).** `TerminalPane` already exists; add explicit `connecting` and `error` states with "Reintentar" (re-open the session channel) and "Ver logs" (existing logs view), and the theme terminal background on the container and its padding (CSS only).
7. **Office out of the tabs.** Remove `OFFICE` from the tab items (:646) and `order()`; ⋯ → "Oficina de la tarea" opens it as a full-width view of the task (same `OfficeTab` component, Office | Flow selector unchanged). The global Office's floor click now opens this view (decision 95 superseded; recorded in `decisions.md`). A persisted tab `office` falls back to the Task tab (FR-020). Character click → that session's terminal stays (FR-019).
8. **Autopilot chip.** `AutopilotChip` appears when `autopilot` is on: "Autopiloto · n/4", popover with the trail derived from existing task history (steps with time when the daemon reports it, without otherwise), stop conditions and "Pausar autopiloto" = `api.setAutopilot(key, "off")`; "resume" for the paused state as today. The header switches for Autopilot and Ahorro move to ⋯ (checked items) and to `ContextPanel` (Q4).
9. **⋯ menu.** `TaskMenu` built on `ui/Menu` (arrows, Escape, focus return): Marcar como hecha (`api.done`), Reabrir tarea en Implementar / Revisión (`api.reopen` + `api.setPhase`), Oficina de la tarea, Copiar nombre de rama, Archivar, then a separator and Eliminar tarea… (existing confirm). "Marcar como hecha" shows an Undo toast (reopen + previous phase; not offered if the PR was merged by done, Q3). A done task shows the banner "Tarea hecha" with both reopen actions.
10. **Files.** `FileIcon` = rounded badge with 1–2 letters per extension drawn inline (Q1=A), neutral badge for unknown, with `aria-hidden` (the file name carries the meaning, so not colour-only). Used by `FileTree` rows and file tabs.
11. **Preview.** `PreviewControl` moves into `ContextPanel` ("Iniciar vista previa" / "Detener") and registers a ⌘K command `Vista previa: iniciar` through `registerCommand` (spec C registry); the Preview tab exists only while `preview.running` and has a stop button.
12. **Question card.** `AskCard` already renders option buttons; render it in the chat pane too (below the last turn) when the session has a pending ask; both sources read the same ask state so answering anywhere clears both (FR-028).

## Project Structure

### Documentation (this feature)

```text
specs/023-rebump-task-sessions/
├── plan.md  research.md  data-model.md  quickstart.md
├── spec.md  spec.html  checklists/requirements.md
└── tasks.md, packages.md  # next phases
```

### Source Code

```text
app/src/
├── components/
│   ├── TaskScreen.tsx (+test)         integration only: wires the pieces below
│   ├── TaskHeader.tsx (+test)         rows 1–2 container, status control
│   ├── TaskTabs.tsx (+test)           live-session tabs, read-only tab, overflow keeps right group visible
│   ├── PhaseIndicator.tsx/.css (+test)   new
│   ├── AutopilotChip.tsx/.css (+test)    new (AutopilotControls.tsx kept for the context panel switches)
│   ├── TaskMenu.tsx/.css (+test)      new (⋯), Undo toast, done banner
│   ├── SessionViewSwitch.tsx (+test)  adds Dividir
│   ├── SplitPane.tsx/.css (+test)     new
│   ├── ReadOnlyBanner.tsx (+test)     new
│   ├── SessionChain.tsx (+test)       rendered inside the phase popover
│   ├── ContextPanel.tsx/.css (+test)  new: tree + Detalle + switches + preview (replaces the inline aside)
│   ├── FileIcon.tsx/.css (+test), FileTree.tsx (+test)
│   ├── PreviewControl.tsx (+test), AskCard.tsx (+test), TerminalPane.tsx/.css (+test)
├── editor/session.ts (+test)          tab model: remove OFFICE tab, readOnly flag, split state
├── i18n/en/{TaskScreen,TaskTabs,SessionViewSwitch,TaskHeader,…}.ts
app/e2e/{screens,task-screen,chat,widths}.spec.ts   selectors for Oficina/Tarea/phase tabs
docs/: status.md, usage.md, decisions.md; docs/redesign/objetivo/B-*.png
```

**Structure Decision**: web UI only; new leaf components beside the existing ones (current convention), no new folders.

## Work packages (for slicing)

- **P1 Phases and tabs**: `PhaseIndicator`, `ReadOnlyBanner`, `TaskTabs` (live-only, read-only tab), `SessionChain` into the popover, `editor/session.ts` tab model. Files: those + tests + i18n.
- **P2 Menu and Autopilot**: `TaskMenu` (⋯, Undo, done banner), `AutopilotChip`, switches relocated (component part only). Files: `TaskMenu*`, `AutopilotChip*`, `AutopilotControls*`.
- **P3 Files and Preview**: `FileIcon`, `FileTree`, `PreviewControl` (+ ⌘K command). Files: `FileIcon*`, `FileTree*`, `PreviewControl*`.
- **P4 View switch, Dividir, terminal and chat**: `SessionViewSwitch`, `SplitPane`, `TerminalPane` states, `AskCard` in chat, Detalle toggle component. Files: those + tests.
- **P5 Integration** (after P1–P4): `ContextPanel`, `TaskHeader`, `TaskScreen` wiring, Office entry/removal of the tab, persisted-tab fallback, e2e selector updates. Files: `TaskScreen*`, `TaskHeader*`, `ContextPanel*`, `app/e2e/*`.
- **P6 Docs and screens**: `docs/*`, Target crops `docs/redesign/objetivo/B-*.png`, Result captures with `DELILAH_SCREENS`, phase review with `ui-verifier`.

P1–P4 share no files (P1 owns `editor/session.ts`; P4 uses its types through P5). P5 is the only writer of `TaskScreen.tsx`.

## Risks

- `TaskScreen.tsx` is large and shared by every pane: integration last, one writer.
- Conversation "Detalle" depends on what the chat renderer can hide (R5); fallback defined.
- Autopilot trail times depend on what the task history exposes (R6); chip degrades to steps without times.
- E2E specs match tab names by exact text: P5 updates them in the same commit as the change.

## Plan review (architecture-reviewer): 0 CRITICAL, 3 HIGH, 4 MEDIUM, all applied

1. **Dividir is a layout mode, not a re-mount.** In a task, a session is a `ConversationView` (stream runtime) or a `TerminalPane` (pty runtime), decided by `viewOf` (`TaskScreen.tsx:196-204`) through the runtime switch; there is never a terminal for a stream session. So: `SplitPane` is only a layout wrapper/CSS mode on the existing `.tterm.ts-term` loop (every session root stays in the same parent, keyed by session; P5 adds `split-left`/`split-right` classes). **Eligibility**: current session = stream (chat) + another session = pty (terminal); for any other pair the "Junto a …" selector lists only eligible sessions, and Dividir is disabled with the reason "Necesita una sesión de terminal y otra de chat" when none. Split is UI-only state (`splitWith`, `delilah.split-ratio`), never sent in `updateTask({view})` (`TaskView` has no "split"). `SessionViewSwitch` keeps its union props and adds an optional `split` prop group. Check that `TerminalPane` refits on container resize (add a ResizeObserver-driven fit if missing; P4).
2. **Additive-only changes per package.** While P1–P4 run in parallel, each package only adds optional props or new exports and keeps old ones, so `tsc` stays green per package. Call-site edits (`TaskHeader` importing `AutopilotControls`/`PreviewControl`, `TaskScreen` call of `SessionViewSwitch`) are made by P5. `AutopilotControls`/`PreviewControl` keep their current props.
3. **Question card and Detalle owner.** `ConversationView.tsx` already renders `AskCard variant="chat"`; the terminal view gets its card from `TaskScreen.tsx:867`. FR-028 therefore reduces to: both share one ask state (answer in either refreshes the other, `asks` + conversation `load`) and no duplicate card. P4 owns `ConversationView*` (reads `delilah.chat-detail`, hides tool/thinking rows at "resumen"), `AskCard*` and the Detalle switch component. Item 12 of the design is replaced by this.
4. **OFFICE stays as a non-tab view id.** `session.ts` keeps the `OFFICE` constant (P1 must not delete it); it just stops being listed in tab items; the existing `exists/shown` fallback (`TaskScreen.tsx:232-240`) covers stale values and maps a persisted `office` tab to the task tab only when opened as a tab. `App.tsx:243,433` (floor click → `openTask(owner, OFFICE)`) and `TaskScreen.test.tsx:869,875` are P5 files.
5. **Read-only naming.** The new flag on a finished-session tab is `ended` (not `readOnly`), to avoid colliding with `Session.read_only` (an edit lock). `TaskTabItem` gains `ended?: boolean`.
6. **Terminal states.** `TerminalPane` takes `{sessionId, kind, focused}`; add optional `onRetry` and internal `connecting`/`error` state; the parent retries by bumping the re-key it already uses on `live`/`read_only`. "Ver logs" opens the existing logs view if present (P4 verifies `LogsView`; if absent the button is omitted and noted).
7. **⌘K preview command and Preview tab** are registered in P5's `ContextPanel` (needs the task key, unregisters on unmount), not in `PreviewControl`. The Preview tab does not exist in `tabItems` today (:644-660): P5 adds it, gated on `preview.running`.
8. Use `useContainerWidth` (`useWidth.ts`) for the 900 px Dividir rule (there is no `useWidth` export).

Package file lists are amended accordingly: P1 `session.ts`, `TaskTabs*`, `SessionChain*`, `PhaseIndicator*`, `ReadOnlyBanner*`; P4 adds `ConversationView*`, `AskCard*`, `TerminalPane*`; P5 adds `App.tsx`, `TaskScreen.test.tsx`.
