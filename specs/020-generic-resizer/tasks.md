# Tasks: Generic resizer, keyboard-safe dialogs and ⌘K palette

**Input**: `specs/020-generic-resizer/` (spec.md, plan.md, research.md, data-model.md, contracts/ui-components.md, quickstart.md)
**Tests**: required (TDD): each story starts with failing vitest tests (RED), then code (GREEN).
**Paths** are relative to the worktree root. Frontend only (`app/src/...`). Do NOT touch `styles.css`, theme, `i18n.ts`, `useWidth.ts`. No version bump.
**Checks**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; all: `npx vitest run`.

## Phase 1: Setup

- [X] T001 Record the baseline: run `cd app && npx vitest run` and note failures (if any) in `specs/020-generic-resizer/progress.md`; grep `tresize` and `treeWidth|clampTreeWidth|TREE_WIDTH` in `app/src` and list every user in progress.md.

## Phase 2: Foundational

- [X] T002 [P] Write `app/src/components/ui/storedWidth.test.ts` (RED): `readWidth(key,{min,max,default})` returns default when missing, invalid, out of range or storage throws; `"300"` → 300 and `"9999"` → default; `writeWidth` stores `String(Math.round(w))` and swallows storage errors; `clampWidth(w,min,max,room?)`.
- [X] T003 Implement `app/src/components/ui/storedWidth.ts` (`readWidth`, `writeWidth`, `clampWidth`) until T002 passes.

## Phase 3: User Story 1 — One resizer, same behaviour everywhere (P1) 🎯 MVP

**Goal**: generic `Resizer` in `components/ui/`, tree keeps look, limits and key.
**Independent test**: `TreeResizer.test.tsx` and `session.test.ts` still pass unchanged; `Resizer.test.tsx` passes with a second configuration (grows right, other key).

- [X] T004 [P] [US1] Write `app/src/components/ui/Resizer.test.tsx` (RED), covering contracts/ui-components.md: roles/aria (`separator`, `aria-orientation`, valuemin/max/now, `aria-controls`, `tabIndex=0`); keys for `grows` left and right (±16, Shift ±48, Home, End); clamp at limits and no `onChange` when unchanged; double-click → default; pointer drag sets the CSS var on the `scope` ancestor without re-rendering and commits once on release / lost capture / unmount; `room` caps the max; focus moves to the `aria-controls` toggle (else `fallbackFocus`, default `main`) when it unmounts while focused; a second config (grows right) works.
- [X] T005 [US1] Implement `app/src/components/ui/Resizer.tsx` and `app/src/components/ui/Resizer.css` (rules moved from `TreeResizer.css`: 6 px strip, 2 px line with `var(--tx3)`, `body.resizing` rules, `touch-action: none`) until T004 passes.
- [X] T006 [US1] Turn `app/src/components/TreeResizer.tsx` into the adapter (props `{width, controls, onChange}`; min 180, default 260, max 640, `grows:"left"`, `scope:".tscreen"`, `cssVar:"--tree-w"`, `room` = screen − 320, same Spanish strings via `t()`); persist through `setTreeWidth` in the adapter's commit; delete `TreeResizer.css`; update the CSS import. Keep `TreeResizer.test.tsx` unchanged and green.
- [X] T007 [US1] Make `app/src/editor/session.ts` tree width helpers (`treeWidth`, `setTreeWidth`, `clampTreeWidth`, `TREE_WIDTH`) delegate to `storedWidth` with identical signatures; add the `"300"`/`"9999"` compatibility cases to `app/src/editor/session.test.ts`; keep existing cases green.
- [X] T008 [US1] Export `Resizer` (and `storedWidth` helpers) from `app/src/components/ui/index.ts` (P1 owns this file).
- [X] T009 [US1] Run `npx tsc --noEmit` and `npx vitest run app/src/components/TaskScreen.test.tsx app/src/components/TreeResizer.test.tsx app/src/editor/session.test.ts`; fix regressions. Checkpoint: US1 done and shippable alone.

## Phase 4: User Story 2 — Dialogs that keep the keyboard inside (P2)

**Independent test**: Dialog and UpdateNotice tests pass; a source-grep test lists every `role="dialog"`.

- [X] T010 [P] [US2] Extend `app/src/components/ui/Dialog.test.tsx` (RED): focus goes to `main` when the opener is gone on close; nested dialog (`ConfirmDialog` inside `Dialog`) — Escape closes only the top one, Tab stays in the top one, focus returns to the nested opener then to the first opener; Tab pressed (controls + 3) times never leaves the dialog.
- [X] T011 [P] [US2] Write `app/src/components/UpdateNotice.test.tsx` cases (RED): panel has `role="group"` with `aria-label`, no `role="dialog"`/`aria-haspopup="dialog"`; Escape closes it and returns focus to the pill; outside mousedown still closes.
- [X] T012 [P] [US2] Write `app/src/components/ui/dialogs.audit.test.ts` (RED/GREEN): scan `app/src/**/*.tsx` (excluding tests) and allow `role="dialog"` only in `ui/Dialog.tsx`.
- [X] T013 [US2] Implement the `Dialog.tsx` changes (opener-gone fallback to `main`, Tab handling stops propagation) in `app/src/components/ui/Dialog.tsx` until T010 passes.
- [X] T014 [US2] Turn `UpdateNotice.tsx` panel into a disclosure (`role="group"`, Escape, focus return) in `app/src/components/UpdateNotice.tsx` until T011 and T012 pass.

