# Work packages — Shell and sidebar (022-rebump-sidebar-shell)

Source: specs/022-rebump-sidebar-shell/tasks.md · 25 pending tasks · 9 packages

Checks (frontend only): `cd app && npx tsc --noEmit && npx vitest related --run <files>`; full run in WP-09 (`npx vitest run`). No Rust change. Captures go under `specs/022-rebump-sidebar-shell/captures/{before,after}/`.

## WP-01 Setup: reading and Before captures
- Phase: 1 Setup
- Tasks: T001, T002
- Files: app/e2e/screens.spec.ts, specs/022-rebump-sidebar-shell/captures/before/ (rail 1100 px, light/dark); read-only: app/src/components/TreeResizer.tsx, app/src/components/ui/Resizer.tsx, app/src/components/ui/storedWidth.ts, app/src/components/Sidebar.tsx
- Depends on: —
- Parallel group: 1A
- Acceptance: FR-014 — Before captures of the rail exist (own preview slot, never port 7420); the brief with the props/behaviour to reuse is written in the report (no source changes)
- Checks: app (tsc), preview via scripts/preview.sh
- Reviewers: —

## WP-02 Shell wrapper and layout contract
- Phase: 2 Foundational
- Tasks: T003, T004, T005, T006
- Files: app/src/components/SidebarShell.test.tsx, app/src/components/SidebarShell.tsx, app/src/App.tsx, app/src/components/Sidebar.css
- Depends on: WP-01
- Parallel group: 2A
- Acceptance: FR-004, FR-005, FR-006, FR-011, FR-012 — Sidebar sits inside `div.side-shell#sidebar-panel` with `--side-w` from `delilah.sidebar-width` (fallback 248), rail mode has no separator, wide look unchanged at the default width
- Checks: app (tsc + vitest related: SidebarShell.test.tsx, Sidebar.test.tsx)
- Reviewers: architecture

## WP-03 US1 fold button at the top
- Phase: 3 User Story 1
- Tasks: T007, T008, T009
- Files: app/src/components/Sidebar.test.tsx, app/src/components/Sidebar.tsx, app/src/components/Sidebar.css
- Depends on: WP-02
- Parallel group: 3A
- Acceptance: FR-001, FR-002 — one fold/unfold button first in both navs at the same position (centre x = 28 px), none in `.sb-foot` (Ajustes stays), focus kept across the flip, ⌘\ unchanged
- Checks: app (tsc + vitest related: Sidebar.test.tsx)
- Reviewers: —

## WP-04 US2 resizable width
- Phase: 4 User Story 2
- Tasks: T010, T011, T012, T013
- Files: app/src/components/SidebarShell.test.tsx, app/src/components/SidebarShell.tsx, app/e2e/sidebar.spec.ts, app/src/components/Sidebar.css
- Depends on: WP-03
- Parallel group: 4A
- Acceptance: FR-003, FR-004, FR-005, FR-006 — draggable edge 180–380 (keys, Home/End, double click to 248), remembered, no separator in rail, main column stays at least 640 px at startup, on window resize and after ⌘\ in a narrow window
- Checks: app (tsc + vitest related: SidebarShell.test.tsx), Playwright app/e2e/sidebar.spec.ts
- Reviewers: architecture

## WP-05 US3 single-line titles
- Phase: 5 User Story 3
- Tasks: T014, T015, T016
- Files: app/src/components/Sidebar.test.tsx, app/src/components/Sidebar.css, app/src/components/Sidebar.tsx
- Depends on: WP-04
- Parallel group: 5A
- Acceptance: FR-007, FR-011 — every row kind has `title` with its full text, one line with ellipsis, trailing items visible, no horizontal scroll at 180 px
- Checks: app (tsc + vitest related: Sidebar.test.tsx)
- Reviewers: —

## WP-06 US4 rail badges and accessible names
- Phase: 6 User Story 4
- Tasks: T017, T018, T019
- Files: app/src/components/Sidebar.test.tsx, app/src/components/Sidebar.tsx, app/src/components/Sidebar.css, app/src/i18n (guess: existing i18n catalogue, path to confirm)
- Depends on: WP-05
- Parallel group: 6A
- Acceptance: FR-008, FR-009, FR-010, FR-011 — Inbox badge (hot, 99+ cap) and Tareas badge (neutral) in the rail, none at 0; waiting mark top-right on project avatars with `data-n` kept; `aria-label`/`title` include counts and state
- Checks: app (tsc + vitest related: Sidebar.test.tsx)
- Reviewers: —

## WP-07 Docs: usage and status
- Phase: 7 Polish
- Tasks: T020
- Files: docs/usage.md, docs/status.md
- Depends on: WP-06
- Parallel group: 7A
- Acceptance: FR-013 — usage describes the top fold button, width drag/double click/keys, rail badges and ellipsis + tooltip; status lists spec 022 as done
- Checks: —
- Reviewers: —

## WP-08 Docs: decisions
- Phase: 7 Polish
- Tasks: T021
- Files: docs/decisions.md
- Depends on: WP-06
- Parallel group: 7A
- Acceptance: FR-013 — decisions recorded: shell owns width and strip, fold button at top in both modes, default 248, mainMin 640 default, rail badge design
- Checks: —
- Reviewers: —

## WP-09 Verification, After captures and quickstart
- Phase: 7 Polish
- Tasks: T022, T023, T024, T025
- Files: app/e2e/screens.spec.ts, specs/022-rebump-sidebar-shell/captures/after/, specs/022-rebump-sidebar-shell/spec.md, specs/022-rebump-sidebar-shell/spec.html, specs/022-rebump-sidebar-shell/quickstart.md, specs/022-rebump-sidebar-shell/checklists/requirements.md
- Depends on: WP-06, WP-07, WP-08
- Parallel group: 7B
- Acceptance: SC-001..SC-006, FR-014 — full tsc + vitest green (known screens.spec permission-card failure left alone), After captures match Before names with the Before/Target/After table in spec, ui-verifier verdict in text, quickstart run and checklist ticked, preview stopped
- Checks: app (npx tsc --noEmit && npx vitest run), Playwright DELILAH_SCREENS, ui-verifier
- Reviewers: —
