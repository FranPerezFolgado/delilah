# Research: Shell and sidebar

## R1 — Where does the resize strip live?
**Decision**: a wrapper `.side-shell` in `App.tsx`. **Why**: `nav.sidebar` scrolls (`overflow-y: auto`), which clips an absolutely positioned strip at its edge; the file tree solves it because its panel is not scrolling itself. **Alternatives**: strip inside the nav with `position: sticky` (fragile, scrolls with content); strip as a sibling in `.body` (needs the sidebar width in two places).

## R2 — Default width
**Decision**: 248 px. `Sidebar.css` defines `nav.sidebar { width: 248px }` and later `.sidebar { width: 232px }`; the first has higher specificity, so today's effective width is **248 px**. Verify by measuring in the preview at implementation. Resizer test of spec C used 232 only as an example.

## R3 — Main-column minimum
**Decision**: `mainMin = 640`. The task screen needs room for chat + the file tree (320 min for the main column in the tree plus its own chrome); 640 keeps both usable. Below that the sidebar shrinks toward 180 (the minimum wins).

## R4 — Same position for the fold button in both modes
**Decision**: left-aligned in a top row of fixed height, centred at x = 28 px in both. **Alternative**: right-aligned in wide mode (common pattern) — rejected because the button would jump when the sidebar narrows to the rail.

## R5 — Rail badge look
**Decision**: reuse the `Count` visual language (`.cnt`, `.cnt.hot`) in a small absolutely positioned variant; no new tokens. Waiting mark on avatars reuses `.sb-hot` (`--wait`).

## R6 — Spec D overlap
Spec D edits the ordering code in `Sidebar.tsx`. This plan touches only the rail branch, the top of the wide nav, the foot and title attributes; new logic goes in `SidebarShell.tsx` and a few lines of `App.tsx`.

## R7 — Plan review (architecture-reviewer)
HIGH fixed: FR-006 also enforced by CSS `max-width` (not only while dragging). MEDIUM fixed: `SidebarShell.tsx` wrapper like `TreeResizer`; layout contract and focus handling stated and tested; title edits kept CSS-first and in separate commits to ease the merge with spec D. `mainMin = 640` is a default, recorded in `decisions.md`. LOW: `.side-shell` CSS lives in `Sidebar.css`; the two width rules are merged deliberately.
