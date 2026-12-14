# Phase 2 architecture review (9856cc9..bfa0f34)

Verdict: PASS. No CRITICAL or HIGH findings. The shell matches plan decisions 1-3.

## Findings

[LOW] app/src/components/SidebarShell.tsx:4
Problem: SIDEBAR_WIDTH.min (180) and mainMin (640) are repeated as literals in Sidebar.css (`min-width: 180px`, `max-width: calc(100% - 640px)`), so the TS constants and the CSS can drift apart.
Fix: Comment the pairing on both sides, or expose them as CSS vars from the shell. The Resizer phase must read the same constants.

[LOW] app/src/components/SidebarShell.tsx:7
Problem: `const [width] = useState(...)` has no setter yet. The width is fixed for the session until the resizer lands, and the file already exports SIDEBAR_WIDTH_KEY and constants that nothing else uses.
Fix: Fine as a staging step (plan decision 3). Make sure the resizer phase adds the setter and `writeWidth`. Do not move the state into App.tsx.

[LOW] app/src/components/Sidebar.css:1-3
Problem: `nav.sidebar.rail { width: 56px }` stays alongside `.side-shell.rail { width: 56px }`. The nav is `flex: 1`, so the nav's 56px is redundant but harmless. The 56px lives in two places.
Fix: Optionally drop the nav's width and let the shell own it. Keep the rule only if the rail padding depends on it.

[LOW] app/src/App.tsx:384-424
Problem: The diff is mostly re-indentation from the new wrapper. `rail` is passed to both the shell and Sidebar, which is a small duplication but correct (Sidebar still renders the rail variant).
Fix: None needed.

## Checked and fine

- Boundary: Sidebar stays presentational and its props are unchanged. App.tsx only wraps it, as in plan decision 1. There is no circular import. SidebarShell depends only on ui/storedWidth.
- Consistency with TreeResizer: both use readWidth and a CSS custom property set inline. The inline-style allowlist entry is justified and counted (1).
- CSS contract: max-width `calc(100% - 640px)` wins over the stored width, and min-width 180px wins when there is little room. The rail rule resets min and max. No `overflow: hidden`, so the later 3px strip can protrude.
- Specificity: `nav.sidebar.rail` (width 56) beats `.sidebar { width: auto }`. flex: 1 with a basis of 0 fills the shell in both modes.
- The old 232px and 248px width rules are gone. The gap stays at 2px, because the nav rule won before the merge.
- Tests cover the id, the stored and invalid widths, storage failure and the rail class.
