# Progress — 020-generic-resizer

Branch: 020-generic-resizer · Base: 26f5ff7 · Started: 2026-12-03
Mode: format=markdown commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | 1A | done | 1 | 8d7cea7 | baseline, run with WP-02 |
| WP-02 | 2 | 2A | done | 1 | 8d7cea7 | |
| WP-03 | 3 | 3A | done | 1 | 4d5cf0f | MVP |
| WP-04 | 4 | 4A | done | 2 | ced0869, fd5cb22 | |
| WP-05 | 5 | 5A | done | 1 | bc113a5 | Sidebar+Inbox: reorder already GREEN, disappear-fix needed (useKeptFocus, duplicated in both; extract to ui/focus.ts later); TaskScreen: aria-controls on tree toggle. Scroll not testable in jsdom. |
| WP-06 | 6 | 6A | done | 2 | bd879fb, WP-06F | split a (T019,T020,T023-T025,T028) then b (T021,T022,T026,T027,T029); spec 019 not merged yet, overlap only App.tsx (+19 lines in 019), resolve at merge |
| WP-07 | 7 | 7A | done | 1 | 5a3a6da, 091ccbd | docs, e2e screens, full checks green (tsc, 1527 tests), preview walk PASS |

## Baseline (T001)

`cd app && npx vitest run`: 120 files, 1434 tests, all pass (no failures).
(The worktree had no `app/node_modules`; run with a temporary symlink to the main checkout's, removed afterwards.)

Users found by grep in `app/src`:
- `tresize` (class): `components/TreeResizer.tsx:68`, `components/TreeResizer.css:4-6`, `components/TreeResizer.test.tsx:17`.
- `treeWidth` / `clampTreeWidth` / `setTreeWidth` / `TREE_WIDTH` (defined in `editor/session.ts`): `components/TaskScreen.tsx:9,182`, `components/TreeResizer.tsx:2,22,58,59,73,74,79`, `components/TreeResizer.test.tsx:4,34-82`, `editor/session.test.ts:3-58`.

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| US1 | architecture | MEDIUM | session.ts (editor layer) imports components/ui/storedWidth: layering inverted; consider a neutral lib/ location | app/src/editor/session.ts |
| US1 | architecture | MEDIUM | Resizer focus-rescue bakes in aria-controls toggle then "main"; document it or make injectable | app/src/components/ui/Resizer.tsx |
| US1 | architecture | LOW | className prop speculative; "tresize" now has no CSS; barrel re-exports storage helpers; parent must be positioned (undocumented); screen−320 formula duplicated | ui/Resizer.tsx, ui/index.ts |
| US1 | spec-compliance | LOW | className prop not documented in contracts/ui-components.md | specs/020-generic-resizer/contracts/ui-components.md |
| US2 | spec-compliance | MEDIUM | SC-003 audit is a regex on role="dialog"; custom overlays without a role (InboxView, JiraView, Menu) not checked | ui/dialogs.audit.test.ts |
| US2 | architecture | LOW | Audit grep is brittle (role: "dialog", .ts/.jsx, createElement, alertdialog); prefer an ESLint rule as well | ui/dialogs.audit.test.ts |
| US2 | architecture | LOW | UpdateNotice group: no aria-controls; label repeats button name. Dialog "focus elsewhere" guard is implicit; focus.ts regex ignores disabled/hidden/contenteditable | UpdateNotice.tsx, ui/Dialog.tsx, ui/focus.ts |
| US2 | spec-compliance | LOW | Focus return not tested for pill-toggle/outside-click close | UpdateNotice.test.tsx |
| 5 (US3) | spec-compliance | MEDIUM | Scroll position kept across refresh is not asserted (jsdom has no layout); keyed rows keep DOM nodes. Documented gap. | Sidebar.test.tsx, InboxView.test.tsx |
| 5 (US3) | spec-compliance | LOW | TaskHeader tree toggle (TaskHeader.tsx:160) and in-panel "Ocultar el árbol" have no aria-controls; focus falls back to main (allowed by scenario 1). | TaskHeader.tsx |
| 5 (US3) | spec-compliance | LOW | Last inbox row gone: list unmounts, focus goes to main, not the list. | InboxView.tsx |
| 5 (US3) | spec-compliance | LOW | useKeptFocus duplicated in Sidebar and InboxView; extract to ui/focus.ts. | Sidebar.tsx, InboxView.tsx |
US3: no CRITICAL/HIGH; reorder cases needed no change (Sidebar, InboxView); verdict COMPLIANT.
| 6 (US4) | architecture | MEDIUM | Built-in commands register only while the palette is open (BUILTIN duplicates App action switch); no lifecycle contract for other features. | CommandPalette.tsx |
| 6 (US4) | architecture | MEDIUM | Modal guard in App reads document.querySelector('[aria-modal]'); export isModalOpen() next to Dialog if a second caller appears. | App.tsx |
| 6 (US4) | architecture | LOW | Palette query duplicated in Palette and CommandPalette; selection index not keyed by entry id. | Palette.tsx |
| 6 (US4) | architecture | LOW | Command ids are free strings and can collide with ActionId; future specs should namespace (e.g. "resize.*"). | commands.ts |
| 6 (US4) | contract | LOW | A user who already bound another action to Mod+K gets a silent clash (first match wins); note in docs/status.md. | shortcuts.ts |
| 6 (US4) | spec-compliance | LOW | Ctrl+K off macOS and ⌘P unchanged lack explicit tests; focus-return regression test passes with and without fix in jsdom (guard only). | CommandPalette.test.tsx |
US4: FR-013 (Ajustes/Logs) and focus fixed in WP-06F; fuzzyFilter removed. No CRITICAL/HIGH open.
| 7 | ui-verifier | LOW | UpdateNotice, other dialogs and native Tauri behaviour not checked in the live walk. | UpdateNotice.tsx |
| 7 | implementer | LOW | e2e screens seed test fails on a fresh daemon at the inbox permission-card poll (screens.spec.ts ~326); pre-existing, so full `screens` run is red and docs/redesign/despues C-* images are not generated yet. | app/e2e/screens.spec.ts |
