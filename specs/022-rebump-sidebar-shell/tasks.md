# Tasks: Shell and sidebar (Spec A of the 2026-12 rebump)

**Input**: `specs/022-rebump-sidebar-shell/` (spec.md, plan.md, research.md, data-model.md, quickstart.md)

**Tests**: requested (project rule: test first). Each story starts with failing tests (RED), then the code (GREEN).

**Format**: `- [ ] Tnnn [P] [USn] Description with file path`. `[P]` = different files, no dependency on an unfinished task.

**Paths** (all under the worktree root): UI in `app/src/`, e2e in `app/e2e/`, docs in `docs/`. Check: `cd app && npx tsc --noEmit && npx vitest related --run <files>`.

**Zone** (FR-012): only `App.tsx`, `components/Sidebar.tsx`, `components/Sidebar.css`, the new `components/SidebarShell.tsx` (+ tests, docs, captures). Do not touch task ordering/grouping (spec D). No version bump.

## Phase 1: Setup

- [X] T001 Read `app/src/components/TreeResizer.tsx`, `app/src/components/ui/Resizer.tsx`, `app/src/components/ui/storedWidth.ts` and `app/src/components/Sidebar.tsx` (nav head, rail branch, `.sb-foot`) and note in the package brief the exact props/behaviour to reuse (no file changes).
- [X] T002 [P] Capture the **Before** state: with `scripts/preview.sh` (own slot, never port 7420), add a `DELILAH_SCREENS` capture of the rail at 1100 px to `app/e2e/screens.spec.ts` and save the new Before images (rail 1100 px, light/dark) under `specs/022-rebump-sidebar-shell/captures/before/`; the existing `Tablero-*`/`Tarea-chat-*` images are only referenced from the main checkout's untracked `docs/redesign/despues/` (read-only, never copied or committed).

## Phase 2: Foundational (blocks all stories)

- [X] T003 Write failing tests in `app/src/components/SidebarShell.test.tsx` for the shell contract: renders `div.side-shell#sidebar-panel` around its children; wide mode sets `--side-w` from storage key `delilah.sidebar-width` (valid → used; missing/invalid/out of 180–380/storage throws → 248); `rail` mode adds class `rail`, renders no `role="separator"`.
- [X] T004 Create `app/src/components/SidebarShell.tsx`: constants `SIDEBAR_WIDTH = { min: 180, default: 248, max: 380, mainMin: 640 }`, state via `readWidth("delilah.sidebar-width", SIDEBAR_WIDTH)`, wrapper `<div className="side-shell [rail]" id="sidebar-panel" style={{ "--side-w": … }}>` with children; no resizer yet. Make T003 pass.
- [X] T005 In `app/src/App.tsx` render `<SidebarShell rail={rail}><Sidebar … /></SidebarShell>` in place of the bare `<Sidebar>` (props unchanged; ⌘\ / `toggle-sidebar` / `railPref` untouched).
- [X] T006 In `app/src/components/Sidebar.css` merge the old `.sidebar` block and the `nav.sidebar { width: 248px }` rule into one rule (fills the shell: `flex: 1; width: auto; min-width: 0`), keep the 56 px rail rule, and add the shell rules from plan.md §2: `.side-shell { position: relative; flex: none; display: flex; width: var(--side-w); min-width: 180px; max-width: calc(100% - 640px) }`, `.side-shell.rail { width: 56px; min-width: 0; max-width: none }`. Wide look must be unchanged at the default width (check with `ui-verifier` in T030).

**Checkpoint**: sidebar looks and works exactly as today inside the new wrapper; tests green.

## Phase 3: User Story 1 — Fold and unfold from the top, in both modes (P1) 🎯 MVP

**Goal**: one fold/unfold button at the top of the wide sidebar and of the rail, same position; none at the bottom.

**Independent test**: click the top button wide → rail, same corner → wide; ⌘\ and reload behave as before.

