# Tasks: Task screen — sessions and terminal (Spec B)

**Input**: `specs/023-rebump-task-sessions/` (spec.md, plan.md incl. "Plan review", research.md, data-model.md, quickstart.md)
**Tests**: required (TDD): each package starts with failing vitest tests (RED), then code (GREEN).
**Paths** are relative to the worktree root. Frontend only (`app/src/...`). The Office (`playground/*`) art, layout and CSS are NOT edited. No daemon/API change, no version bump. Packages P1–P4 only ADD optional props/exports (tsc green per package); P5 is the only writer of `TaskScreen.tsx`, `TaskHeader.tsx`, `App.tsx`.
**Checks**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; all: `npx vitest run`.
**Story labels**: US1 header · US2 phases/live tabs/read-only · US3 Dividir · US4 Office out of tabs · US5 Autopilot chip · US6 file icons · US7 Preview · US8 ⋯ menu · US9 question card.

## Phase 1: Setup

- [X] T001 Record the baseline: `cd app && npx vitest run` and `npx tsc --noEmit`; note failures in `specs/023-rebump-task-sessions/progress.md`. Grep `OFFICE`, `viewOf`, `chooseView`, `AutopilotControls`, `PreviewControl` users and list them in progress.md.

## Phase 2 (P1): Phases and live-only tabs — US2

**Independent test**: an ended session has no tab but is listed in the phase popover; opening it shows a read-only tab with "Reabrir fase".

- [X] T002 [P] [US2] Write failing tests `app/src/components/PhaseIndicator.test.tsx`: "Fase · n/5" label from phase; button `aria-expanded`; popover lists the 5 phases with state; "Abrir"/"Ver sesión" per row where a session exists; Escape closes and returns focus; includes SessionChain rows (Abrir/Reabrir) in saving mode.
- [X] T003 [P] [US2] Write failing tests in `app/src/components/TaskTabs.test.tsx` for `ended` tabs (read-only mark, banner slot), unchanged semantics (roles, labels, closable, attention/dirty marks, overflow menu) and that the right group is not part of the strip.
- [X] T004 [P] [US2] Write failing tests `app/src/components/ReadOnlyBanner.test.tsx` ("solo lectura" notice, "Reabrir fase" calls `onReopen`).
- [X] T005 [US2] Implement `app/src/components/PhaseIndicator.tsx` + `.css` (uses `headerPhaseOf`/`COLUMNS` from `phases.ts`, ui `Menu`/popover pattern) and `app/src/components/ReadOnlyBanner.tsx`; add `ended?: boolean` to `TaskTabItem` in `app/src/components/TaskTabs.tsx` (additive); `SessionChain.tsx` exports a row renderer usable inside the popover and keeps its current standalone render; keep the `OFFICE` constant in `app/src/editor/session.ts`; i18n entries in `app/src/i18n/en/`. Make T002–T004 pass.
- [X] T006 [US2] Run `npx tsc --noEmit` and `npx vitest related --run` for the touched files. Checkpoint P1.

## Phase 3 (P2): ⋯ menu, Undo and Autopilot chip — US8, US5

**Independent test**: ⋯ is keyboard-operable; Mark as done shows Undo that reopens into the previous phase; chip popover shows trail and Pausar.

