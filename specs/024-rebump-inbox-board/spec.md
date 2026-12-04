# Feature Specification: Inbox and board (Spec D of the 2026-12 rebump)

**Feature Branch**: `024-rebump-inbox-board`

**Created**: 2026-12-03

**Status**: Draft

**Input**: Row "D · Bandeja y tablero" of `docs/redesign/specs-plan.md` (kept outside the repo, untracked in the main checkout), with the independent review `docs/redesign/usability-independent.md` (P0-1, P0-2, P1-1 to P1-4 and the inbox-row / board-card notes) and `docs/redesign/audit-findings.md` (P0-1, P1-1, P1-2, P1-4).

**Fidelity rule** (section "Fidelidad al aspecto actual"): the mock `rebump-2026-12.html` is a structure-and-flow mock, not a pixel guide. Where it differs from the app today on something this spec does not ask to change, **the current app wins** (type, colours, spacing, status badges, cards). Only structure, wording and behaviour listed below change.

**Boundaries**:
- In: the Inbox screen, the Board screen, the counters shown in the status bar, the sidebar's navigation counts, the Dock/menu-bar badge, and the daemon items that feed the Inbox.
- The sidebar is touched only for two things: attention-first ordering of its task list and the "Ver las N tareas…" row. Its width, folding, rail badge and title truncation are spec A.
- Not touched: the task screen (spec B), PR review and its contract fields (spec E; this spec adds its own, separate field), agent identity chips (spec H), subtasks (spec I), empty/offline/accessibility-by-shape states beyond what is listed here (spec J), the mobile UI (spec F reuses this Inbox later).
- Tokens, theme and glossary come from spec 0 (already merged); new copy uses its verbs («Fusionar», «Copia aislada»).
- No version bump.

## Screenshots *(mandatory for every redesign spec)*