- [ ] T007 [US1] Update `app/src/components/Sidebar.test.tsx` and add tests (RED): first focusable element of the wide nav and of the rail nav is the fold button (label "Plegar barra lateral" / "Desplegar barra lateral", tooltip with ⌘\ hint); no fold button/row in `.sb-foot` in either mode; "Ajustes" still in `.sb-foot`; clicking calls `onToggleRail`; after the flip the new top button has focus if the old one had it (and if the focus was on the resizer separator, once T012 exists).
- [ ] T008 [US1] In `app/src/components/Sidebar.tsx` add a `.sb-top` row as first child of both navs (wide and rail) holding the existing `toggleBtn`; remove the bottom "Plegar barra lateral" `Row` and the rail's `toggleBtn` in `.sb-foot` (keep Ajustes); add the small effect keyed on `rail` that re-focuses the new top button when the previous one had focus. Separate commit from the title edits (merge with spec D).
- [ ] T009 [US1] In `app/src/components/Sidebar.css` add `.sb-top` so the button centre is at x = 28 px in both modes (rail: centred in 56 px; wide: left padding computed to match) and the row height does not push the nav content in a way that changes the look otherwise.

**Checkpoint**: US1 deliverable on its own.

## Phase 4: User Story 2 — Choose how wide the sidebar is (P1)

**Goal**: draggable edge 180–380 px, double click resets, remembered, never starving the main column (≥ 640 px).

**Independent test**: drag/keys to both limits, reload, double click; stored 380 in a 900 px window keeps the main column ≥ 640.

- [ ] T010 [US2] Extend `app/src/components/SidebarShell.test.tsx` (RED): separator `role="separator"` `aria-orientation="vertical"` with `aria-valuemin/max/now` 180/380/248; ArrowRight/ArrowLeft ±16, Shift ±48, Home/End reach 180/380 and write `delilah.sidebar-width`; double click resets to 248 and writes it; no separator in `rail`; unfolding after a custom width restores it; stored 380 with a body narrower than 640 + 380 is clamped by the room (`clampWidth`, minimum wins when the room is smaller).
- [ ] T011 [US2] Add a layout test in a new `app/e2e/sidebar.spec.ts` (screens.spec.ts stays captures-only) for FR-006: stored width 380 in a 900 px window → main column ≥ 640 px at startup, after a window resize, and after ⌘\ forcing wide mode.
- [ ] T012 [US2] In `app/src/components/SidebarShell.tsx` render the generic `Resizer` (wide mode only): `grows="right"`, `scope=".body"`, `cssVar="--side-w"`, `room = body.clientWidth − mainMin`, `controls="sidebar-panel"`, `label`/`title` via `t()`, `fallbackFocus=".sb-top button"`, `onChange` = set state + `writeWidth`; keep `--side-w` stable across re-renders so a drag is not reset. Make T010 pass.
- [ ] T013 [US2] In `app/src/components/Sidebar.css` position the strip on the wrapper edge (`.side-shell > .resizer.resizer-grows-right`), no `overflow: hidden` on the shell, hover/focus styles from the existing Resizer tokens; verify `nav.sidebar` scrolling does not clip it.

**Checkpoint**: US1 + US2 usable; layout contract holds.

## Phase 5: User Story 3 — Short titles that never break the layout (P2)

**Goal**: every row title is one line with ellipsis and a tooltip with the full text; trailing items visible; no horizontal scroll.

**Independent test**: 120-character title at 180 px → one line, ellipsis, tooltip, count visible.