- [X] T007 [P] [US8] Write failing tests `app/src/components/TaskMenu.test.tsx`: accessible name, arrows/Escape/focus return; items Marcar como hecha, Reabrir tarea en Implementar/Revisión (only when done or later phase), Oficina de la tarea, Copiar nombre de rama, Archivar, separator, Eliminar tarea… with confirm; Marcar como hecha → `api.done` then Undo toast → `api.reopen` + `api.setPhase(previous)`; no Undo when merged by done; "Tarea hecha" banner with both Reabrir actions; Autopilot and Ahorro checked items.
- [X] T008 [P] [US5] Write failing tests `app/src/components/AutopilotChip.test.tsx`: hidden when off; "Autopiloto · n/4"; popover with done (time if present)/current/pending steps and stop conditions; "Pausar autopiloto" → `api.setAutopilot(key,"off")`; paused shows resume; trail without times when absent.
- [X] T009 [US8] Implement `app/src/components/TaskMenu.tsx` + `.css` (on ui `Menu`, done banner, Undo toast) until T007 passes; props are callbacks (`onOpenOffice`, `onChanged`) so P5 only wires them.
- [X] T010 [US5] Implement `app/src/components/AutopilotChip.tsx` + `.css` until T008 passes; keep `AutopilotControls.tsx` unchanged (reused in the context panel).
- [X] T011 [US8] i18n entries (`app/src/i18n/en/…`) for both; run `npx tsc --noEmit` and related vitest. Checkpoint P2.

## Phase 4 (P3): File icons and Preview control — US6, US7

**Independent test**: tree rows and file tabs show badges; unknown extension gets the neutral badge; PreviewControl works standalone.

- [X] T012 [P] [US6] Write failing tests `app/src/components/FileIcon.test.tsx` (letters per extension, neutral default, `aria-hidden`, no colour-only) and extend `app/src/components/FileTree.test.tsx` (badge rendered per row, rows still keyboard/aria as before).
- [X] T013 [P] [US7] Extend `app/src/components/PreviewControl.test.tsx`: "Iniciar vista previa"/"Detener" in a panel layout variant (new optional `layout` prop; old render unchanged).
- [X] T014 [US6] Implement `app/src/components/FileIcon.tsx` + `.css` (inline map `FI`), use it in `FileTree.tsx` rows (and export for file tabs, used by P5). Until T012 passes.
- [X] T015 [US7] Add the optional panel layout to `PreviewControl.tsx` until T013 passes; i18n; tsc + related vitest. Checkpoint P3.

## Phase 5 (P4): Dividir, terminal states, chat detail and question card — US3, US9

**Independent test**: SessionViewSwitch offers Dividir (eligible pairs only); TerminalPane shows connecting/error with Reintentar; conversation hides tool/thinking rows at "resumen"; one ask state shared.

- [X] T016 [P] [US3] Extend `app/src/components/SessionViewSwitch.test.tsx` (RED): Chat | Terminal | Dividir; Dividir disabled with reason when no eligible pair or < 900 px (`useContainerWidth`); "Junto a …" lists only eligible sessions (current stream + other pty); existing confirmations kept; old props still work.
- [X] T017 [P] [US3] Write failing tests `app/src/components/SplitPane.test.tsx`: layout wrapper only (children stay mounted/same parent), generic `Resizer` with 25–75 % and default 50 %, ratio remembered in `delilah.split-ratio`, panes ≥ 360 px at 1100 px (clamp via `room`), keyboard resize.
- [X] T018 [P] [US3] Extend `app/src/components/TerminalPane.test.tsx` (RED): `connecting` and `error` states, "Reintentar" calls `onRetry`, "Ver logs" only when `onOpenLogs` given, refit on container resize, theme terminal background on container and padding.
- [X] T019 [P] [US9] Extend `app/src/components/ConversationView.test.tsx`: detail `"summary"` hides tool/thinking rows, `"full"` shows them, preference `delilah.chat-detail` read; and `AskCard.test.tsx`: answering from chat or terminal bar refreshes both and shows one card only.
- [X] T020 [US3] Implement `SessionViewSwitch.tsx` (split optional prop group, UI-only state), `SplitPane.tsx` + `.css`, until T016–T017 pass.
- [X] T021 [US3] Implement `TerminalPane.tsx`/`.css` states, `onRetry`, `onOpenLogs`, resize refit, until T018 passes.
- [X] T022 [US9] Implement the detail preference in `ConversationView.tsx` (+ small `DetailSwitch` exported from it or its own file), and the shared ask refresh in `AskCard.tsx`, until T019 passes; i18n; tsc + related vitest. Checkpoint P4.

