# Feature Specification: Shell and sidebar (Spec A of the 2026-12 rebump)

**Feature Branch**: `022-rebump-sidebar-shell`

**Created**: 2026-12-03

**Status**: Draft

**Input**: Row "A · Shell y barra lateral" of `docs/redesign/specs-plan.md` (untracked, kept in the main checkout): "Botón de plegar arriba y visible también en el carril, ancho arrastrable 180–380 px (doble clic restablece, recordado), título corto + elipsis + tooltip, badge en el carril", plus finding P1-2 of `audit-findings.md` (the Inbox loses its count in rail mode; project avatars are ambiguous).

**Fidelity rule** (section "Fidelidad al aspecto actual"): the mock `rebump-2026-12.html` is a structure-and-flow mock, not a pixel guide. Where it differs from the app on something this spec does not ask to change, **the current app wins**: same rows, same dots, same colours, same density. Colours come from the tokens of spec 019 (already in the parent branch).

**Boundaries**: only the shell and the sidebar (`App.tsx`, `Sidebar.tsx`, `Sidebar.css`). It reuses the generic `Resizer` of spec C. It does **not** touch the task screen (spec B), the inbox or board (spec D/E), the ordering of tasks inside the sidebar ("attention first", spec D: that spec edits `Sidebar.tsx` too, so changes here stay confined to the shell, the resizer and the rail badge), tokens or i18n infrastructure. No version bump.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Fold and unfold from the top, in both modes (Priority: P1)

A person who wants more room for the work folds the sidebar to the icon rail, and brings it back, with a button that is always in the same place: the top of the sidebar, in the wide sidebar and in the rail. Today the only button is at the bottom, below a long list of projects, so it is easy to lose and sits far from where people look first. The ⌘\ shortcut and the remembered choice keep working.

**Why this priority**: it is the core of the shell change and the entry point for the other stories (rail badge only matters if the rail is reachable).

**Independent Test**: open the app wide, click the button at the top; the rail shows and the same button is still in the same corner; click again; the wide sidebar is back. Reload: the last choice is kept.

**Acceptance Scenarios**:

1. **Given** the wide sidebar, **When** the person looks at its top, **Then** there is a fold button (tooltip "Plegar barra lateral" with its shortcut) and no fold row at the bottom.
2. **Given** the rail, **When** the person looks at its top, **Then** the unfold button ("Desplegar barra lateral") is there, aligned with the fold button of the wide mode so the pointer does not have to move to flip it back.
3. **Given** either mode, **When** the person presses ⌘\ or uses the palette command, **Then** it flips exactly as before and the choice is remembered across reloads.
4. **Given** a narrow window with no remembered choice, **Then** the rail is used automatically, as today.

---

### User Story 2 - Choose how wide the sidebar is (Priority: P1)

A person with long task names, or a small screen, drags the sidebar's right edge to make it wider or narrower between 180 and 380 px. A double click on the edge restores the default width. The width is remembered. The edge also works with the keyboard like every other resizable panel (arrows, Home, End).

**Why this priority**: the second explicit ask of the row; it is what makes long titles readable.

**Independent Test**: drag the edge, check the limits, reload, double-click.

**Acceptance Scenarios**:

1. **Given** the wide sidebar at its default width, **When** the person drags its right edge, **Then** the width follows the pointer and stops at 180 px and at 380 px.
2. **Given** a custom width, **When** the person double-clicks the edge, **Then** the width goes back to the default and that is remembered.
3. **Given** a custom width, **When** the app is reloaded or the sidebar is folded and unfolded, **Then** the same width is used.
4. **Given** the rail, **Then** it has a fixed width and no resize edge; unfolding returns to the remembered width.
5. **Given** a window so narrow that the main column would get too little room, **Then** the sidebar never takes the room the main column needs (the resizer's "room" rule).
6. **Given** the keyboard focus on the edge, **When** the person uses arrows, Shift+arrows, Home or End, **Then** the width changes as in the file tree; a screen reader announces a vertical separator with min, max and current value.

---

### User Story 3 - Short titles that never break the layout (Priority: P2)

At any width, every row of the sidebar (navigation, project, session, task, subtask, idea) shows its title on one line, cut with an ellipsis, and shows the full title in a tooltip. Counts, state dots and the lock icon stay visible; only the title gives way. No row makes the sidebar scroll sideways.

**Why this priority**: it is what makes the narrow end of the width range usable, and it fixes long titles today.

**Independent Test**: with a task whose title is 120 characters, set the sidebar to 180 px: single line, ellipsis, tooltip with the full text, trailing items visible.

**Acceptance Scenarios**:

1. **Given** a long title, **When** the sidebar is at 180 px, **Then** the row stays on one line, ends in an ellipsis and its tooltip shows the whole title.
2. **Given** a row with trailing items (count, lock, state), **Then** they are never cut or pushed out.
3. **Given** any row, **Then** there is no horizontal scrollbar in the sidebar at any width in range.

---

### User Story 4 - The rail still tells you what needs you (Priority: P2)

In the rail, the Inbox and Tasks icons show their number (as the wide sidebar does), and a project's avatar shows a clear "waiting for you" mark in its top-right corner without covering the letter. Every item has a full name for screen readers and tooltips, including the count.

**Why this priority**: finding P1-2 of the audit; the rail is what small windows get automatically, and it hides the thing the app exists to surface.

**Independent Test**: with 6 inbox items and a project that waits on you, fold the sidebar: the Inbox icon shows 6, the project avatar has the mark top-right, the letter is readable.

**Acceptance Scenarios**:

1. **Given** items waiting in the inbox, **When** the rail is shown, **Then** the Inbox icon carries a numeric badge with that number (the "hot" colour, as in the wide sidebar); with none, no badge.
2. **Given** tasks exist, **Then** the Tasks icon carries its total as a quieter badge.
3. **Given** a project whose tasks wait on the person, **Then** its avatar shows the mark in the top-right corner, outside the letter.
4. **Given** a screen reader or a hover, **Then** each rail item exposes its name and count (e.g. "Bandeja, 6 pendientes"; "Proyecto X, 3 tareas, espera respuesta").
5. **Given** counts of 100 or more, **Then** the badge shows "99+" and does not widen the button.

---

### Edge Cases

- Stored width missing, invalid or out of range → default; storage unavailable → default, nothing breaks.
- Dragging while the window is resized, or the sidebar folds mid-drag → the drag ends cleanly (the resizer already guarantees it).
- Zero projects/tasks: empty states keep today's text; the fold button is still at the top.
- Keyboard focus on the fold button when the mode flips → focus stays on the equivalent button in the new mode.
- RTL/zoom: not supported by the app today; out of scope.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The fold/unfold button MUST be at the top of the sidebar in wide mode and at the top of the rail, in the same screen position in both; the bottom fold row is removed.
- **FR-002**: ⌘\, the palette command and the remembered choice (per viewer, falling back to the window width) MUST keep working unchanged.
- **FR-003**: The wide sidebar MUST be resizable from its right edge between 180 and 380 px, using the generic `Resizer` of spec C, with pointer, keyboard and double-click-to-default.
- **FR-004**: The default width MUST be 248 px (today's effective width) and the chosen width MUST be remembered per viewer under its own storage key, independent of the file tree's.
- **FR-005**: The rail MUST keep its fixed 56 px width and have no resize edge.
- **FR-006**: The sidebar MUST NOT take more room than leaves the main column its minimum (640 px, a default recorded in `docs/decisions.md`), whether the width came from a drag, from storage at startup, from a window resize or from ⌘\ in a narrow window.
- **FR-007**: Every sidebar row title MUST be single-line with ellipsis and a tooltip with the full text; trailing items MUST stay visible; the sidebar MUST NOT scroll horizontally.
- **FR-008**: In the rail, the Inbox and Tasks icons MUST show numeric badges (Inbox in the "waiting" colour, Tasks neutral; none when zero; "99+" cap).
- **FR-009**: In the rail, a project avatar that waits on the person MUST show its mark in the top-right corner, not overlapping the letter; today's per-project task number stays readable.
- **FR-010**: Every rail item MUST have an accessible name and tooltip that include its count/state.
- **FR-011**: All new visible strings MUST be Spanish through `t()`; colours MUST come from existing tokens; the look of rows, dots and spacing MUST stay as today.
- **FR-012**: Changes MUST stay inside `App.tsx`, `Sidebar.tsx`, `Sidebar.css` and one new wrapper component `SidebarShell.tsx` that owns the width (plus tests and docs); ordering and grouping logic of tasks is untouched.
- **FR-013**: `docs/usage.md`, `docs/status.md` and `docs/decisions.md` MUST describe the new behaviour.
- **FR-014**: This spec MUST carry the Before / Target / After captures required by "Pantallazos de referencia" (see below).

### Key Entities

- **Sidebar mode**: wide or rail; chosen by the person, otherwise by window width.
- **Sidebar width**: a number between 180 and 380, default 248, remembered per viewer.
- **Rail badge**: a count attached to a rail item (inbox waiting, total tasks) and a "waiting" mark on a project avatar.

## Reference captures *(required by the rebump plan)*

- **Before**: `docs/redesign/despues/Tablero-claro.png`, `Tablero-oscuro.png`, `Tablero1280-*.png`, `Tarea-chat-*.png` (sidebar visible), and a new capture of the rail at 1100 px from `app/e2e/screens.spec.ts`.
- **Target** (structure only): crops of `rebump-2026-12.html` for the wide sidebar with the top fold button, the rail with badges, light and dark, and the 180 px narrow state with a long title.
- **After**: the same captures generated with Playwright (`DELILAH_SCREENS`) once implemented; any difference from the target is annotated with its reason (the current look wins).

| State | Before (`captures/before/`) | Target (mock `rebump-2026-12.html`, structure only) | After (`captures/after/`) |
|---|---|---|---|
| Wide 1440 px, light / dark | `Barra1440-claro.png`, `Barra1440-oscuro.png` | wide sidebar with the fold button at the top | `Barra1440-claro.png`, `Barra1440-oscuro.png` |
| Rail 1100 px, light / dark | `Rail1100-claro.png`, `Rail1100-oscuro.png` | rail with count badges and waiting marks | `Rail1100-claro.png`, `Rail1100-oscuro.png` |
| 180 px with a 120-character title, light / dark | none (new state) | narrow sidebar, one-line rows | `Barra180-claro.png`, `Barra180-oscuro.png` |

Differences from the mock (the current look wins):

- Wide sidebar: the fold button sits in its own top row above the nav items and the resize edge is a thin line; colours, spacing and row content are those of the app today, not of the mock. Nothing else moves against Before.
- Rail: the Inbox and Tasks badges are small pills at the top right of their icons and a project avatar carries its waiting count at the bottom right plus an amber dot at the top right; sizes and colours follow the app tokens, not the mock. The Tasks count in the 1100 px capture (9) is taken before the 180 px capture adds its long-title task, so it differs by one from the wide captures (10).
- 180 px: titles are cut with an ellipsis and the trailing items (count, state dot) stay visible; no horizontal scroll and no clipping of the badges seen in the capture.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From any screen, folding or unfolding the sidebar takes one click on a button that is in the same place in both modes.
- **SC-002**: The sidebar can be set to any width from 180 to 380 px and returns to the default with one double click; after a reload the width is the same.
- **SC-003**: With a 120-character task title at 180 px, 100 % of rows stay on one line with their trailing items visible and no horizontal scroll.
- **SC-004**: In the rail, a person can tell how many inbox items wait and which projects wait, without opening the sidebar (verified in light and dark at 1100 px).
- **SC-005**: Every item of the rail has a non-empty accessible name that includes its count or state.
- **SC-006**: No visual change in the wide sidebar other than the moved button and the resize edge, checked against the "before" captures.

## Assumptions

- The default width is 248 px: `Sidebar.css` has two competing rules (`nav.sidebar` 248 and `.sidebar` 232) and the more specific 248 is the one that wins today (the spec 020 resizer test uses 232 only as an example).
- The rail width stays 56 px and the 1100 px automatic switch (`useBreakpoints`) is unchanged.
- The Tasks badge shows all tasks (the same number the wide sidebar shows next to "Tareas").
- Keyboard focus rules of the resizer (focus handoff when it disappears) are those of spec C; the fallback focus is the fold button.
- Specs B, D and E run in parallel; conflicts in `Sidebar.tsx` are resolved at merge time, which is why this spec avoids touching ordering, grouping and row content beyond the title truncation.