| State | Before (current app) | Target (mock, structure only) | Result (after) |
|---|---|---|---|
| Inbox, dark / light | `docs/redesign/despues/Bandeja-oscuro.png`, `Bandeja-claro.png` | `docs/redesign/objetivo/024-bandeja.png` (crop of the mock's Bandeja) | captured with Playwright (`DELILAH_SCREENS`) at the end |
| Inbox empty | none today | `objetivo/024-bandeja-vacia.png` | idem |
| Inbox, item resolved and collapsed | none today | `objetivo/024-bandeja-resuelto.png` | idem |
| "Listo para revisar" detail | none today | `objetivo/024-listo-para-revisar.png` | idem |
| Board 1440 / 1280 | `despues/Tablero-*.png`, `Tablero1280-*.png` | `objetivo/024-tablero.png` | idem |
| Board 860 and edge indicators | none today | `objetivo/024-tablero-860.png` | idem |
| Status bar at 860 | none today | `objetivo/024-barra-estado-860.png` | idem |

The target crops `docs/redesign/objetivo/024-*.png` listed above are **to be produced** (not in the repo: `docs/redesign/` is untracked in the main checkout); the first implementation task only records which ones are needed. A difference between Result and Target is accepted only if it is noted with its reason in the pull request.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The Inbox is the whole queue (Priority: P1)

A person opens the Inbox to learn what needs them. Today a task in error, a branch problem or a review that is ready may not appear there, so "zero items" does not mean "all fine". After this change every state that blocks a human on a task is an Inbox item, with the same primary action the task screen offers.

**Why this priority**: it is the product's central promise ("the queue of what needs you") and the only P0 of the independent review that is about behaviour, not layout.

**Independent Test**: Put one task in each blocking state (turn error, task failed, branch problem, base branch behind or conflicting, CI failed, review ready, autopilot paused by usage limit) and check each one has exactly one Inbox item with an action; then resolve each state and check the item disappears.

**Acceptance Scenarios**:

1. **Given** a task whose status pill says "Te espera" or "Error" on the board, **When** the Inbox is opened, **Then** it has at least one item for that task (rule enforced by a test that compares the two).
2. **Given** a task whose branch has an error or a conflict with its base, **When** the Inbox is opened, **Then** an item states it and offers the same action as the task screen (retry, update branch, or open the task).
3. **Given** a task that is ready for review (checks green, a PR open or changes to review), **When** the Inbox is opened, **Then** a "Listo para revisar" item shows the green checks, a short summary written by the agent, and two actions: go to Changes, go to the PR.
4. **Given** the item is resolved elsewhere (task screen, another device), **When** the Inbox refreshes, **Then** the item is gone and the counters drop.

---

### User Story 2 - Triage with the keyboard, without accidents (Priority: P1)

A person works the queue with J/K (or arrows), reads the detail on the right and acts on it. Single-letter shortcuts never execute a command by accident, and resolving an item moves them forward instead of leaving them stranded.

**Why this priority**: today `A` allows a shell command with one keystroke (also from a focused button) and the queue does not advance after resolving.

**Independent Test**: With a permission item selected, press `A`, then `D`, then the confirm key; check what is sent and when. Resolve the last item and check the empty state.

**Acceptance Scenarios**:

1. **Given** a permission item is selected, **When** the person presses `A` or `D` (or clicks the matching button), **Then** the choice is armed and shown ("Permitir una vez · pulsa ⌘↵ para confirmar"), nothing is sent; **When** they confirm, **Then** the answer is sent.
2. **Given** a permission item, **When** the detail is shown, **Then** it shows the exact rule that "Permitir siempre" would create (command pattern and scope: this task); **When** no bounded rule exists, **Then** "Permitir siempre" is disabled with the reason.
3. **Given** the person confirms an answer (permission, question, plan approval, review comments), **When** it is accepted, **Then** a visible cancel window of 5 seconds with a countdown ("Enviando en 5 s · Cancelar") runs **before** anything reaches the agent; after it the answer is sent and no Undo is offered.
4. **Given** an item is resolved, **When** the answer is sent, **Then** the row collapses to a one-line "Resuelto" row, the focus moves to the next unresolved item, and the counters go down by one.
5. **Given** J/K, **When** items are ignored, cleared or resolved, **Then** the selection only visits live items; a group header is shown only if it has rows.
6. **Given** every item is resolved or ignored, **When** the list is empty, **Then** it shows one sentence ("Todo al día") and a link to the board.

---

### User Story 3 - Notices that expire and can be dismissed (Priority: P2)

Informational notices ("PR #12 merged", "paused until 18:40") do not pile up: each expires by itself, shows how long it has left, can be dismissed with ✕, and all of them can be cleared at once with an Undo. Anything that waits for a decision never expires.

**Why this priority**: it keeps the queue honest; it needs a small contract change (`expires_at`), so it comes after the behaviour of stories 1 and 2.

**Independent Test**: Create a notice and a blocking item; advance the clock beyond the notice's life; check only the notice is gone. Clear notices and Undo.

**Acceptance Scenarios**:

1. **Given** an informational notice, **When** it is listed, **Then** it shows "caduca en N h/d" read from its expiry time given by the daemon.
2. **Given** the expiry time passes, **When** the Inbox refreshes or is reopened, **Then** the notice is not shown; expired notices stay available in a 7-day history reachable from the notices group.
3. **Given** a permission, question, plan, CI failure, error, branch problem or review item, **When** any time passes, **Then** it is never expired by time; it leaves only when resolved or dismissed by the person.
4. **Given** the notices group, **When** it is shown, **Then** "Limpiar avisos" sits in that group's header; clearing keeps all blocking items and offers Undo, which is real because nothing was sent.
5. **Given** a notice is dismissed with ✕, **When** the person wants it back, **Then** Deshacer in the confirmation toast restores it.

---

### User Story 4 - One number, one unit (Priority: P2)

A person sees the same count wherever the Inbox is counted, and a different, clearly named count where tasks are counted.

**Why this priority**: today four formulas contradict each other (status bar, Inbox pill, badge, board chip), which the independent review rates P1.

**Independent Test**: With 3 tasks waiting that produce 4 blocking items and 2 tasks running, read every counter.

**Acceptance Scenarios**:

1. **Given** that data, **When** the Inbox pill, the sidebar badge, the Dock/menu-bar badge and the status bar are read, **Then** they all say 4 items ("4 por resolver"), computed by one shared rule.
2. **Given** the same data, **When** the board's counter is read, **Then** it counts tasks with a different noun ("3 tareas esperan"); the status bar's "trabajando" counts the 2 running tasks.
3. **Given** a counter in the status bar, **When** it is zero, **Then** it is not shown; none of them contradicts another at any moment.

---

### User Story 5 - A board you can see completely (Priority: P1)

A person opens the board on a laptop and sees every column, or can scroll to the rest and knows there is more. The column where tasks waiting for them live is never silently cut off.

**Why this priority**: the board is the main screen and its review column is cut at 1100–1360 px (audit P0-1, review P0-2).

**Independent Test**: Open the board at 1440, 1280, 1100 and 860 px with tasks in every column.

**Acceptance Scenarios**:

1. **Given** the window is wide enough, **When** the board is shown, **Then** columns share the width equally with a minimum of 164 px each.
2. **Given** the window is too narrow for all columns, **When** the board is shown, **Then** it scrolls horizontally, a shadow or chevron marks each edge that has hidden content, and the indicator says how many hidden tasks are waiting for the person.
3. **Given** a column with hidden content has tasks that wait for the person, **When** the board is shown, **Then** that is visible without scrolling (count on the edge control), and the control sits in the board header, not floating over the canvas.
4. **Given** a long task title, **When** its card is shown, **Then** the title is cut at two lines with the full text on hover, and the phase and status stay on the bottom row, so cards keep a similar height.
5. **Given** a card with a reply action, **When** it is operated by keyboard or read by a screen reader, **Then** the card and its button are separate controls (no button nested inside a link role).
6. **Given** the board is waiting-aware, **When** there is something that needs the person, **Then** one single attention banner summarises it (count of tasks, one action to go to the Inbox) instead of several repeated ones.

---

### User Story 6 - Attention first in the sidebar and a full status bar at 860 px (Priority: P3)

The sidebar lists tasks that need the person first; when there are many, it shows the most urgent and a row "Ver las N tareas…" that opens the board. At 860 px the status bar keeps Logs and Settings reachable.

**Why this priority**: small, but it closes the "something that needs me is hidden" problem on narrow windows.

**Independent Test**: With 12 tasks, 2 of them waiting, at 860 px.

**Acceptance Scenarios**:

1. **Given** more tasks than fit, **When** the sidebar is shown, **Then** waiting tasks come first, then running, then the rest, and a row "Ver las N tareas…" (N = hidden ones) opens the board.
2. **Given** a window of 860 px, **When** the status bar is shown, **Then** Logs and Settings are visible; the usage meters and counters shrink or fold before they do.

---

### Edge Cases

- A task has two blocking causes (e.g. a question and a CI failure): two items (counted as 2), one task (counted as 1 on the board).
- The person arms a permission answer and then the ask is answered elsewhere or expires: the armed state is dropped and the row shows the outcome that happened ("ya respondida").
- The 5-second cancel window is open and the app is closed or the task is archived: the answer is not sent unless the window completed; the person finds the item still waiting.
- A dismissed blocking item whose cause is still true: it comes back as today (dismissals are kept only while the cause is not listed), and the counters include it again.
- The daemon clock and the app clock differ: expiry is decided with the daemon's time (`expires_at` is an absolute time, the label is relative to the daemon's now).
- An item kind unknown to an older app: shown as a notice with no expiry label; never counted as blocking.
- Inbox with hundreds of notices: only live ones are listed; history is capped at 7 days and 500 restorable ids (today's limit).
- Board with zero tasks, or with an empty column: today's empty look stays (empty states beyond this are spec J).

## Requirements *(mandatory)*

### Functional Requirements

**Inbox completeness (story 1)**
- **FR-001**: Every task state that shows a "Te espera" or "Error" pill MUST have at least one Inbox item for that task, with the same primary action as on the task screen; a test MUST compare the board status with the Inbox.
- **FR-002**: A task in error, a task whose branch has an error, and a task whose branch conflicts with or is behind its base MUST each produce an item. If the daemon cannot detect a conflict today, the item uses the closest existing signal (base behind, PR blocked) and the plan states what is out of reach.
- **FR-003**: A task that is ready for review MUST produce a "Listo para revisar" item with: checks result, the agent's own summary, and actions "Ir a Cambios" and "Ir al PR" (the second only if a PR exists).
- **FR-004**: Items are identified so that resolving the cause removes them without manual action.

**Triage and safety (story 2)**
- **FR-005**: The Inbox MUST be fully usable with the keyboard: list focus, J/K and arrows, Enter to open the detail's primary control, Escape to return to the list, visible focus; selection is kept across refreshes.
- **FR-006**: No single-letter key MUST send an answer. `A` and `D` arm a choice; a confirm key (⌘↵) or a click on a confirm control sends it. Single keys remain only for reversible actions (move, ignore).
- **FR-007**: The permission detail MUST show the rule that "Permitir siempre" creates; the option MUST be disabled with a reason when the daemon offers no bounded rule (today a missing rule already rejects "always").
- **FR-008**: Answers already delivered to the agent (permission, question, plan approval, review comments) MUST NOT offer Undo. Instead a 5-second cancel window with countdown runs before sending. Undo remains only for actions that are really reversible: clear notices, dismiss a notice, mark a task as done.
- **FR-009**: A resolved item MUST collapse to one "Resuelto" line, focus MUST move to the next unresolved item, group headers MUST appear only with rows, and an empty queue MUST show the empty state with a link to the board.
- **FR-010**: Each row MUST show the task title (not only its key) on the second line, a relative time, and a ✕ that does not overlap the title; the ✕ target is at least 32 px (44 on touch).

**Expiry (story 3)**
- **FR-011**: The daemon MUST give every item an optional `expires_at` (absolute time, null for items that wait for a decision), carried by `api.rs` and `app/src/api.ts` as an additive, backwards-compatible field, separate from any field of spec E.
- **FR-012**: Only informational notices MAY have an `expires_at`; permission, question, plan, error, failed, branch, base-stale, CI, review and autopilot-pause items MUST have none.
- **FR-013**: Expired notices MUST disappear from the live list without any user action and stay in a 7-day history reachable from the notices group.
- **FR-014**: "Limpiar avisos" MUST live in the notices group header, MUST never touch blocking items and MUST offer Undo.
- **FR-015**: Expiry lives (default life per kind, adjustable in the plan): paused-by-usage notices 24 h; merged/opened/turn-done notices 2 d; other informational notices 7 d.

**Counters (story 4)**
- **FR-016**: One shared rule MUST define "items that need the person"; the Inbox pill, the sidebar badge, the Dock/menu-bar badge, the menu-bar popover and the status bar MUST all use it and the unit "elementos" / "por resolver".
- **FR-017**: The board and the status bar's task states MUST count tasks, with a noun that differs from the Inbox's ("tareas esperan", "trabajando"), and MUST agree with the task list.

**Board (story 5)**
- **FR-018**: Board columns MUST be flexible with a 164 px minimum; when they do not fit, the board scrolls horizontally with edge shadow/chevron indicators and the hidden-column control sits in the board header with a count of hidden tasks that wait for the person.
- **FR-019**: Cards MUST truncate titles to two lines with the full title on hover and keep phase and status in the bottom row; the card and its action MUST not be nested interactive controls.
- **FR-020**: The board MUST show one attention banner (not one per cause) when something needs the person.

**Sidebar and status bar (story 6)**
- **FR-021**: The sidebar's task list MUST order tasks needing attention first, then running, then the rest, and show "Ver las N tareas…" for hidden ones (N = hidden count). Nothing else in `Sidebar.tsx` changes.
- **FR-022**: At 860 px the status bar MUST keep Logs and Settings visible, folding meters and counters first.

**Cross-cutting**
- **FR-023**: Every new visible string uses the vocabulary of spec 0 and is added to the Spanish and English catalogues; the look follows today's components.
- **FR-024**: No shipped migration is edited; a new one is added only if `expires_at` cannot be derived from existing data.

### Key Entities

- **Inbox item**: one thing that needs the person or informs them; has a kind, a task, a time, a primary action and optionally an expiry time. Blocking kinds wait for a decision and never expire.
- **Notice (aviso)**: an informational item; it expires, can be ignored, cleared and restored.
- **Counter**: a number shown in several places; the "items" counter and the "tasks" counter are different things with different nouns.
- **Armed answer**: a choice the person has made but not confirmed, or a confirmed answer in its 5-second cancel window.
- **Ready for review**: a state of a task (checks green, summary from the agent) that is an Inbox item with two destinations.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For every task showing "Te espera" or "Error", an Inbox item exists: 100 % in an automated comparison over all blocking states.
- **SC-002**: No single key press sends an answer to the agent: 0 of the keyboard shortcuts in the Inbox deliver a permission or answer without a confirmation step.
- **SC-003**: All counters that count Inbox items show the same number at any moment (0 disagreements across the status bar, pill, badges and popover in the test matrix), and none shares a noun with the task counter.
- **SC-004**: At 1440, 1280, 1100 and 860 px, every board column is reachable and any hidden content is signalled; the column with waiting tasks is never cut without an indicator.
- **SC-005**: A notice past its expiry is not shown within one refresh; a blocking item shown for 30 days of simulated time is still shown.
- **SC-006**: From the first Inbox item, a person can resolve a queue of 5 items using the keyboard only, with the focus on the next item after each one.
- **SC-007**: At 860 px, Logs and Settings are visible and operable in 100 % of the status bar states tested.
- **SC-008**: Visual diffs against the app today (Before) are limited to the listed changes; every other region is unchanged (noted in the PR).

## Assumptions

- The daemon already builds every item (`collect()`), so completeness (story 1) is mostly new or corrected items, not a new storage model; the existing dismissal store keeps working.
- Expiry is computed from the item's own time plus its kind's life; if that is enough, no migration is needed (FR-024).
- "Conflict with the base branch" has no detector today (the branch item covers branch-creation failure only); the plan will decide whether existing PR signals are enough or a detector is a follow-up.
- The Inbox keeps today's two-pane layout (list 380 px | detail); mock visuals are not copied.
- Agent names stay as today; naming the agent per item is spec H.
- English and Spanish catalogues both get the new strings; Spanish is the reference.
- The independent review's sections already applied to the mock (Oficina, permission rules in Settings, "Ahorro y modelos") are out of this spec.
