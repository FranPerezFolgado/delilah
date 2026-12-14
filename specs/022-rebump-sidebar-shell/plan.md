# Implementation Plan: Shell and sidebar

**Branch**: `022-rebump-sidebar-shell` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/022-rebump-sidebar-shell/spec.md`; decisions and alternatives in [research.md](research.md).

## Summary

Frontend only. (1) `App.tsx` owns the sidebar width (remembered, 180–380, default 248) and wraps `Sidebar` in a small shell element that also carries the generic `Resizer` of spec C on its right edge (wide mode only). (2) `Sidebar.tsx` moves the fold button to a top row in both modes (same position) and drops the two bottom fold controls. (3) Every row title is single-line with ellipsis and tooltip (CSS plus the few rows that lack the `title`). (4) The rail gets count badges on Inbox and Tareas, a top-right "waiting" mark on project avatars, and accessible names with counts. No daemon, API, migration, token or version change.

## Technical Context

**Language/Version**: TypeScript, React (Vite) in `app/`
**Primary Dependencies**: none new (`ui/Resizer`, `ui/storedWidth`, `ui/Count`, `ui/IconButton`, all in the parent branch)
**Storage**: `localStorage` key `delilah.sidebar-width` (new; the rail/wide choice keeps `delilah:rail`)
**Testing**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; `Sidebar.test.tsx` extended; Playwright captures via `DELILAH_SCREENS` in `app/e2e/screens.spec.ts`
**Target Platform**: macOS Tauri app and the same UI in a browser preview (`scripts/preview.sh`)
**Project Type**: desktop app (web UI part only)
**Performance Goals**: no React re-render per pointer move while dragging (the Resizer moves only a CSS variable)
**Constraints**: touch only `App.tsx`, `Sidebar.tsx`, `Sidebar.css` and the new `SidebarShell.tsx` (+ tests, docs); no new colours (existing tokens: `--wait`, `--tx3`, `--neutral-bg`…); Spanish strings through `t()`; keep Sidebar.tsx edits local to the nav head/foot and rail so spec D's ordering edits merge cleanly
**Scale/Scope**: 1 width constant + state, 1 shell wrapper, 1 top row, 1 badge component inside Sidebar, CSS, tests, 3 docs

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template: no gates. Project rules (CLAUDE.md) are respected: tests first, no version bump, docs updated (`docs/status.md`, `docs/usage.md`, `docs/decisions.md`), no touching the installed daemon (verification in `scripts/preview.sh`). Re-check after design: no violations.

## Design decisions (details in research.md)

1. **`SidebarShell.tsx` (new, like `TreeResizer.tsx`)** owns the wrapper `<div className="side-shell" id="sidebar-panel">`, the width state/hook, the constants `SIDEBAR_WIDTH = { min: 180, default: 248, max: 380, mainMin: 640 }`, persistence (`readWidth`/`writeWidth`, key `delilah.sidebar-width`) and the `Resizer` (`grows="right"`, `scope=".side-shell"`, `cssVar="--side-w"`, `room = shell.parentElement.clientWidth − mainMin`, `fallbackFocus=".sb-top button"`). `App.tsx` only renders `<SidebarShell rail={rail}><Sidebar …/></SidebarShell>` (children), and sets nothing else; the nav's `overflow-y: auto` would clip a strip on its own edge, which is why the strip lives on the wrapper. The wrapper sets `--side-w` on itself (inline, stable across re-renders so a drag is not reset); `scope` is the wrapper's closest `.side-shell`'s own element, `cssVar` is written there.
2. **Layout contract of the shell**: `.side-shell { position: relative; flex: none; display: flex; width: var(--side-w); min-width: 180px; max-width: calc(100% - 640px); }` with `max-width` winning over the stored width (FR-006 also at startup, on window resize and when ⌘\ forces wide mode in a narrow window; the minimum still wins when the room is smaller). No `overflow: hidden` (the strip protrudes 3 px). `.side-shell.rail { width: 56px; min-width: 0; max-width: none }`. `nav.sidebar` fills it (`flex: 1; width: auto; min-width: 0`); the old `.sidebar` block (`flex: none`, `background`, `border-right`, `overflow-y: auto`, column layout) is merged deliberately with the `nav.sidebar` 248 px rule into one rule, and the 56 px rail rule is kept.
3. **Width model**: `useState(() => readWidth(KEY, SIDEBAR_WIDTH))`; `onChange` sets state and writes.
4. **Fold button at the top**: a `.sb-top` row as first child of both navs (wide and rail) holding the existing `toggleBtn` (same label/tooltip/⌘\ hint). Both rows use the same left offset so the button's centre is at x = 28 px in both modes (rail: centred in 56 px; wide: left padding computed to match). The bottom "Plegar barra lateral" `Row` and the rail's `toggleBtn` in `.sb-foot` are removed. ⌘\ handler in `App.tsx` unchanged. When the mode flips, focus moves to the new top button if the old one had it (small effect keyed on `rail`).
5. **Titles**: done mostly in `Sidebar.css` (`.sb-title` as the shared class, `min-width: 0` on flex rows, trailing items `flex: none`); the TSX is touched only to add the missing `title=` on project heads and "Sin proyecto" (the rows spec D regroups, so those edits are small and kept in their own commit, as is the nav head/foot change). `overflow-x: hidden` on the nav is applied only if the rail's avatar mark (offset −2 px, covered by the rail's 6 px padding) is verified not to clip in the capture. Before deleting `.sb-foot`'s fold controls, check what else the block holds (Ajustes stays).
6. **Rail badges**: a local `RailBadge` (inside `Sidebar.tsx`, built on the existing `Count` classes) positioned top-right of the IconButton wrapper: Inbox `hot`, Tareas neutral, `99+` cap, absent at 0. Project avatar: existing `.sb-hot` dot moved to the avatar's top-right corner outside the letter box (`top:-2px; right:-2px`, 8 px, with a 2 px `--side` ring); per-project count stays (`data-n`). Accessible names: `t("{label}, {n} pendientes")`, `t("{name}, {n} tareas, espera respuesta")`, via `aria-label` and `title`.
7. **Focus**: nothing carries `aria-controls="sidebar-panel"` as a non-separator, so the Resizer falls back to `fallbackFocus=".sb-top button"`; the wide and rail navs are different branches, so the fold button remounts on a flip: an effect keyed on `rail` re-focuses the new top button when the old one (or the resizer) had focus. Both are tested (focus the separator, press ⌘\ → rail's unfold button has focus).
8. **Docs & captures**: `docs/usage.md` (sidebar section), `docs/status.md`, `docs/decisions.md` (shell owns width; button at the top), Playwright captures wide/rail/narrow in light and dark into `specs/022-rebump-sidebar-shell/captures/` for the "After" section (docs/redesign stays untracked in the main checkout).

## Project Structure

### Documentation (this feature)

```text
specs/022-rebump-sidebar-shell/
├── spec.md · spec.html
├── plan.md · plan.html
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/requirements.md
└── tasks.md          # /speckit-tasks
```

### Source Code

```text
app/src/
├── App.tsx                       # renders <SidebarShell rail> around <Sidebar> (a few lines)
└── components/
    ├── Sidebar.tsx               # .sb-top row, bottom fold controls removed, rail badges, title tooltips
    ├── Sidebar.css               # widths, .sb-top, badges, ellipsis rules
    ├── SidebarShell.tsx          # wrapper div, width state/constants, Resizer (new)
    ├── SidebarShell.test.tsx     # width, storage, clamp at startup, focus (new)
    └── Sidebar.test.tsx          # extended; App-level width test in App.test or Sidebar shell test
app/e2e/screens.spec.ts           # captures (wide, narrow 180 px, rail)
app/e2e/sidebar.spec.ts           # FR-006 layout test (new)
docs/{usage,status,decisions}.md
```

**Structure Decision**: single web UI; the width lives in the shell (`App.tsx`) because it needs to wrap the nav with a non-clipping resize strip; `Sidebar` stays a presentational nav that only receives `rail`.

## Test strategy (test-first)

- Stored width wider than the room (e.g. 380 in a 900 px window) → CSS `max-width` keeps the main column ≥ 640 (computed style / layout test in the browser capture); focus handoff on fold.
- Resizer wiring: width read from storage (valid, invalid, out of range → 248), drag via keyboard (←/→, Home/End) updates storage, double-click resets, rail has no separator.
- Top button: present first in both modes, same label rules, none at the bottom, ⌘\ flow unchanged; focus kept across the flip.
- Titles: each row kind has `title` equal to the full text; long title keeps trailing count in DOM.
- Rail: badge text for Inbox (`6`, `99+`, absent at 0), Tareas count, avatar mark class, accessible names.
- Existing Sidebar tests keep passing (they query the old bottom button label: updated to the same label at the top).
