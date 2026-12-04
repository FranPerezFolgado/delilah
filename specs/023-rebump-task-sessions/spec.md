# Feature Specification: Task screen — sessions and terminal (Spec B of the 2026-12 rebump)

**Feature Branch**: `023-rebump-task-sessions`

**Created**: 2026-12-03

**Status**: Draft

**Input**: Row "B · Tarea: sesiones y terminal" of `docs/redesign/specs-plan.md` plus its section "Fidelidad al aspecto actual" (both kept outside the repo, untracked in the main checkout, read-only at `/Users/franpf/dev/projects/delilah/docs/redesign/`), the structure mock `rebump-2026-12.html`, and the task-screen findings of `usability-independent.md` (P0-3, P1-11) and `audit-findings.md` (P0-2, P0-3, P1-3, P1-6). Language: English, Spanish UI strings quoted.

**Fidelity rule**: the mock is a structure-and-flow mock, not a pixel guide. Wherever it differs from the current app on something this spec does not ask to change, **the current app wins**. In particular **the Office look does not change**: one floor per task, one character per session, the pixel-art room (wooden floor, windows, board, shelf, coffee machine, sofa, seated characters with the text under each desk), the tool colours (Edit, Read, Command, Delegation, Other), the legend, the animations and the Office | Flow selector stay as they are today. The mock draws block figures only to show *where* things go.

