# Feature Specification: Generic resizer, keyboard-safe dialogs and ⌘K palette (Spec C of the 2026-12 rebump)

**Feature Branch**: `020-generic-resizer`

**Created**: 2026-12-03

**Status**: Draft

**Input**: Row "C · Resizer genérico" of `docs/redesign/specs-plan.md` (kept outside the repo, untracked in the main checkout): "Generalizar `TreeResizer` a `ui/` (arrastre, flechas y Inicio con `tabindex=0`, doble clic, ancho recordado); trampa de foco y `aria-modal` en diálogos; foco conservado tras re-render; ⌘K con flechas, Intro y tareas". Language: English, Spanish UI strings quoted.

**Fidelity rule** (section "Fidelidad al aspecto actual"): the mock `rebump-2026-12.html` is a structure-and-flow mock, not a pixel guide. Wherever it differs from the current app on something this spec does not ask to change, **the current app wins**. In particular the resizer keeps today's look (a thin grab strip whose 2 px line shows on hover, focus and while dragging) and the dialogs keep today's look.

**Boundaries**: This spec does **not** touch `styles.css`, the theme, `i18n.ts` or `useWidth.ts` (owned by spec 019, branch `019-rebump-tokens-vocabulary`); new strings are inline `t("…")` keys. It does **not** edit `Sidebar.tsx` (spec A), the chat/terminal split (spec B) or the Office. No version bump.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One resizer, same behaviour everywhere (Priority: P1)

A person resizes a panel with the mouse or the keyboard and finds the same behaviour on every resizable panel: drag the edge, nudge with the arrow keys, jump to the limits with Home and End, double-click to go back to the default, and the width is remembered the next time. Today only the file tree has this, built into one component that only works for that panel; specs A (sidebar, 180–380 px) and B (chat/terminal split, files panel) need the same pattern on other edges. This story turns it into a generic component that any panel can use, and moves the file tree onto it without changing how the tree looks or behaves.

**Why this priority**: it is the piece other specs (A, B) depend on, and the only part of the row that has a visible regression risk (the file tree must stay exactly as it is).

**Independent Test**: In a task screen, drag the file tree edge, use the keyboard on it and reload; everything behaves as before. Separately, a test mounts the generic component with other limits, edge and storage key and checks the same behaviours.

**Acceptance Scenarios**:

1. **Given** the file tree is open at its default width, **When** the person drags its left edge to the left, **Then** the tree gets wider, follows the pointer without lag, stops at its maximum and never leaves less than the minimum room for the main column.
2. **Given** the tree edge has keyboard focus, **When** the person presses ←, →, Shift+←, Shift+→, Home or End, **Then** the width changes by 16 px, 48 px, or jumps to the minimum or maximum, respecting the direction of the edge (← widens a panel on the right of the screen).
3. **Given** the person changed the width, **When** they reload the app or reopen the task, **Then** the width is the one they left; **When** they double-click the edge, **Then** it goes back to the default and that is remembered too.
4. **Given** the generic component is configured for a panel on the left (e.g. the future sidebar, 180–380 px, default 232), **When** the person drags or uses the keys, **Then** → widens it and its width is remembered under its own key, not the tree's.
5. **Given** a drag is in progress, **When** the panel is hidden or the pointer capture is lost, **Then** the drag ends cleanly, the width in effect is saved and the text selection / cursor override is removed.
6. **Given** a screen reader, **When** the edge is focused, **Then** it is announced as a vertical separator with its label, current value, minimum and maximum, and what it controls.

---

### User Story 2 - Dialogs that keep the keyboard inside (Priority: P2)

A person using only the keyboard opens any dialog and cannot Tab out of it, Escape closes it and focus goes back to what opened it. Today the shared dialog already does this; this story makes it true for every overlay that presents itself as a dialog and proves it with tests, instead of relying on the audit's finding that it "was lost in places".

**Why this priority**: accessibility fix with no visual change; smaller than story 1 because the shared dialog already covers most cases.

**Independent Test**: Open each dialog in the app, press Tab 15 times and check focus never leaves it; press Escape and check focus returns to the trigger.

**Acceptance Scenarios**:

1. **Given** any dialog opened from the app, **When** the person presses Tab or Shift+Tab repeatedly, **Then** focus cycles inside the dialog and the rest of the app is reported as inert to assistive technology (`aria-modal`).
2. **Given** a dialog is closed with Escape, the close button or an action, **Then** focus returns to the control that opened it, if it still exists.
3. **Given** the update notice popover (today marked as a dialog without trap, `aria-modal` or Escape), **When** it is open, **Then** it is either a proper dialog or a plain disclosure (not announced as a dialog), closes with Escape and returns focus to its button.

---

### User Story 3 - Focus survives re-renders (Priority: P2)

A person using the keyboard keeps their place when the screen updates: the control they were on is still focused after a list refreshes, a panel collapses or a dialog closes. Where the focused control itself disappears (e.g. the resizer of a tree that is hidden), focus moves to a predictable neighbour (the control that toggled it) rather than to the page body.

