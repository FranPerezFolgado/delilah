# Progress — 022-rebump-sidebar-shell

Branch: 022-rebump-sidebar-shell · Base: ea54fea · Started: 2026-12-03
Mode: format=html commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | 1A | done | 1 | 9856cc9 | |
| WP-02 | 2 | 2A | done | 1 | bfa0f34 | |
| WP-03 | 3 | 3A | done | 1 | d072c81 | tests written with code, no separate RED run |
| WP-04 | 4 | 4A | done | 2 | 881e0cb, 6991d4d | |
| WP-05 | 5 | 5A | done | 1 | 21cf6f0, ab327fe | phase 5 compliant |
| WP-06 | 6 | 6A | done | 1 | 7a45b02 | phase 6 compliant |
| WP-07 | 7 | 7A | done | 1 | 753c3cd | |
| WP-08 | 7 | 7A | done | 1 | 753c3cd | |
| WP-09 | 7 | 7B | done | 1 | c14348a | ui-verifier PARTIAL: all 4 stories pass; aria-value* and light theme not read in the browser (covered by unit tests and the claro captures) |

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 2 | architecture | LOW | 180/640 duplicated as TS constants and CSS literals (can drift) | SidebarShell.tsx, Sidebar.css |
| 2 | spec-compliance | LOW | layout CSS untested until the After captures (WP-09) | Sidebar.css |
| 3 | spec-compliance | LOW | focus handoff tested only wide→rail; rail→wide and the resizer-separator case (T012) untested | Sidebar.test.tsx |
| 4 | architecture | LOW | 180/640 limits duplicated in TS and CSS; nothing ties them together | SidebarShell.tsx, Sidebar.css |
| 4 | architecture | LOW | `room` matches CSS max-width only while .side-shell is a direct child of .body; stored width/aria-valuenow stale after a window shrink until next interaction | SidebarShell.tsx |
| 4 | spec-compliance | HIGH (fixed in WP-04F) | no live feedback while dragging: scope was .body, shadowed by inline --side-w | SidebarShell.tsx |
| 5 | spec-compliance | LOW | "Mostrar N más" / "Backlog · N" rows have ellipsis but no tooltip (not a spec row kind) | Sidebar.tsx |
| 5 | spec-compliance | LOW | ellipsis / no horizontal scroll at 180 px only checkable in the After captures (WP-09) | Sidebar.css |
| 6 | spec-compliance | LOW | rail padding not clipping the badge/avatar mark is visual only, no test (check in WP-09 captures) | Sidebar.css |
| 9 | ui-verifier | LOW | project count at avatar bottom-right slightly touches the letter in the rail | Sidebar.css |
| 9 | ui-verifier | LOW | selected row at 180 px shows only "C…" of its title (key + icons take the space) | Sidebar.css |
| 9 | ui-verifier | INFO | GET /api/v1/prs polled ~750 times in a few minutes in the preview; unrelated to this spec | daemon/app |
