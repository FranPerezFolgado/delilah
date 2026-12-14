# Tasks: Rebump tokens and vocabulary (019)

**Input**: `specs/019-rebump-tokens-vocabulary/` (spec.md, plan.md, research.md, data-model.md, contracts/theme-preference.md, quickstart.md)
**Tests**: required, written first (RED), then code (GREEN). Paths are under `app/` unless stated.
**Checks**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; whole suite `npx vitest run`.
**Rules**: one commit per phase, English message, no Co-Authored-By, no version bump. Never touch the installed daemon (7420); try changes with `scripts/preview.sh`.

Format: `- [ ] ID [P?] [Story] description with file path` — `[P]` = no shared files with other `[P]` tasks of the same phase.

## Phase 1: Foundational — guards that parse both light blocks (blocks US1 and US2)

- [X] T001 Extend `src/tokens.test.ts` so the light block is found in both forms: `@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) {…} }` and `:root[data-theme="light"] {…}` (replace `LIGHT_RE`, line ~11); add a test that both light blocks have identical declarations. Tests fail (RED) until T003.
- [X] T002 Extend `src/styles.test.ts` so the "no raw colours outside token blocks" scan treats both light blocks (and the dark `:root`) as token blocks; add `ALLOW` entry for any new selector needed.
- [X] T003 In `src/styles.css`, restructure the light tokens into the two identical blocks (media `:root:not([data-theme="dark"])` + `:root[data-theme="light"]`) with the current values; no colour change yet. T001–T002 go GREEN, the rest of the suite is unchanged.

**Checkpoint**: `npx vitest run src/tokens.test.ts src/styles.test.ts` green. Commit: `refactor: split light tokens for the theme override (spec 019)`.

## Phase 2: User Story 1 — Controls and hints are readable (P1)

**Goal**: `--ctl`, `--tx3`, `--wait`, `--neutral` and key hints pass the guard in both themes. **Independent test**: guard green, `KNOWN_LOW` gone.

- [X] T004 [US1] RED: in `src/tokens.test.ts` add `--ctl` to `NAMES`; add pairs `--ctl` on `--bg/--side/--panel/--card/--dialog` at 3:1, `--wait` and `--neutral` as marks at 3:1 on the same surfaces, `--focus` mark pair at 3:1, `.btn-p` key hint (`--primary-tx` on `--primary`) at 4.5:1; remove `KNOWN_LOW` and its `--tx3`/`--side` entry. State in a comment that `--sel/--hov` and disabled controls are excluded.
- [X] T005 [US1] GREEN: in `src/styles.css` (both themes, both light blocks) add `--ctl` (dark `#767981`, light `#80838a`), set light `--tx3 #666970`, light `--wait #a8701a`, light `--neutral #80838a`; if `--wait-on` fails its pair on the new amber, set it to `#ffffff` in the light blocks only; record the final values in `docs/architecture.md` in T020.
- [X] T006 [US1] RED→GREEN: in `src/styles.test.ts` add a test listing the intentional `--bd2` selectors (cards/panels `.ac-chat`, `.pc`, `.firstrun`, `.tag`, `.kbd`, Markdown tables/quotes, scrollbar, `.conv-user`, avatar placeholder) and failing on any other control selector (`.btn`, `.input`, `.choice`, `.ac-opt`, `.ac-reply`, `.board-chip`, `.jv-chip`, `.sp-chip`, `.sp-box`, Segmented, switch) using `--bd2` for `border`.
- [X] T007 [US1] Replace `--bd2` with `--ctl` on the control borders in `src/styles.css` (`.btn` l.66, `.input` l.94, select/textarea, Segmented, switch track) and in `src/components/{AskCard,BoardView,JiraView,NewTaskDialog,SpecPanel}.css` for `.ac-opt`, `.ac-reply`, `.board-chip`, `.board-more button`, `.jv-chip`, `.choice`, `.sp-chip`, `.sp-box`.
- [X] T008 [US1] Add `.btn-p .kbd { color: var(--primary-tx); border-color: currentColor; }` in `src/styles.css`.

**Checkpoint**: `npx vitest run src/tokens.test.ts src/styles.test.ts` green; `npx tsc --noEmit`. Commit: `feat: raise contrast of control borders, tertiary text and hints (spec 019)`.

## Phase 3: User Story 2 — Choose the theme (P1)

**Goal**: Auto/Light/Dark selector, persisted, live for UI, editor, terminal and the tray popover, no flash. **Independent test**: change the theme in Settings, everything follows without reload; reload keeps it.

