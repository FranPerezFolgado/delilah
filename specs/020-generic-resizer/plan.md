# Implementation Plan: Generic resizer, keyboard-safe dialogs and ⌘K palette

**Branch**: `020-generic-resizer` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/020-generic-resizer/spec.md`; gaps raised by [checklists/a11y-keyboard.md](checklists/a11y-keyboard.md) are resolved in [research.md](research.md).

## Summary

Turn the tree-only `TreeResizer` into a generic `Resizer` in `app/src/components/ui/` (props for limits, growth direction, live CSS variable and extra room (persistence stays with the caller)), keep `TreeResizer` as a ~15-line adapter with the tree's configuration so its look, storage key and callers do not change, close the dialog/focus gaps (update notice becomes a disclosure; Dialog gets a focus fallback and a nested-dialog test; keyed-list focus is test-first, fixed only where a test fails), and add a ⌘K palette (new action `command-palette`, a generic `Palette` UI piece, and a tiny command registry other specs register into). Frontend only: no daemon, API, migration or version change.

## Technical Context

**Language/Version**: TypeScript, React (Vite) in `app/`
**Primary Dependencies**: none new (Vitest + Testing Library already used)
**Storage**: `localStorage` (existing key `delilah.tree-width`; new widths use their own keys). No daemon storage.
**Testing**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; everything: `npx vitest run`. Screens: `app/e2e/screens.spec.ts` with `DELILAH_SCREENS`.
**Target Platform**: macOS Tauri app and the same UI in a browser preview
**Project Type**: desktop app (web UI part only)
**Performance Goals**: no React re-render per pointer move while dragging (kept from today); palette filter over a few hundred tasks is instant (no debounce needed)
**Constraints**: do not edit `styles.css`, theme, `i18n.ts`, `useWidth.ts` (spec 019); new strings inline `t("…")`; component CSS next to the component; no new colours (reuse existing variables such as `--tx3`)
**Scale/Scope**: 1 new generic resizer + 1 adapter, 1 palette (UI piece + feature component + registry), 1 shortcut action, 3 small fixes (UpdateNotice, Dialog fallback, resizer focus fallback), tests

## Constitution Check

`.specify/memory/constitution.md` is still the unfilled template: there are no project gates to evaluate. The project's own rules (CLAUDE.md) apply instead and are respected: tests first, no version bump, docs updated (`docs/status.md`, `docs/usage.md` for ⌘K and resizer behaviour, `docs/decisions.md` for the registry and the update-notice decision), no touching the installed daemon (verification in `scripts/preview.sh`). Re-check after design: no violations.

## Design decisions (details in research.md)

1. **`Resizer`** (`ui/Resizer.tsx` + `Resizer.css` + `Resizer.test.tsx`): props `width, min, max, defaultWidth, grows ("left"|"right"), controls, label, title?, storageKey?, scope (CSS selector of the ancestor that carries the variable), cssVar, room?(scopeEl) => max px, onChange`. Drag moves only the CSS variable; commit once on release (same as today). Keys: grows-left panel: ← widens; grows-right: → widens; Shift ±48, plain ±16; Home/End min/max; double-click default. Pointer events already cover touch and pen; `touch-action: none` on the strip; no separate touch UI (touch is out of scope beyond that).
2. **`TreeResizer` adapter** keeps its exported name and props, so `TaskScreen.tsx` and `TreeResizer.test.tsx` keep working; `session.ts` `TREE_WIDTH`, `clampTreeWidth`, `treeWidth`, `setTreeWidth` keep their signatures and delegate to `storedWidth`. `TreeResizer.css` moves into `Resizer.css`, same rules (strip 6 px, line 2 px, `var(--tx3)`), same look.
3. **Focus fallback of the resizer**: it remembers focus with focus/blur and, if it unmounts while focused, moves focus to the element with `aria-controls={controls}` that is not itself (in the task screen: the tree toggle in the header), else to `fallbackFocus` (default `main`), never leaving it on the body.
4. **Dialog**: on close, if the opener is gone, focus `main`; Tab handling stops propagation so a nested dialog (portal) does not double-handle; tests cover nested `ConfirmDialog` inside `Dialog`, Escape closing only the top one, and focus return. Existing tests keep passing.
5. **UpdateNotice**: stop calling the panel a dialog: remove `role="dialog"` and `aria-haspopup="dialog"`, use `role="group"` with `aria-label`; Escape closes it and returns focus to the pill; outside-click stays.
6. **Keyed lists**: tests first for the Sidebar task list, the Inbox list and the tree toggle: focus and scroll stay on the same key across a refresh, and move to next/previous/container when the row disappears. Fix only what a test shows failing. Other lists are out of scope.
7. **⌘K**: new `ActionId` `"command-palette"`, default `Mod+K`, group "General", label "Abrir la paleta de comandos" (it appears in Settings → Shortcuts through the existing registry; TerminalPane already lets registered combos through, so ⌘K works with the terminal focused, like ⌘P). `App.tsx` opens it only if no `[aria-modal="true"]` is open; pressing ⌘K while it is open closes it. Entries = registered commands + tasks. `commands.ts`: `registerCommand({ id, label, hint?, run, keywords? }) → unregister`, read with `useSyncExternalStore`. Built-in commands registered by a `useBuiltinCommands(run)` hook in `CommandPalette.tsx` (App.tsx only gets one mount line plus the `Mod+K` case, to keep the 019 overlap minimal): the "General" actions (inbox, board, Jira, projects, playground, new task), toggle sidebar, quick open; Ajustes and Logs only if `App.tsx` already has a single handler for them. Commands of other specs register themselves; the palette never imports them.
8. **Palette UI**: `ui/Palette.tsx` (combobox + listbox, ↑/↓ wrap, Home/End, Enter, selection scrolled into view, live region "N resultados" / "Sin resultados", built on `Dialog`); `components/CommandPalette.tsx` builds entries. Ranking: a small label scorer in new `fuzzy.ts` (subsequence, case/accent-insensitive, prefix and word-start bonus), tested on labels; QuickOpen's path scorer is NOT moved or touched; empty query shows 5 commands then 4 most recent tasks; with a query, by score, commands before tasks on ties; cap 9. Task entry: "KEY · title"; Enter opens it in its chat view.

## Project Structure

### Documentation (this feature)

```text
specs/020-generic-resizer/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/ui-components.md
├── checklists/{requirements.md,a11y-keyboard.md}
└── tasks.md              # next phase
```

### Source Code

```text
app/src/
├── components/ui/
│   ├── Resizer.tsx / Resizer.css / Resizer.test.tsx   (new, generic)
│   ├── storedWidth.ts / storedWidth.test.ts           (new)
│   ├── Palette.tsx / Palette.css / Palette.test.tsx   (new, generic)
│   ├── Dialog.tsx (+ test)                            (fallback focus, nested)
│   └── index.ts                                       (exports)
├── components/TreeResizer.tsx (+ .test.tsx)           (adapter; .css removed)
├── components/CommandPalette.tsx (+ test)             (new: entries for the app)
├── components/UpdateNotice.tsx (+ test)               (disclosure)
├── components/Sidebar.tsx / InboxView.tsx             (only if a focus test fails)
├── commands.ts / commands.test.ts                     (new registry)
├── fuzzy.ts / fuzzy.test.ts                           (new label scorer)
├── shortcuts.ts (+ test)                              (new action)
├── editor/session.ts (+ test)                         (tree width helpers delegate)
└── App.tsx                                            (open/close palette, register built-ins)
docs/: status.md, usage.md, decisions.md
```

**Structure Decision**: web UI only, generic pieces under `components/ui/` (existing convention), feature glue beside the other components; no new top-level folders.

## Work packages (for slicing)

- **P1 Resizer**: `storedWidth`, `Resizer`, `TreeResizer` adapter, `session.ts` delegation, focus fallback. Files: `ui/Resizer*`, `ui/storedWidth*`, `TreeResizer*`, `editor/session*`, `ui/index.ts`.
- **P2 Dialogs and focus**: `Dialog`, `UpdateNotice`, list focus tests. Files: `ui/Dialog*`, `UpdateNotice*`, tests (and `Sidebar.tsx`/`InboxView.tsx` only on failure).
- **P3 Palette**: `commands.ts`, `fuzzy.ts`, `ui/Palette*`, `CommandPalette*`, `shortcuts.ts`, `App.tsx`, (QuickOpen untouched).
- **P4 Docs and screens**: docs, e2e screens (`before/after`), target crops in `docs/redesign/objetivo/C-*.png`.

P1, P2 and P3 share no files, except `ui/index.ts` (P1 and P3 both export): sequence the exports or give `index.ts` to one package. P3 touches `App.tsx` and `shortcuts.ts`, which spec 019 may also edit: merge order is a risk noted in research.md.

## Plan review (architecture-reviewer)

No CRITICAL. Applied: label scorer instead of moving QuickOpen's path scorer; `storageKey` dropped from `Resizer`; `fallbackFocus` prop; `useBuiltinCommands` hook to keep `App.tsx` edits minimal; `index.ts` ownership. Kept on purpose: the palette (user decision Q1=A) but as the last package P3, separable into its own branch/PR and landing after spec 019; keyed-list tests are time-boxed; `scope`/`cssVar` selectors accepted. Before freezing the API, check spec B (split) needs: do not add props for it speculatively.

## Complexity Tracking

No constitution violations. Extra surface worth noting: a registry (`commands.ts`) is a small global store; justified by FR-014 (other specs register commands without editing the palette). Rejected: passing a command list from `App.tsx` only (each later spec would edit `App.tsx`).