## Phase 5: User Story 3 — Focus survives re-renders (P2)

**Goal**: keyed lists keep focus/scroll; time-boxed: fix only what a test shows failing.
**Independent test**: new list-focus tests pass.

- [X] T015 [P] [US3] Write focus-survival tests (RED or already GREEN) for the Sidebar task list in `app/src/components/Sidebar.test.tsx`: focus and scroll stay on the same key across a refresh with reordered rows; when the focused row disappears, focus moves to next, else previous, else container.
- [X] T016 [P] [US3] Same tests for the inbox list in `app/src/components/InboxView.test.tsx`.
- [X] T017 [P] [US3] Test in `app/src/components/TaskScreen.test.tsx` that hiding the tree with the resizer focused leaves focus on the tree toggle (not the body).
- [X] T018 [US3] Fix only failing cases from T015–T017 in `app/src/components/Sidebar.tsx`, `app/src/components/InboxView.tsx`, `app/src/components/TaskScreen.tsx`; note in progress.md which lists needed no change.

## Phase 6: User Story 4 — ⌘K palette (P3, separable; lands after spec 019)

**Independent test**: ⌘K opens the palette from any screen; ↑/↓/Enter/Esc work; tasks and commands run.

- [X] T019 [P] [US4] Write `app/src/commands.test.ts` (RED): `registerCommand` returns unregister; duplicate id replaces; `useCommands` re-renders on change; reset the store between tests.
- [X] T020 [P] [US4] Write `app/src/fuzzy.test.ts` (RED): label scorer — subsequence, case and accent insensitive, prefix/word-start bonus, «ban» matches «Bandeja», empty query keeps order.
- [X] T021 [P] [US4] Write `app/src/components/ui/Palette.test.tsx` (RED): combobox/listbox roles, `aria-activedescendant`, ↑/↓ wrap, Home/End, Enter runs, Esc closes, selected row scrolled into view, live region «N resultados» / «Sin resultados».
- [X] T022 [P] [US4] Write `app/src/components/CommandPalette.test.tsx` (RED): entries = commands + tasks («KEY · title»); empty query = 5 commands then 4 latest tasks; cap 9; commands before tasks on ties; best match preselected; Enter on a task opens its chat; `useBuiltinCommands` registers the General actions.
- [X] T023 [P] [US4] Add to `app/src/shortcuts.test.ts` (RED): action `command-palette`, default `Mod+K`, group "General", appears in `ACTIONS`.
- [X] T024 [US4] Implement `app/src/commands.ts` (registry + `useCommands` via `useSyncExternalStore`) until T019 passes.
- [X] T025 [US4] Implement `app/src/fuzzy.ts` until T020 passes (QuickOpen's `score` untouched).
- [X] T026 [US4] Implement `app/src/components/ui/Palette.tsx` + `Palette.css` (built on `Dialog`; hidden live-region CSS local) and export it in `ui/index.ts` (after T008 landed).
- [X] T027 [US4] Implement `app/src/components/CommandPalette.tsx` with `useBuiltinCommands(run)` until T022 passes.
- [X] T028 [US4] Add `command-palette` to `app/src/shortcuts.ts` (`ActionId` + `ACTIONS` row «Abrir la paleta de comandos») until T023 passes.
- [X] T029 [US4] Wire `app/src/App.tsx`: one `Mod+K` case in `run(action)` (toggle: closes the palette if it is the open modal; no-op while any other `[aria-modal="true"]` is open) and one mount line for `CommandPalette`; confirm `TerminalPane.tsx` lets the combo through (no code change expected; add a test if it needs one).

## Phase 7: Polish and evidence (P4)

- [ ] T030 [P] Update `docs/status.md` and `docs/usage.md` (resizer behaviour, dialogs, ⌘K) and add decisions to `docs/decisions.md` (generic resizer + adapter, update notice as disclosure, command registry, ⌘K vs terminal).
- [ ] T031 [P] Add Playwright captures (`DELILAH_SCREENS`) in `app/e2e/screens.spec.ts` for task screen with tree, a dialog, palette normal/filtered/empty in light and dark; save "after" images; crop targets to `docs/redesign/objetivo/C-<state>.png` (ui-verifier does the visual comparison; main thread takes no screenshots).
- [ ] T032 Run the full checks (`npx tsc --noEmit`, `npx vitest run`, `cargo` untouched) and walk through `quickstart.md` in `scripts/preview.sh` (never the installed daemon on 7420), via `ui-verifier`.
- [ ] T033 Tick the spec's checklists (`checklists/a11y-keyboard.md`) with the evidence and write the final status in `progress.md`.

## Dependencies and parallelism

- T001 → T002/T003 → US1 (T004–T009). US2, US3 and US4 depend only on the baseline, except: T026 needs T008 (shared `ui/index.ts`); T018 needs T015–T017; T029 needs T024–T028.
- Packages: **P1** = T002–T009; **P2** = T010–T018; **P3** = T019–T029 (land after spec 019; may be split into its own PR); **P4** = T030–T033.
- Parallel (no shared files): P1 ∥ P2 (T015–T018 touch `TaskScreen.tsx`/`TaskScreen.test.tsx` — run after T006 to avoid overlap) ∥ P3 up to T025. Marked `[P]` tasks inside a phase touch different files.
- MVP: P1 alone (US1). Then P2, then P3, then P4.