**Boundaries**: Zone is `TaskScreen.tsx`, `TaskTabs.tsx`, `SessionChain.tsx`, `SessionViewSwitch.tsx`, plus the wiring they need in `TaskHeader.tsx`, `AutopilotControls.tsx`, `AskCard.tsx`, `PreviewControl.tsx`, `playground/OfficeTab.tsx` (entry point only, not its art), `app/src/editor/session.ts` (tab model), `app/src/phases.ts` (read-only helpers) and the matching `app/src/i18n/*/` files. Out of scope: sidebar and shell (spec A), inbox and board (spec D), PR review contents (spec E), parent tasks and subtasks (spec I, later), the Office art, the daemon. Depends on spec 0 (#59: tokens, vocabulary) and spec C (#60: generic resizer in `ui/`, ⌘K palette), both already in this branch. The PR targets `rebump-2026-12`. No version bump.

## Screenshots: Before / Target / Result *(mandatory for this spec)*

| State | Before (today) | Target (structure only, from the mock) | Result (after implementing) |
|---|---|---|---|
| Task, chat, dark and light | `docs/redesign/despues/Tarea-chat-{oscuro,claro}.png` | `docs/redesign/objetivo/B-chat-{oscuro,claro}.png` | `app/e2e` screens run with `DELILAH_SCREENS` |
| Task, terminal | `despues/Tarea-zsh-*.png` | `objetivo/B-terminal-*.png` | idem |
| Split (Dividir), 1360 and 1100 px | none (does not exist) | `objetivo/B-dividir-*.png` | idem |
| Phase popover and Autopilot chip | `despues/Tarea-tarea-*.png` | `objetivo/B-fases.png`, `objetivo/B-autopiloto.png` | idem |
| Menu ⋯ (running and done), with Undo toast | none | `objetivo/B-menu-*.png` | idem |
| Files with icons and editor | `despues/Tarea-cambios-*.png` (nearest) | `objetivo/B-archivos-*.png` | idem |
| Preview tab (stopped / running) | none | `objetivo/B-vista-previa-*.png` | idem |
| Finished session, read-only | none | `objetivo/B-solo-lectura.png` | idem |
| Task done, "Reabrir" banner | none | `objetivo/B-hecha.png` | idem |
| Office (unchanged look) and task Office with Office \| Flow | `docs/images/playground-{dark,light}.png` | `objetivo/B-oficina-tarea.png` (placement only) | Office pane must match `playground-*` pixel-for-pixel in art |

**Capture status (WP-06):** not captured. Target crops (`objetivo/B-*.png`) and Result captures were not made: the `screens.spec.ts` run covers only the existing screens, the new states (Dividir, Undo toast, read-only session, Preview) need real agent sessions, and the Target crops need a separate Playwright pass over the mock. Left for the phase review (T031) or a follow-up; no image is faked.

Target crops are cut from the mock with Playwright and saved under `docs/redesign/objetivo/` (that folder is committed with this spec; the rest of `docs/redesign/` stays untracked). A difference between Result and Target is accepted only if it is written next to the Result with its reason; a difference in the Office art is never accepted.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Two-row header with a calm, stable layout (Priority: P1)

A person opens a task and sees a header in two rows. Row 1 holds the key, a one-line title (full title in a tooltip), the status, the agent, the compact phase indicator, the Autopilot chip when active, and the ⋯ menu. Row 2 holds the tabs: the open sessions first, then Changes, PR, Files and (only when running) Preview, with Chat | Terminal | Dividir and the context-panel toggle fixed on the right. Nothing jumps between tabs, and the session switch is never pushed out of view when there are many sessions.

**Why this priority**: it is the frame every other story hangs on, and it fixes the audited overload (P1-3) and the overflowing session bar (usability P0-3).

**Independent Test**: open a task with 1, 3 and 8 sessions at 1360 and 1100 px; the switch stays visible, sessions scroll or fold into a "▾" menu, and no control changes position between the Task, a session, Changes and PR tabs.

**Acceptance Scenarios**:

1. **Given** a task with a very long title, **When** the screen renders, **Then** the title takes one line with ellipsis and the full title is available in a tooltip.
2. **Given** 8 open sessions at 1100 px, **When** the bar overflows, **Then** the Chat | Terminal | Dividir switch and the context toggle remain visible at the right and the sessions scroll (or fold into a menu) on their left.
3. **Given** I switch between the Task, a session and Changes, **When** the tab changes, **Then** the status, agent, phase indicator and ⋯ stay in the same place.
4. **Given** the daemon reports a task in error, **When** I read the header, **Then** the status is a single control (not a raw git error); the technical detail is behind a "Detalles" disclosure.

---

### User Story 2 - Phases as one compact indicator; only live sessions have tabs (Priority: P1)

The phase bars become one indicator "Fase · n/5" (for example "Implementar · 3/5") that opens a popover listing the five phases with their state (terminada, en curso, pendiente) and, for phases that have a session, "Abrir" or "Ver sesión". Only live sessions are tabs. When a session ends it closes, stays in the popover, and is reopened as a **read-only** tab ("Sesión terminada: solo lectura", with "Reabrir fase" that creates a new session carrying the context).

**Why this priority**: the audit shows a header with too many controls and tabs for sessions that are over; this is the core "sessions" behaviour of the spec.

**Independent Test**: end a session; its tab disappears, the popover shows it as terminada with "Ver sesión"; opening it shows a read-only tab; "Reabrir fase" starts a new live session.

**Acceptance Scenarios**:

1. **Given** the task is in Implementar, **When** I open the indicator, **Then** I see five rows with Especificar and Planificar terminada, Implementar en curso, Revisión pendiente, Hecho pendiente.
2. **Given** a finished session, **When** I choose "Ver sesión", **Then** a read-only tab opens with the transcript and no input; closing it removes the tab but not the entry in the popover.
3. **Given** a live session, **When** I close it, **Then** the existing confirmation for live Claude sessions still applies, and the primary session cannot be closed.
4. **Given** saving mode is off (a single session), **When** the screen renders, **Then** there is one session tab and the indicator still shows the five phases.

---

### User Story 3 - Chat | Terminal | Dividir with two different sessions, no side panel (Priority: P1)

The switch gains **Dividir**: two different sessions side by side, with a draggable divider (arrows, Home/End, double-click to reset, width remembered, using the generic resizer of spec C). By default the left pane is the chat of the current session and the right pane is the terminal of another session chosen from a "Junto a …" selector. Dividir hides the context side panel so each pane keeps a usable width. "Detalle" of the chat (what today shows inline) moves to the context side panel.

**Why this priority**: it is one of the two big bets of the rebump and the audit measured the old proposal leaving the chat at 402 px.

**Independent Test**: at 1360 and 1100 px, enable Dividir with two sessions; both panes are at least 360 px wide and neither shows clipped controls; the divider works with mouse and keyboard and survives a reload.

**Acceptance Scenarios**:

1. **Given** a task with two or more sessions, **When** I choose Dividir, **Then** I see session A's chat and session B's terminal, and the context panel is not shown.
2. **Given** only one session exists, **When** I look at the switch, **Then** Dividir is disabled with the reason in its tooltip ("Necesitas dos sesiones").
3. **Given** I drag the divider or press ArrowLeft/ArrowRight, **When** I reload, **Then** the proportion is restored; double-click resets it to 50/50.
4. **Given** a turn is running in the chat, **When** I switch Chat to Terminal, **Then** the existing confirmation still appears.
5. **Given** I open the context panel from Chat view, **When** I look for "Detalle", **Then** it is there, not inline in the conversation.

---

### User Story 4 - Office as a navigation level, out of the tab row (Priority: P2)

The "Oficina" tab leaves the tab row. The task's Office is reached from ⋯ → "Oficina de la tarea" and from the global Office (a floor per task; click a floor to open that task's Office; click a character to open that session's terminal). The task's Office keeps today's Office | Flow selector. **The art, animations, colours and legend do not change.**

**Why this priority**: it removes a tab that duplicated the global "Playground" view (audit P1-6) while preserving the Office the user likes.

**Independent Test**: the tab row has no Oficina tab; ⋯ → "Oficina de la tarea" shows the same pixel-art room as today with the Office | Flow selector; a visual comparison of the room against `docs/images/playground-*.png` finds no change in the art.

**Acceptance Scenarios**:

1. **Given** any task, **When** I open ⋯, **Then** "Oficina de la tarea" is listed and opens that task's Office in the content area.
2. **Given** the global Office, **When** I click a task's floor, **Then** I land on that task's Office with Office | Flow.
3. **Given** the task's Office, **When** I click a character, **Then** that session opens in its terminal.
4. **Given** the existing Office tests, **When** they run, **Then** they pass unchanged.

---

### User Story 5 - Autopilot chip with a trail and Pause (Priority: P2)

When Autopilot is on, a chip "Autopiloto · n/4" appears in the header. It opens a popover with the trail of what it did on its own ("Spec aprobada sola 14:02", "Plan aprobado solo 14:10", "Implementando", "Abrirá el PR al terminar") and a "Pausar autopiloto" button. It states when it will stop ("Se detiene y te avisa si hay un permiso, una pregunta o un error").

**Why this priority**: today the controls are two toggles in a button; the trail makes Autopilot trustworthy.

**Independent Test**: with Autopilot on, the chip shows the correct n/4; Pausar turns it off through the existing action and the chip disappears; with it off, no chip.

**Acceptance Scenarios**:

1. **Given** Autopilot on and two steps done, **When** I open the chip, **Then** two steps are checked with their times, one is in progress, one pending.
2. **Given** the popover is open, **When** I press "Pausar autopiloto", **Then** Autopilot is turned off and a toast says I decide the next step.
3. **Given** Autopilot is off, **When** I open ⋯, **Then** I can turn it on (the "Ahorro" switch lives there too, under one name, per the vocabulary of spec 0).

---

### User Story 6 - Files with extension icons and a clear editor (Priority: P2)

The Files tab shows the tree with an icon per file extension and the open files as editor tabs with the same icon, unsaved marker and "Guardar ⌘S". The set of icons is an open question (see Questions).

**Why this priority**: it is in the plan row, but it is cosmetic, so it follows the structural stories.

**Independent Test**: open files of types ts, tsx, rs, json, md, css, toml, html, sh, sql, lock, png; each shows its icon in the tree and in its tab; an unknown extension shows the neutral icon; icons never rely on colour alone (the label inside the badge differs).

**Acceptance Scenarios**:

1. **Given** the Files tab, **When** I view the tree, **Then** each file row has an icon by extension and folders keep their folder icon.
2. **Given** an unsaved file, **When** I look at its tab, **Then** it shows the unsaved marker instead of ×; the save button is enabled.
3. **Given** the file changed on disk while editing, **When** it is detected, **Then** the existing banner offers "Recargar" and "Conservar la mía" (behaviour as today).

---

### User Story 7 - Preview tab only when it runs (Priority: P2)

"Vista previa" is a tab only while the preview is running. It is started from the side panel or from ⌘K ("Iniciar vista previa") and stopped from its own tab or the side panel. A stopped preview has no tab.

**Why this priority**: removes a permanent tab for a feature used occasionally.

**Independent Test**: with the preview stopped there is no Vista previa tab; start it from the side panel and ⌘K: the tab appears with the URL and Parar/"Abrir en el navegador"; stop it and the tab closes.

**Acceptance Scenarios**:

1. **Given** no preview command is configured, **When** I look at the side panel and ⌘K, **Then** the action is disabled or hidden with the reason.
2. **Given** a preview starts, **When** it is running, **Then** its tab shows the address and the app embedded or an "Abrir en el navegador" action.
3. **Given** a preview fails to start, **When** the daemon answers an error, **Then** the message is shown near the action, not as a raw error.

---

### User Story 8 - ⋯ menu: reopen, mark as done with Undo, open Office (Priority: P2)

A real ⋯ menu (with an accessible name, not a loading-looking "···") offers: "Marcar como hecha" (with an Undo toast), "Reabrir tarea en Implementar" and "…en Revisión" (only when the task is done or in Revisión/Implementar as the plan states), "Oficina de la tarea", "Copiar nombre de rama", "Archivar" and the destructive "Eliminar tarea…" (kept from today). "Marcar como hecha" is no longer the permanent primary button of the header.

**Why this priority**: removes the always-visible destructive-ish primary action (usability P1-11) and gives a reversible path.

**Independent Test**: mark a task done: toast with "Deshacer" for a few seconds; Undo restores phase and status. Reopen a done task into Implementar: the task is in Implementar and an agent session resumes.

**Acceptance Scenarios**:

1. **Given** a task in Revisión, **When** I choose "Marcar como hecha", **Then** it is done and an Undo toast restores the previous phase and status.
2. **Given** a done task, **When** I choose "Reabrir tarea en Revisión", **Then** the task returns to Revisión and the banner "Tarea hecha" disappears.
3. **Given** the menu is open, **When** I press Escape, **Then** it closes and focus returns to the ⋯ button.

---

### User Story 9 - Questions answered in the chat (Priority: P3)

When the agent asks a question with options, the question card appears in the chat itself with the options as buttons (and free text), not only next to the terminal; answering from either place has the same effect, and the card is gone from both.

**Why this priority**: removes the need to switch to the terminal to answer.

**Independent Test**: with a pending question, the card shows in Chat view with the options; choosing one answers it; the Terminal view shows no leftover card.

**Acceptance Scenarios**:

1. **Given** a pending question with three options, **When** I am in Chat view, **Then** I see the card with three option buttons and a free-text field.
2. **Given** I answer, **When** the answer is sent, **Then** the card disappears in all views.

---

### Edge Cases

- Task with no sessions yet (setup running, "starting" placeholder): header and tabs render; no phase popover entries with sessions.
- A parent task (spec I) uses this screen differently; this spec must not break it: its tabs and header stay as today until spec I.
- A project session (not a task session) keeps opening in terminal and is unaffected by Chat | Terminal | Dividir except for the Dividir pairing.
- Window below 900 px: the session bar scrolls; the switch stays visible; Dividir is hidden below 900 px (single column), with the reason in a tooltip.
- Deep links and persisted UI state from the old tab model (a saved "Oficina" tab) must open a valid tab (Task) instead of an empty screen.
- Keyboard: every new control (phase popover, Autopilot chip, ⋯ menu, switch, divider) is reachable and operable by keyboard; popovers close with Escape and return focus.
- Existing end-to-end tests match tab names by text; renamed or removed tabs update those tests in the same change (the known permission-card failure of `screens.spec.ts` is not part of this spec).

## Requirements *(mandatory)*

### Functional Requirements

**Header and tabs**

- **FR-001**: The header MUST have two rows: row 1 = key, one-line title with ellipsis and full-title tooltip, status, agent, phase indicator, Autopilot chip (when on), ⋯ menu; row 2 = tabs (open sessions, Changes, PR, Files, Preview when running) and, fixed to the right, Chat | Terminal | Dividir plus the context-panel toggle.
- **FR-002**: Controls in row 1 and the right group of row 2 MUST keep their position when switching tabs.
- **FR-003**: When sessions overflow the bar, the switch and context toggle MUST stay visible; sessions scroll or fold into a menu with a count.
- **FR-004**: Status MUST be one control; technical errors (git paths etc.) MUST be summarised in a sentence with the detail behind a disclosure (audit P0-3).
- **FR-005**: Existing tab semantics MUST be kept (roles, labels, closable rules, attention marks, dirty marks, overflow menu) for the tabs that remain.

**Phases and sessions**

- **FR-006**: The five phase bars MUST be replaced by one compact indicator "Fase · n/5" that opens a popover listing the phases and their state, with "Abrir" or "Ver sesión" where a session exists.
- **FR-007**: Only live sessions MUST have a tab. A session that ends MUST close its tab and remain reachable from the popover.
- **FR-008**: A finished session MUST open as a read-only tab with a visible "solo lectura" notice and "Reabrir fase" (new session with the previous context, via the existing session-reopen action).
- **FR-009**: The existing confirmations (close a live Claude session, switch Chat/Terminal during a turn) and the rule that the primary session cannot be closed MUST be kept.
- **FR-010**: `SessionChain` MUST keep working for saving mode (one session per step) and MUST show the same information as the popover rows or be folded into them without losing Abrir/Reabrir.

**Chat | Terminal | Dividir**

- **FR-011**: The session view switch MUST offer Chat, Terminal and Dividir; Dividir MUST show two *different* sessions (default: current chat + another session's terminal chosen in a selector) and MUST NOT show the context side panel.
- **FR-012**: The Dividir divider MUST use the generic resizer of spec C (drag, arrows, Home/End, double-click reset, remembered) with limits 25–75 %.
- **FR-013**: Each pane in Dividir MUST be at least 360 px wide at a 1100 px window and MUST NOT clip its own controls; below 900 px Dividir is unavailable.
- **FR-014**: Dividir MUST be disabled with a reason when fewer than two sessions exist.
- **FR-015**: The chat's "Detalle" (tool and thinking detail) MUST move to the context side panel and the conversation MUST show the summary level by default.
- **FR-016**: The terminal MUST show an explicit connecting state, an error state with "Reintentar" and "Ver logs", and use the theme terminal background also on its container and padding (audit P0-2).

**Office**

- **FR-017**: The "Oficina" tab MUST be removed from the tab row; the task's Office MUST open from ⋯ → "Oficina de la tarea" and from the global Office (floor per task).
- **FR-018**: The task's Office MUST keep the current Office | Flow selector and **MUST NOT change its art, animations, colours or legend**; the Office components and styles are not edited except for the entry point.
- **FR-019**: Clicking a character MUST open that session's terminal (kept as today).
- **FR-020**: A persisted tab state pointing to the removed tab MUST fall back to the Task tab.

**Autopilot**

- **FR-021**: When Autopilot is on, a chip "Autopiloto · n/4" MUST open a popover with the steps already done (with time), the current one and the pending ones, the stop conditions, and "Pausar autopiloto" (existing off action).
- **FR-022**: The two toggles in the header (Autopilot, Ahorro) MUST leave the header; both are controlled from the ⋯ menu and the context panel with the vocabulary of spec 0.

**Files and Preview**

- **FR-023**: The Files tab MUST show an icon by extension in the tree and in file tabs (see Question Q1 for the set); unknown extensions get a neutral icon; icons do not rely on colour alone.
- **FR-024**: "Vista previa" MUST be a tab only while the preview runs; it MUST be startable from the context side panel and from ⌘K, and stoppable from its tab and the side panel.

**⋯ menu**

- **FR-025**: The ⋯ control MUST be a menu button with an accessible name, keyboard operable (arrows, Escape, focus return), listing: Marcar como hecha, Reabrir tarea en Implementar, Reabrir tarea en Revisión, Oficina de la tarea, Copiar nombre de rama, Archivar, Eliminar tarea… (existing).
- **FR-026**: "Marcar como hecha" MUST show an Undo toast that restores the previous phase and status; "Reabrir tarea" into Implementar or Revisión MUST be offered when the task is done or in a later phase, and MUST use existing daemon actions only (no contract change).
- **FR-027**: A done task MUST show a banner "Tarea hecha" with the two Reabrir actions.

**Question card**

- **FR-028**: A pending agent question with options MUST be answerable from the chat (option buttons and free text); answering from any place MUST clear it everywhere.

**Quality**

- **FR-029**: All new strings MUST go through `t()` with es and en entries and use the glossary of spec 0 ("Fusionar", "En mi carpeta", "Copia aislada").
- **FR-030**: Existing tests for the touched components MUST be updated, and new behaviour MUST have tests; the Before / Target / Result screenshots MUST exist (see section above).
- **FR-031**: No daemon, API or database contract changes; no version bump.

### Key Entities

- **Task**: key, title, status, phase (Especificar, Planificar, Implementar, Revisión, Hecho), Autopilot state, preview state.
- **Session**: id, name, kind, live or finished, step (phase) it belongs to, whether it has a pending question.
- **Tab**: the task tab, a live session, a read-only finished session, Changes, PR, Files, Preview (only when running) and an open file.
- **Autopilot trail**: ordered steps with state and time, derived from what the daemon already reports.

## Clarifications

### Session 2026-12-03

Autopilot run: the user approved the spec and the defaults below; no questions were asked.

- Q: File icon set (Q1)? → A: A. Coloured rounded badges with a 1–2 letter label per extension, inline, no new dependency.
- Q: Dividir pairing (Q2)? → A: Current session's chat on the left, another session's terminal on the right, chosen from "Junto a …".
- Q: Undo of "Marcar como hecha" (Q3)? → A: reopen + set the previous phase; not offered if "done" already merged the PR.
- Q: Where do the Autopilot and saving-mode switches live (Q4)? → A: In ⋯ (checked items) and in the context panel.
- Q: "Eliminar tarea…" (Q5)? → A: Stays in ⋯ under a separator, with the same confirmation as today.

## Questions for the user (open decisions, each with a default)

- **Q1 – File icon set.** The plan says "decidir set de iconos". Options: (A) coloured rounded badges with a 1–2 letter label per extension, drawn inline as in the mock (no new dependency; works in both themes; not colour-only); (B) the Material icon theme or similar library (richer, adds a dependency and bundle size); (C) monochrome line icons by category (code, text, config, image). **Default: A.**
- **Q2 – Dividir pairing.** Default: current session's chat on the left, another session's terminal on the right, chosen from "Junto a …"; alternative: any view on either side. **Default: as the mock.**
- **Q3 – Undo of "Marcar como hecha".** The daemon has `done` and `reopen`, and `setPhase` (the user can move a task back). Default: Undo = reopen + set the previous phase; if the PR was already merged by "done", Undo is not offered. **Default: as stated.**
- **Q4 – Where Autopilot and saving mode switches live after leaving the header.** Default: in ⋯ (menu items with a check) and in the context panel. **Default: as stated.**
- **Q5 – Open-task menu vs Eliminar.** Keep "Eliminar tarea…" in ⋯ under a separator with confirmation as today. **Default: kept.**

## Success Criteria *(mandatory)*

- **SC-001**: At 1100 px and 1360 px, with 8 open sessions, the Chat | Terminal | Dividir switch is visible without scrolling in 100 % of the tested layouts.
- **SC-002**: In Dividir at 1100 px both panes are at least 360 px and show no clipped control.
- **SC-003**: The header has at most two rows and the title never wraps; no control changes position when switching among Task, a session, Changes and PR.
- **SC-004**: Ending a session removes its tab and it remains reachable from the phase popover in 100 % of cases.
- **SC-005**: A person can mark a task as done and undo it within the toast time, and reopen a done task into Implementar or Revisión, each in at most 2 clicks from the task screen.
- **SC-006**: The Office room is visually identical to today's (same art, colours and legend); the existing Office tests pass with no edits.
- **SC-007**: All new controls are reachable and operable with the keyboard alone, and popovers return focus to their opener when closed.
- **SC-008**: Every state in the screenshot table has a Before, a Target and a Result image, with every difference noted.
- **SC-009**: `cargo test` is unaffected and `npx tsc --noEmit` and `npx vitest run` pass for the touched components; the e2e failures are only the known pre-existing one.

## Assumptions

- Spec 0 and spec C are merged in the parent branch and provide the vocabulary, tokens and the generic resizer used here.
- "Live" and "finished" sessions come from fields the daemon already returns; the saving-mode phase-to-session mapping is derivable from the session list and phase.
- The Autopilot trail can be derived from the task's recorded history; if the daemon does not expose step times, the chip shows the steps without times (no contract change in this spec).
- Reopen into a specific phase uses `reopen` followed by `setPhase`.
- Preview, Autopilot, saving mode, session open/close/reopen, done and archive actions already exist in the daemon.
- The parent-task screen (spec I) is not changed here.
- Prior decisions kept: 72 (Chat | Terminal is per session), 77 (reopen after done, "Undo" after "Mark as done"), 104 (project sessions open in terminal). Decision 95 (a floor opens the task's "Oficina" tab) is **superseded** by FR-017: the floor opens the task's Office as a navigation level, no tab; it is recorded in `docs/decisions.md` when this lands.
- Defaults chosen for Q1–Q5 apply unless the user answers otherwise.
