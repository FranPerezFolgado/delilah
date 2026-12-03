# Work packages — 020 Generic resizer, keyboard-safe dialogs and ⌘K palette

Source: specs/020-generic-resizer/tasks.md · 33 pending tasks · 7 packages

Plan.md split: P1 = WP-02 + WP-03, P2 = WP-04 + WP-05, P3 = WP-06, P4 = WP-07 (WP-01 is the baseline run). Frontend only. Do not touch `styles.css`, theme, `i18n.ts`, `useWidth.ts`. No version bump.

## WP-01 Baseline
- Phase: 1 Setup
- Tasks: T001
- Files: specs/020-generic-resizer/progress.md
- Depends on: —
- Parallel group: 1A
- Acceptance: baseline — `npx vitest run` result and every user of `tresize` / `treeWidth|clampTreeWidth|TREE_WIDTH` recorded in progress.md.
- Checks: app (`cd app && npx vitest run`)
- Reviewers: —

## WP-02 storedWidth helper
- Phase: 2 Foundational
- Tasks: T002, T003
- Files: app/src/components/ui/storedWidth.test.ts, app/src/components/ui/storedWidth.ts
- Depends on: WP-01
- Parallel group: 2A
- Acceptance: FR (stored width) — `readWidth`, `writeWidth`, `clampWidth` handle missing, invalid, out-of-range and throwing storage; "300" reads as 300, "9999" as default.
- Checks: app (`cd app && npx tsc --noEmit && npx vitest related --run src/components/ui/storedWidth.test.ts`)
- Reviewers: architecture

## WP-03 Generic Resizer + tree adapter (US1, MVP)
- Phase: 3 US1
- Tasks: T004, T005, T006, T007, T008, T009
- Files: app/src/components/ui/Resizer.test.tsx, app/src/components/ui/Resizer.tsx, app/src/components/ui/Resizer.css, app/src/components/TreeResizer.tsx, app/src/components/TreeResizer.css (deleted), app/src/components/TreeResizer.test.tsx (unchanged), app/src/editor/session.ts, app/src/editor/session.test.ts, app/src/components/ui/index.ts, app/src/components/TaskScreen.tsx (guess: only if the CSS import or TreeResizer props need it), app/src/components/TaskScreen.test.tsx (run only)
- Depends on: WP-02
- Parallel group: 3A
- Acceptance: US1 — one `Resizer` with the contract's roles/keys/drag/commit/focus fallback; tree keeps look, limits (180/260/640) and storage key; `TreeResizer.test.tsx` and existing `session.test.ts` cases pass unchanged; second configuration (grows right) passes. Owns `ui/index.ts`.
- Checks: app (`cd app && npx tsc --noEmit && npx vitest related --run <files above>`; then T009 run of TaskScreen, TreeResizer, session tests)
- Reviewers: architecture, ui-verifier

## WP-04 Dialogs keep the keyboard inside (US2)
- Phase: 4 US2
- Tasks: T010, T011, T012, T013, T014
- Files: app/src/components/ui/Dialog.test.tsx, app/src/components/ui/Dialog.tsx, app/src/components/UpdateNotice.test.tsx, app/src/components/UpdateNotice.tsx, app/src/components/ui/dialogs.audit.test.ts
- Depends on: WP-03
- Parallel group: 4A
- Acceptance: US2 — focus falls back to `main` when the opener is gone; nested dialogs close and trap Tab only at the top; UpdateNotice panel is a `role="group"` disclosure with Escape and focus return; only `ui/Dialog.tsx` has `role="dialog"`.
- Checks: app (`cd app && npx tsc --noEmit && npx vitest related --run <files above>`)
- Reviewers: architecture, ui-verifier

## WP-05 Focus survives re-renders (US3)
- Phase: 5 US3
- Tasks: T015, T016, T017, T018
- Files: app/src/components/Sidebar.test.tsx, app/src/components/Sidebar.tsx (only on failure), app/src/components/InboxView.test.tsx, app/src/components/InboxView.tsx (only on failure), app/src/components/TaskScreen.test.tsx, app/src/components/TaskScreen.tsx (only on failure), specs/020-generic-resizer/progress.md
- Depends on: WP-03 (TaskScreen files shared with T006; list-focus part must run after it)
- Parallel group: 5A
- Acceptance: US3 — keyed lists keep focus and scroll across reordered refresh; focus moves to next, else previous, else container when the row disappears; hiding the tree with the resizer focused leaves focus on the tree toggle. Only failing cases are fixed; progress.md notes which lists needed no change.
- Checks: app (`cd app && npx tsc --noEmit && npx vitest related --run <files above>`)
- Reviewers: ui-verifier

## WP-06 ⌘K palette (US4, separable, lands after spec 019)
- Phase: 6 US4
- Tasks: T019, T020, T021, T022, T023, T024, T025, T026, T027, T028, T029
- Files: app/src/commands.test.ts, app/src/commands.ts, app/src/fuzzy.test.ts, app/src/fuzzy.ts, app/src/components/ui/Palette.test.tsx, app/src/components/ui/Palette.tsx, app/src/components/ui/Palette.css, app/src/components/ui/index.ts, app/src/components/CommandPalette.test.tsx, app/src/components/CommandPalette.tsx, app/src/shortcuts.test.ts, app/src/shortcuts.ts, app/src/App.tsx, app/src/components/TerminalPane.tsx (verify only; test file guess: app/src/components/TerminalPane.test.tsx)
- Depends on: WP-03 (ui/index.ts), WP-04 (Palette builds on Dialog), spec 019 merged (App.tsx, shortcuts.ts)
- Parallel group: 6A
- Acceptance: US4 — ⌘K toggles the palette from any screen (no-op under another modal); combobox/listbox a11y, ↑/↓/Home/End/Enter/Esc; commands then tasks, 5 commands + 4 latest tasks when empty, cap 9; `command-palette` action default `Mod+K` in group General; QuickOpen `score` untouched.
- Checks: app (`cd app && npx tsc --noEmit && npx vitest related --run <files above>`)
- Reviewers: architecture, ui-verifier, contract (new `ActionId` in shared shortcuts type)

## WP-07 Docs, screens and final checks
- Phase: 7 Polish
- Tasks: T030, T031, T032, T033
- Files: docs/status.md, docs/usage.md, docs/decisions.md, app/e2e/screens.spec.ts, docs/redesign/objetivo/C-*.png, specs/020-generic-resizer/checklists/a11y-keyboard.md, specs/020-generic-resizer/progress.md
- Depends on: WP-03, WP-04, WP-05, WP-06
- Parallel group: 7A
- Acceptance: docs and decisions updated; Playwright captures (tree, dialog, palette normal/filtered/empty, light/dark) saved with target crops; full `tsc` + `vitest run` green; quickstart walked in `scripts/preview.sh` via ui-verifier; a11y checklist ticked with evidence.
- Checks: app (`cd app && npx tsc --noEmit && npx vitest run`)
- Reviewers: ui-verifier
