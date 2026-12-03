# Work packages — Rebump tokens and vocabulary (019)

Source: specs/019-rebump-tokens-vocabulary/tasks.md · 22 pending tasks · 7 packages

All paths under `app/` unless stated. One commit per phase (a phase split in two packages is committed once, after its last package). No version bump.

## WP-01 Split light tokens and extend guards
- Phase: 1 Foundational
- Tasks: T001, T002, T003
- Files: app/src/tokens.test.ts, app/src/styles.test.ts, app/src/styles.css
- Depends on: —
- Parallel group: 1A
- Acceptance: FR-009 (groundwork) — both light blocks exist with identical declarations and current values; guards parse both; rest of suite unchanged.
- Checks: tsc (`cd app && npx tsc --noEmit`), vitest `src/tokens.test.ts src/styles.test.ts`
- Reviewers: spec-compliance, test-reviewer

## WP-02 Contrast of controls, tertiary text and hints
- Phase: 2 User Story 1
- Tasks: T004, T005, T006, T007, T008
- Files: app/src/tokens.test.ts, app/src/styles.test.ts, app/src/styles.css, app/src/components/AskCard.css, app/src/components/BoardView.css, app/src/components/JiraView.css, app/src/components/NewTaskDialog.css, app/src/components/SpecPanel.css
- Depends on: WP-01
- Parallel group: 2A
- Acceptance: FR-005, FR-006, FR-007, FR-008, FR-009, SC-001, SC-002 — `--ctl` exists in both themes; `KNOWN_LOW` removed; control borders use `--ctl`; guard green in both themes.
- Checks: tsc, vitest `src/tokens.test.ts src/styles.test.ts`
- Reviewers: spec-compliance, test-reviewer

## WP-03 Theme core (theme.ts, boot, editor/terminal, tray)
- Phase: 3 User Story 2
- Tasks: T009, T010, T011, T015, T016
- Files: app/src/theme.test.ts, app/src/theme.ts, app/src/main.tsx, app/src/codemirror.ts (guess, test only unless a fix is needed), app/src/codemirror.test.ts (guess), app/src/components/TerminalPane.tsx, app/src/components/TerminalPane.test.tsx (guess), app/src-tauri/ (read-only config check; edit only if the tray origin differs)
- Depends on: WP-02
- Parallel group: 3A
- Acceptance: FR-002, FR-003, FR-004 — `setTheme` sets `data-theme` before notifying, mirrors to localStorage, `isDark`/`onSchemeChange` honour the override; editor and terminal follow; tray handled.
- Checks: tsc, vitest related on the files above; `cargo test --manifest-path app/src-tauri/Cargo.toml` only if app/src-tauri changes
- Reviewers: spec-compliance, test-reviewer, ui-verifier (at phase end), architecture

## WP-04 Theme selector in Settings and persistence
- Phase: 3 User Story 2
- Tasks: T012, T013, T014
- Files: app/src/components/SettingsView.test.tsx (guess), app/src/components/SettingsView.tsx, app/src/i18n/en/settings.ts (guess), app/src/i18n/coverage.test.ts (must stay green), app/src/App.tsx
- Depends on: WP-03
- Parallel group: 3B
- Acceptance: FR-001, FR-002, FR-013, SC-003 — "Tema" Segmented (Automático/Claro/Oscuro) under "Idioma"; stored as a preference next to the language; daemon value wins and reconciles via `setTheme`.
- Checks: tsc, vitest related on the files above plus `src/i18n/coverage.test.ts`
- Reviewers: spec-compliance, test-reviewer, ui-verifier, contract (new preference key read/written through the existing API client)

## WP-05 One vocabulary
- Phase: 4 User Story 3
- Tasks: T017, T018
- Files: app/src/vocab.test.ts, app/src/components/PrView.tsx, app/src/components/ProjectSettings.tsx, app/src/components/ProjectsView.tsx, app/src/components/NewTaskDialog.tsx, app/src/components/BacklogTaskView.tsx, app/src/i18n/en/*.ts (guess: files holding the reworded pairs), docs/usage.md, app/e2e/ (specs asserting old text, guess), related component tests (guess)
- Depends on: WP-01 (tasks.md); ordering after WP-02/03 is advisable, see doubts
- Parallel group: 4A
- Acceptance: FR-010, SC-004 — old strings absent from UI literals, English values and docs/usage.md; intentional leftovers listed in the test.
- Checks: tsc, vitest run (whole suite)
- Reviewers: spec-compliance, security (none needed)

## WP-06 Breakpoints in one place
- Phase: 5 User Story 4
- Tasks: T019
- Files: app/src/useWidth.ts, app/src/useWidth.test.ts (guess, existing breakpoint test), app/src/components/JiraView.tsx
- Depends on: WP-01 (tasks.md)
- Parallel group: 5A
- Acceptance: FR-011 — `BREAKPOINTS` and `FILTERS_COLLAPSE_BELOW=1024` defined once with docs; JiraView imports them; boundary tests pass; behaviour unchanged.
- Checks: tsc, vitest related `src/useWidth.ts src/components/JiraView.tsx`
- Reviewers: spec-compliance

## WP-07 Docs, screenshots and final run
- Phase: 6 Polish
- Tasks: T020, T021, T022
- Files: docs/usage.md, docs/architecture.md, docs/decisions.md, docs/status.md, docs/redesign/despues/ (new `-019` images), app/e2e/screens.spec.ts (run only)
- Depends on: WP-01, WP-02, WP-03, WP-04, WP-05, WP-06
- Parallel group: 6A
- Acceptance: FR-012, SC-005 — theme, tokens (final `--ctl` values), `data-theme` + mirror, breakpoint table and the new decision documented; light/dark screenshots saved; full tsc + vitest green.
- Checks: tsc, vitest run; cargo test app/src-tauri only if touched
- Reviewers: spec-compliance