## Phase 6 (P5): Integration — US1, US4 (+ wiring of US2, US3, US5–US9)

**Depends on**: P1–P4 merged. Only this phase edits `TaskScreen.tsx`, `TaskHeader.tsx`, `App.tsx`, e2e.

- [X] T023 [US1] Update tests first: `app/src/components/TaskHeader.test.tsx` and `TaskScreen.test.tsx` for the two-row header (title one line + tooltip, single status control with detail disclosure, phase indicator, Autopilot chip, ⋯, tabs row with right group fixed, Autopilot/Ahorro not in header), no Oficina tab, live-only session tabs, ended tab read-only, persisted `office` tab falls back to Tarea.
- [X] T024 [US1] Create `app/src/components/ContextPanel.tsx` + `.css` (+ test) extracting today's `.tpanel` aside (tree + `TreeResizer`, Detalle switch, Autopilot/Ahorro switches via `AutopilotControls`, preview via `PreviewControl`, file icons) and registering the ⌘K command "Vista previa: iniciar" via `registerCommand` (unregister on unmount).
- [X] T025 [US1] Rework `TaskHeader.tsx` (rows 1–2) and wire `TaskScreen.tsx`: `PhaseIndicator`, `AutopilotChip`, `TaskMenu`, `TaskTabs` with `ended` tabs and Preview tab gated on running, `SessionViewSwitch` with split, `SplitPane` classes on the `.tterm.ts-term` loop, `TerminalPane` retry key, `ReadOnlyBanner`, `FileIcon` in file tabs, `ContextPanel` hidden while split.
- [X] T026 [US4] Office: remove it from `tabItems`/`order()`; "Oficina de la tarea" (⋯) and `App.tsx` floor click (`openTask(owner, OFFICE)` kept as view id) open `OfficeTab` as a full view with "Volver a la tarea"; character click opens the session terminal; update `TaskScreen.test.tsx` lines using `OFFICE`. `playground/*` untouched (verify with `git diff --stat -- app/src/playground`).
- [X] T027 [US1] Update e2e selectors in `app/e2e/screens.spec.ts`, `task-screen.spec.ts`, `chat.spec.ts`, `widths.spec.ts` (Oficina tab gone, session tabs live-only, new header); keep the known permission-card failure untouched.
- [X] T028 Run `cd app && npx tsc --noEmit && npx vitest run`; fix regressions. Checkpoint P5.

## Phase 7 (P6): Docs and screens

- [X] T029 [P] Update `docs/status.md`, `docs/usage.md` (task screen, Dividir, ⋯, Autopilot chip, file icons, Preview), `docs/decisions.md` (new decision: Office out of tabs, supersedes 95; Dividir eligibility; Undo = reopen+previous phase; `ended` tabs).
- [X] T030 (skipped: no captures taken; noted in spec.md) [P] Capture Target crops from the mock into `docs/redesign/objetivo/B-<state>.png` (Playwright on `rebump-2026-12.html` from `/Users/franpf/dev/projects/delilah/docs/redesign/`, read-only) and Result captures with `DELILAH_SCREENS`; link both in the spec's screenshot table; record any accepted difference with its reason.
- [ ] T031 Phase review: `ui-verifier` on a `scripts/preview.sh` instance against quickstart.md scenarios 1–8; fix findings (one round).

## Dependencies

P1, P2, P3, P4 are independent (disjoint files) and can run in parallel; P5 after all four; P6 after P5 (T029 can start in parallel with P5 for the doc skeleton, but final text after).

## Parallel examples

- T002/T003/T004 together; T007/T008 together; T012/T013 together; T016–T019 together.

## Implementation strategy

MVP = P1 + P5 (header, phase indicator, live-only tabs, Office out). P2–P4 add the rest; each package leaves tsc and vitest green on its own.