**Why this priority**: the audit measured the focus falling to the page body after common actions; it is invisible to mouse users but blocks keyboard-only use.

**Independent Test**: With the keyboard only, hide the file tree while the resizer is focused; collapse and expand panels; resolve an inbox item. Focus never ends on the page body.

**Acceptance Scenarios**:

1. **Given** the tree resizer has focus, **When** the tree is hidden (shortcut or button), **Then** focus lands on the control that shows the tree again, or on the main area, never on the page body.
2. **Given** a list with keyed rows (sidebar, inbox) and one row focused, **When** the list refreshes from the daemon, **Then** the same row (same key) keeps focus and scroll position.
3. **Given** focused row disappears (e.g. task done), **When** the list refreshes, **Then** focus moves to the next row, or the previous one if it was last, or to the list itself if empty.

---

### User Story 4 - ⌘K palette with arrows, Enter and tasks (Priority: P3)

A person presses ⌘K and gets a list of actions and tasks they can filter by typing, move through with ↑/↓, and run with Enter. Today only ⌘P exists and it lists files. The mock draws ⌘K as "Escribe un comando o una tarea" with navigation commands (Bandeja, Tablero, Nueva tarea, Ajustes, Logs) and every task as "KEY · title".

**Why this priority**: biggest piece and the most separable from the resizer; it is a new component and a new shortcut, so it carries its own risk of overlapping with spec 019 (shortcuts vocabulary). It can ship alone or move to its own spec.

**Independent Test**: Press ⌘K, type part of a task title, press ↓ then Enter: the task opens. Press ⌘K, type "ajus", Enter: Settings opens.

**Acceptance Scenarios**:

1. **Given** the app is open anywhere, **When** the person presses ⌘K (Ctrl+K off macOS), **Then** a modal palette opens with the input focused and the first result selected; **When** they press Esc, it closes and focus returns where it was.
2. **Given** the palette is open, **When** the person types, **Then** the results filter case- and accent-insensitively over commands and tasks; ↓/↑ move the selection (wrapping), the selected result is scrolled into view, and Enter runs it.
3. **Given** a task result, **When** it runs, **Then** that task opens in its chat view.
4. **Given** a filter with no match, **Then** the palette says "Sin resultados" and Enter does nothing.
5. **Given** the palette, **Then** it is exposed as a combobox with a listbox of options and `aria-selected` on the active one, and reuses the shared dialog behaviour (story 2).
6. **Given** ⌘P, **Then** it still opens the file finder unchanged.

---

### Edge Cases

- Window narrower than minimum + main-column room: the resizer clamps to what fits and never produces a width below its minimum.
- A stored width outside the limits (older version, edited storage, storage unavailable): it is clamped on read; if storage throws, the panel uses the default and keeps working in memory.
- Two panels with different storage keys never overwrite each other's width.
- Pointer drag over an iframe or terminal: they must not swallow the pointer events during the drag.
- Right-to-left or reversed edge (panel on the right vs the left): direction is a parameter of the component, not guessed.
- A repeated key press (key held) changes the width continuously; each change may write its few bytes to storage.
- ⌘K while a dialog is already open: the palette replaces nothing; it opens only if no other modal is open, otherwise nothing happens.
- A palette with hundreds of tasks stays responsive and shows a capped number of results (the mock shows 9).

## Requirements *(mandatory)*

### Functional Requirements

**Generic resizer (story 1)**

- **FR-001**: The system MUST provide one reusable resizer component, in the shared UI folder (`app/src/components/ui/`, exported from its index), that works for any panel given its limits (minimum, maximum, default), the edge it sits on (which side grows when dragging), the control it labels and a label; the width is remembered through a shared storage helper keyed per panel (the caller persists on change).
- **FR-002**: The resizer MUST support dragging with the pointer, with the new width applied live while dragging and committed (and stored) once on release.
- **FR-003**: The resizer MUST be reachable with Tab and support ←/→ (16 px), Shift+←/→ (48 px), Home (minimum) and End (maximum), with the direction following the edge, and MUST be exposed as a vertical separator with label, current/min/max values and the controlled panel.
- **FR-004**: Double-click MUST restore the default width and store it.
- **FR-005**: The chosen width MUST be remembered per panel across reloads, tolerating missing or blocked storage, and MUST always be clamped to the limits (and to the room the main column needs, when the caller gives it).
- **FR-006**: The file tree in the task screen MUST use the generic component with the same limits (180 / 260 / 640 px), the same keys and the same remembered value as today, so an existing stored width keeps working. Its look, hit area and hover/focus line MUST NOT change.
- **FR-007**: Ending a drag MUST also happen when the panel unmounts or pointer capture is lost, leaving no cursor override or selection lock behind.
- **FR-008**: The component MUST NOT require changes to the global stylesheet, the theme or the i18n catalogue; its CSS lives next to it and its strings are inline.

