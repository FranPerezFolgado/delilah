# Feature Specification: Rebump states: empty states, errors and accessibility (Spec J)

**Feature Branch**: `027-rebump-states-a11y`
**Created**: 2026-12-08
**Status**: Approved (autopilot)
**Input**: Spec J of `docs/redesign/specs-plan.md`: "Bandeja, tablero, Oficina y proyecto vacíos; sin conexión con el daemon (barra de estado «reintentando», aviso con «Reintentar», `aria-live`); `gh` sin sesión; Jira sin conectar; estado no solo por color (rombo = error, cuadrado = pausa, anillo = hecho, `aria-label` en los puntos)". Zone: cross-cutting in `app/src`, `styles.css`. The mock `rebump-2026-12.html` (selector "Estado") is structure only: **the current app look wins**, and the Office art does not change.

## What exists today (from specs 0 and A–E and earlier work)

| Item | Today | Gap this spec closes |
|---|---|---|
| Inbox empty | `.ib-empty` "Nada te espera" with a way to the board | none |
| Board empty | `FirstRun` when there are no projects and no tasks | projects but zero tasks shows only zero columns |
| Project view empty | "Ninguna tarea activa." and a "Nueva tarea" button that preselects the project | none: covered (add a test if missing) |
| Sidebar, project without tasks | a bare header | nothing says it is empty |
| Office empty | "Ningún agente trabajando" (global, floor) | the global one does not say what will appear |
| Disconnected | banner (`role="alert"`, "Reintentar ahora"), status bar "reintentando…" (`role="status"`), content inert | status bar says "Conectado" before any answer; no retry once the banner is closed; data is not re-fetched on reconnect |
| `gh` signed out | PR tab notice with headline, fix, "Abrir una terminal", "Reintentar" | none: covered |
| Jira not connected | connect form with no statement; import dialog says "Jira no está conectado." and stops | no statement; no way to connect from the dialog |
| Status by colour | `StatusBadge` has text; most dots differ only by colour and have no name | shapes and names |

## User Scenarios & Testing

### User Story 1 - Status is readable without colour (P1)

A user who cannot tell the colours apart, or uses VoiceOver, knows the state of every task, session, PR and check.

**Independent test**: view the sidebar with tasks in error, paused, done, running and waiting, in greyscale.

1. **Given** a status dot for error, **then** it is a diamond; for paused, a square; for done/passed, a ring; running, waiting and neutral stay circles.
2. **Given** any dot that is the only carrier of a state, **then** it (or the control that contains it) has an accessible name that says the state.
3. **Given** a sidebar task row, **then** its accessible name includes key, title and status.

### User Story 2 - A lost daemon is clear and recoverable (P1)

1. **Given** the app has had no answer from the daemon yet, **then** the status bar says "Conectando…", not "Conectado", and the content is not disabled.
2. **Given** the daemon is unreachable and the banner has been closed, **then** the status bar still offers a retry.
3. **Given** the daemon comes back, **then** the data on screen is fetched again without waiting for the 30 s refresh.

### User Story 3 - Empty screens say what to do next (P2)

1. **Given** projects but no tasks at all, **then** the board shows "Aún no hay tareas" with "Nueva tarea" and "Traer de Jira" instead of empty columns.
2. **Given** a project with no active tasks, **then** its view offers "Nueva tarea" for that project (already true; kept).
3. **Given** a project with nothing in it, **then** its sidebar section says "Sin tareas".
4. **Given** the global Office with nobody working, **then** it says that agents will appear at their desks when they work.

### User Story 4 - Jira not connected leads to connecting (P3)

1. **Given** Jira was never connected, **then** the Jira view says so above the connect form, and that Delilah only reads and keeps the token in the Keychain.
2. **Given** the import dialog finds Jira not connected, **then** it offers "Conectar Jira", which closes the dialog and shows the Jira connect form (an unreachable Jira already offers "Reintentar").
3. **Given** the Jira view fails to load, **then** the error is announced (`role="alert"`) and has "Reintentar".

### Edge Cases

- A board filtered to nothing (project or text filter) keeps its columns: it is not empty.
- Tasks still loading show the skeleton, never the empty state.
- Closing the disconnected banner must not hide the state: the status bar keeps it.
- A CI state of "none" shows no dot.

## Requirements

- **FR-001**: Every status dot MUST encode error as a diamond, paused as a square, done or passed as a ring; other tones (including a pending check) are filled circles. Colours and sizes stay as today. The Jira "in progress" dot keeps its half fill, which is already a shape of its own. The pseudo-dot of `StatusBadge` follows the same shapes.
- **FR-002**: Dots without adjacent text saying the same MUST have an accessible name (and tooltip): sidebar (rows, session rows, folded group summary), task tabs, task session list, PR badge, PR check rows, menu bar popover, the Office floor counter. A control with its own accessible name (sidebar rows and group headers) includes the states in that name. A dot beside text that says the state stays hidden from assistive tech.
- **FR-003**: The shape rules and the named dot MUST live in one shared place, not be repeated per component.
- **FR-004**: The status bar MUST show "Conectando…" until the first successful answer, and offer "Reintentar" while disconnected; the connection text stays in a polite live region.
- **FR-005**: On a disconnected → connected transition the app MUST re-fetch its shell data (tasks, inbox, projects, PRs); views with their own fetch already refresh when the live feed reconnects.
- **FR-006**: The board with projects, no tasks and not loading MUST show an empty state with "Nueva tarea" and "Traer de Jira" (opens the Jira view).
- **FR-007**: The project view MUST keep offering "Nueva tarea" (preselecting the project) when it has no active tasks.
- **FR-008**: A sidebar project section with no tasks, backlog, done tasks or sessions MUST say "Sin tareas".
- **FR-009**: The global Office empty message MUST add one explanatory line; art, layout and animations do not change.
- **FR-010**: Jira not connected / unreachable / load error MUST behave as in User Story 4.
- **FR-011**: Every new string has its English entry. No daemon or API change.

## Out of scope

`gh` signed-out handling (already complete), contrast and tokens (spec 019), focus and keyboard (spec 020), parent/subtask screens (spec 026, running in parallel), mobile.

## Success Criteria

- **SC-001**: The five task states are distinguishable in a greyscale screenshot.
- **SC-002**: Each dot listed in FR-002 is found by a test through its accessible name.
- **SC-003**: Each state of User Stories 2–4 has a component test.
- **SC-004**: `npx tsc --noEmit` and `npx vitest run` pass; result screenshots in light and dark for the new states.

## Screenshots

Before: `docs/redesign/despues/` (`Tablero-*`, `QuickOpen-*`, `Ajustes-*`). Target: the mock states "Vacío", "Sin conexión", "Sin Jira" (untracked mock in the main checkout, not committed). Result: Playwright captures added to `app/e2e/screens.spec.ts`.