- [X] T009 [US2] RED: in `src/theme.test.ts` (mocks matchMedia) test `parseTheme` (unknown/corrupt → `auto`), `setTheme` sets/removes `data-theme` on `<html>` BEFORE notifying subscribers, writes the `localStorage["delilah.theme"]` mirror (and survives a throwing `localStorage`), `isDark()` honours the attribute over matchMedia, `onSchemeChange` keeps `(dark:boolean)` + unsubscribe, ignores matchMedia changes while overridden, reacts to a `storage` event on the mirror key, `applyStoredTheme()` reads the mirror.
- [X] T010 [US2] GREEN: implement `ThemeSetting`, `parseTheme`, `getTheme`, `setTheme`, `applyStoredTheme`, the `storage` listener and the extended `isDark`/`onSchemeChange` in `src/theme.ts` (style of `LangSetting`/`parseSetting`).
- [X] T011 [US2] Call `applyStoredTheme()` before `createRoot` in `src/main.tsx` (runs for app, `#tray` and `#playground` windows).
- [X] T012 [US2] RED: component test in `src/components/SettingsView.test.tsx` (or the existing test file) for the "Tema" `Segmented mode="radio"` under "Idioma" with "Automático / Claro / Oscuro", props `theme`/`onTheme`, keyboard arrows.
- [X] T013 [US2] GREEN: add the control and help text in `src/components/SettingsView.tsx` (near l.267-279), English pairs in `src/i18n/en/*.ts` (settings file); `src/i18n/coverage.test.ts` stays green.
- [X] T014 [US2] In `src/App.tsx` load the `theme` preference next to the language effect (l.167-178) and save it on change (pattern l.517-520); daemon value wins and reconciles the mirror via `setTheme`.
- [X] T015 [US2] Verify the editor and terminal follow: add tests that `codemirror.ts` (l.56) and `TerminalPane.tsx` (l.66) callbacks fire on `setTheme`; check in `scripts/preview.sh --fresh` (delegate screenshots to `ui-verifier`).
- [X] T016 [US2] Check that the Tauri tray webview shares the origin of the main window (read `app/src-tauri` config); if not, send the theme through a Tauri event instead and record it in T020's decision.

**Checkpoint**: related vitest green, tsc green, manual preview ok. Commit: `feat: add a theme selector (auto, light, dark) (spec 019)`.

## Phase 4: User Story 3 — One vocabulary (P2) — can run in parallel with Phase 5

**Goal**: "Fusionar", "En mi carpeta", "Copia aislada" everywhere, both languages. **Independent test**: the automated old-wording test is green.

- [X] T017 [US3] RED: add `src/vocab.test.ts` cases (file exists; extend it) failing on the old strings ("Tu checkout", "En tu checkout", "Aislado (worktree)", "Iniciar en un worktree", "Hacer merge", "Mergear") in `src/**/*.tsx|ts` UI literals, `src/i18n/en/*.ts` values and `docs/usage.md`; code identifiers, CLI/docs "worktree" and daemon error text are exempt (list them).
- [X] T018 [P] [US3] GREEN: reword in `src/components/PrView.tsx` (≈325, 526, 538–540), `ProjectSettings.tsx`, `ProjectsView.tsx`, `NewTaskDialog.tsx`, `BacklogTaskView.tsx`; reword the same labels in `docs/usage.md` (T017 scans it, so it must change in this phase); update the English pairs in `src/i18n/en/*.ts` and any component/e2e tests (`app/e2e/`) asserting the old text. Run the discovery grep from plan D3 and list intentional leftovers in the test.

**Checkpoint**: `npx vitest run` green. Commit: `feat: unify merge and workspace wording (spec 019)`.

## Phase 5: User Story 4 — Breakpoints in one place (P3) — parallel with Phase 4

**Goal**: all thresholds defined once, documented, behaviour unchanged.

- [X] T019 [US4] RED→GREEN: in `src/useWidth.ts` add `FILTERS_COLLAPSE_BELOW=1024` and the exported `BREAKPOINTS` object with a doc comment per entry (keep `RAIL_BELOW`, `OVERLAYS_BELOW`, `COMPACT_MAIN` exports); `src/components/JiraView.tsx` (l.120-128) imports it and uses the `query()` helper; extend the existing breakpoint test with the boundary cases (1299/1300, 1199/1200, 1023/1024, main width 960 inclusive).

**Checkpoint**: `npx vitest related --run src/useWidth.ts src/components/JiraView.tsx` green. Commit: `refactor: define responsive breakpoints in one place (spec 019)`.

## Phase 6: Polish — docs and screenshots

- [X] T020 [P] Docs: `docs/usage.md` (theme selector; the new labels were done in T018), `docs/architecture.md` (tokens incl. `--ctl` and final values, `data-theme` + mirror, breakpoint table), `docs/decisions.md` (new decision: `data-theme` override + localStorage mirror, `--ctl`, tray handling), `docs/status.md`.
- [ ] T021 [P] Screenshots: run `app/e2e/screens.spec.ts` with `DELILAH_SCREENS` in light and dark for Settings, new task, PR tab, project settings; save next to the "before" images in `docs/redesign/despues/` with the `-019` suffix; note differences beyond colours and labels (SC-005, Office and layout regions identical).
- [X] T022 Final run: `cd app && npx tsc --noEmit && npx vitest run`; `cargo test --manifest-path app/src-tauri/Cargo.toml` only if `app/src-tauri` was touched (T016). Commit: `docs: document theme, tokens and vocabulary (spec 019)`.

## Dependencies and order

- Phase 1 → Phase 2 → Phase 3 (all edit `styles.css`/theme guards; sequential).
- Phases 4 and 5 share no files with each other or with 2–3 except `i18n/en/*.ts` (Phase 3 settings file vs Phase 4 other files) → may run in parallel packages after Phase 1.
- Phase 6 after all.

## Strategy

MVP = Phases 1–2 (contrast); then Phase 3 (theme), then 4 and 5. Each phase is committed and reviewed (spec-compliance-reviewer; test-reviewer on 1–3; ui-verifier on 3).
