# Phase 4 architecture review (d072c81..881e0cb)

Verdict: PASS. No CRITICAL or HIGH findings.

Coupling: SidebarShell uses only the public Resizer props and storedWidth (readWidth/writeWidth). It matches TreeResizer, which is the other consumer. Persistence stays in the caller and the drag moves only the CSS variable, so there is no re-render per pointer move. Resizer reads props through `latest`, so a drag that ends after a re-render commits correctly. The `scope=".body"` selector and the `.sb-top button` fallback are string-coupled to App.css and Sidebar markup. `.sb-top button` is covered by the focus test. i18n: the title string already exists in en/legacy.ts, and the new en/SidebarShell.ts is picked up by the glob. No i18n problem.

[LOW] app/src/components/Sidebar.css:83
Problem: `.side-shell > .resizer.resizer-grows-right { right: -3px; }` repeats what Resizer.css:5 already sets, so there are two sources for the strip position.
Fix: Delete the rule and the comment. Keep the comment on why the shell must not clip only if the shell gets an overflow rule.

[LOW] app/src/components/SidebarShell.tsx:6 vs Sidebar.css:1
Problem: The constants 180 (min) and 640 (mainMin) are duplicated as literals in the CSS (`min-width: 180px; max-width: calc(100% - 640px)`). Nothing ties them together, so they can drift. The max of 380 and the 248 default exist only in TS.
Fix: Have SidebarShell set `--side-min` and `--side-main-min` inline next to `--side-w`, and use them in the CSS. Or add a test that reads Sidebar.css and compares the values.

[LOW] app/src/components/SidebarShell.tsx:32
Problem: `room` uses `body.clientWidth - mainMin`, which matches the CSS `max-width: calc(100% - 640px)` only while `.side-shell` is a direct child of `.body`. If the window shrinks, CSS clamps the visual width but `width` state and aria-valuenow stay stale until the next interaction.
Fix: Accept this, or note the assumption in a comment. A ResizeObserver is not worth it for now.