- [ ] T014 [US3] Tests in `app/src/components/Sidebar.test.tsx` (RED): every row kind (nav items, project head, "Sin proyecto", session, task, subtask, idea) exposes `title` equal to its full text; the trailing count/lock/state element remains in the DOM next to a 120-character title.
- [ ] T015 [US3] In `app/src/components/Sidebar.css` apply the ellipsis rules: `.sb-title` shared (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`), trailing items `flex: none`, and no horizontal overflow on the nav (add `overflow-x: hidden` only if the rail avatar mark is verified not clipped).
- [ ] T016 [US3] In `app/src/components/Sidebar.tsx` add the missing `title=` on project heads and "Sin proyecto" (and any row found without one in T001), using the `sb-title` class; own commit, nothing else in those rows changes.

**Checkpoint**: US3 verified at 180 px.

## Phase 6: User Story 4 — The rail still tells you what needs you (P2)

**Goal**: rail badges on Inbox and Tareas, "waiting" mark top-right on project avatars, full accessible names with counts.

**Independent test**: 6 inbox items + a waiting project → Inbox badge 6, avatar mark top-right, names with counts.

- [ ] T017 [US4] Tests in `app/src/components/Sidebar.test.tsx` (RED), rail mode: Inbox badge shows `6`, `99+` at ≥ 100, absent at 0, hot style; Tareas badge shows total, neutral style, absent at 0; waiting project avatar has the `.sb-hot` mark and keeps `data-n`; accessible names (`aria-label` and `title`) are `Bandeja, 6 pendientes` style (`t("{label}, {n} pendientes")`) and `Proyecto X, 3 tareas, espera respuesta` (`t("{name}, {n} tareas, espera respuesta")`); items without counts keep their plain name.
- [ ] T018 [US4] In `app/src/components/Sidebar.tsx` add the local `RailBadge` (built on the existing `Count` classes, `99+` cap, none at 0) on the Inbox and Tareas rail buttons, and the accessible names/titles above via `t()`; add the new Spanish strings to the i18n catalogue following the project's existing pattern (check `app/src/i18n`). Reuse tokens only.
- [ ] T019 [US4] In `app/src/components/Sidebar.css` position the badge at the top-right of the rail button wrapper (does not widen the button) and move the avatar `.sb-hot` mark to `top: -2px; right: -2px` (8 px, 2 px `--side` ring) outside the letter box; verify the 6 px rail padding keeps it from clipping.

**Checkpoint**: all four stories independently verifiable.

## Phase 7: Polish and cross-cutting

- [ ] T020 [P] Update `docs/usage.md` (sidebar section: top fold button, width drag/double click/keys, rail badges, ellipsis + tooltip) and `docs/status.md` (spec 022 done under the rebump list).
- [ ] T021 [P] Add to `docs/decisions.md` the decisions: shell owns the width and the resize strip (nav `overflow-y: auto` would clip it); fold button at the top in both modes; default 248 (effective width today); `mainMin = 640` as a default; rail badge design.
- [ ] T022 Run `cd app && npx tsc --noEmit && npx vitest run` (frontend only, no Rust change); fix regressions. The known e2e failure in `app/e2e/screens.spec.ts` (permission card) is pre-existing: do not fix.
- [ ] T023 Generate the **After** captures with `DELILAH_SCREENS` Playwright against a `scripts/preview.sh` instance: wide, rail 1100 px, 180 px with a long title, light and dark, saved to `specs/022-rebump-sidebar-shell/captures/after/` with names that match the Before set; list the Before/Target/After table and annotate every difference from the mock (the current look wins) in the spec's "Reference captures" section (`spec.md`/`spec.html`).
- [ ] T024 Visual check by the `ui-verifier` agent against the preview URL for the scenarios of spec.md (US1–US4 acceptance scenarios, SC-001…SC-006, light and dark); it returns a text verdict, no screenshots in the main thread.
- [ ] T025 Run the quickstart (`quickstart.md`) end to end in a preview and tick the spec checklist; stop the preview process (not by name, never the installed daemon).

## Dependencies and order

- Phase 1 → Phase 2 (T003 → T004 → T005; T006 needs T004/T005) → stories.
- US1 (T007–T009) and US2 (T010–T013) both edit `Sidebar.css`, and US1/US3/US4 all edit `Sidebar.tsx`: they do not run in parallel with each other. Order: US1 → US2 → US3 → US4 (US2's focus-handoff test needs US1's top button; US3 and US4 are independent of each other but share files).
- Parallel opportunities (different files): T002 with T001/T003; T020 with T021 once behaviour is final; T010 (shell tests) with T014/T017 (sidebar tests) when written ahead of the code.
- Polish T022–T025 after all stories; T023 and T024 share one preview instance; run T024 on the captures' preview.

## Implementation strategy

1. MVP = Phase 2 + US1 (button at the top, wrapper in place).
2. Then US2 (the other P1), then US3 and US4 (P2).
3. Commit per work package: shell, nav head/foot (US1), resizer (US2), titles (US3), rail badges (US4), docs/captures; English Conventional Commit messages, no attribution trailer, no version bump.
4. No push and no PR until the user confirms in chat; the PR will target `rebump-2026-12`, never `main`.