**Dialogs and focus (stories 2, 3)**

- **FR-009**: Every overlay that identifies itself as a dialog MUST trap Tab/Shift+Tab, be marked modal, close on Escape and return focus to its opener; overlays that are not modal (the update notice) MUST NOT claim to be dialogs, and MUST still close on Escape and return focus to their button.
- **FR-010**: When the focused control is removed by a re-render (panel hidden, row gone), focus MUST move to a defined fallback (the control that toggled it, the next row, or the container) and never rest on the page body.
- **FR-011**: Keyed lists that refresh from the daemon MUST keep focus and scroll on the same key across refreshes. Covered lists: the sidebar task list, the inbox list and the tree toggle; each gets a test first and is fixed only if the test fails.

**⌘K palette (story 4)**

- **FR-012**: ⌘K (Ctrl+K elsewhere) MUST open a modal command palette with an input, a result list, ↑/↓ (wrapping), Enter and Esc; ⌘P (file finder) MUST stay as it is.
- **FR-013**: The palette MUST list the app's navigation and global commands that exist today and one result per task ("KEY · title"), filtered by what is typed, capped, with "Sin resultados" when empty.
- **FR-014**: Actions belonging to other specs (e.g. approve plan, reopen task, start preview) are NOT part of this spec: the palette MUST let those specs register their own commands without editing the palette.
- **FR-015**: New shortcuts MUST be added through the existing shortcut registry so they show in Settings → Shortcuts, without changing spec 019's files beyond what that registry needs. (Decided, Q1 = A: story 4 stays in this spec as its last, separable story.)

**Evidence (from the plan's "Pantallazos de referencia: obligatorios")**

- **FR-016**: This spec MUST carry before / target / after screenshots as described in the section below, with any difference from the target annotated with its reason.

### Key Entities

- **Resizable panel**: a panel with a width the person can change; has minimum, maximum, default, the edge it grows from, and a remembered value.
- **Palette entry**: a command or a task shown in ⌘K; has a label, an optional shortcut hint, and an action; commands can be registered by any feature.

## Screenshots: before, target, after *(required by the rebump plan)*

- **Before** (current app): `docs/redesign/despues/QuickOpen-claro.png` / `-oscuro.png` (⌘P and dialog look), `Ajustes-*`, `Logs-*` (dialog/overlay screens), `Tarea-chat-*` (task screen with the file tree). A fresh capture of the tree edge (hover and focus) comes from `app/e2e/screens.spec.ts`.
- **Target** (structure only; stored in `docs/redesign/objetivo/C-<state>.png` when produced): crop of the mock's ⌘K palette (normal, filtered, empty; light and dark), the sidebar edge and the split edge showing the resizer pattern. The mock's colours do not govern.
- **After**: same captures regenerated with Playwright (`DELILAH_SCREENS`) after implementing; the file tree must look identical to **Before**.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The file tree behaves identically before and after: same limits, same keyboard steps, same double-click and same stored width; a width stored by the previous version is read unchanged.
- **SC-002**: A second panel (another edge, limits and storage key) can be made resizable by supplying only configuration, with no new resizer-specific behaviour code; one automated test proves it with different values.
- **SC-003**: With keyboard only, in every dialog of the app, pressing Tab (number of its controls + 3) times never moves focus outside it, and Escape returns focus to the opener in 100% of the dialogs.
- **SC-004**: In the keyboard-only scenarios of story 3, focus is never on the page body after the action.
- **SC-005**: A person can reach any task from anywhere with ⌘K, the typed text and Enter (the best match is preselected), and run a navigation command the same way.
- **SC-006**: No pixel differences in the file tree and dialogs between "before" and "after" captures, except those annotated.
- **SC-007**: The existing test suites for the tree, session width and dialogs still pass, and every new behaviour has a test written first.

## Assumptions

- The shared UI folder is `app/src/components/ui/`; `app/src/ui/` does not exist and the plan names the same folder.
- This spec ships the generic component and migrates only the file tree; spec A adopts it for the sidebar and spec B for the chat/terminal split and the files panel, each in its own change.
- The tree's width limits and storage key stay where they are today (session helpers); the generic component receives them as configuration, so the stored value stays compatible.
- The shared dialog already provides trap, `aria-modal`, Escape and focus return; the work there is verifying every dialog goes through it, closing the update-notice gap and adding tests.
- The palette lists today's navigation commands (inbox, board, new task, settings, logs, file finder) plus tasks; commands tied to unbuilt features are added by their own specs through registration.
- Strings are Spanish inline `t()` keys; new keys are not added to the spec 019 catalogue.
- Nothing here touches the daemon or its HTTP API.

## Decisions

- **Q1 (scope), decided A**: the ⌘K palette stays in this spec as its last, separable story (P3). If it overlaps spec 019's shortcut vocabulary at merge time, it is the first thing to split out.
