feat: resizable sidebar, fold button on top and rail badges

## What and why

The sidebar's only fold button sat at the bottom, under a long project list, and the rail hid the Inbox count, the one number the app exists to surface. Now the fold button is at the top in both modes, the sidebar can be dragged between 180 and 380 px so long task titles are readable, and the rail shows the Inbox and Tasks counts and a "waiting for you" mark on project avatars. ⌘\ and the remembered fold choice work as before.

## Changes

- **Shell (US1, US2):** new `SidebarShell` wrapper owns the sidebar width; right-edge resizer built on the generic `Resizer` (pointer, arrow/Home/End keys, double-click resets to 248 px, width remembered per viewer). Rail keeps its fixed 56 px and has no resize edge. The sidebar never takes the room the main column needs (640 px minimum).
- **Fold button (US1):** moved to the top of the wide sidebar and the rail, same screen position in both; bottom fold row removed.
- **Titles (US3):** every sidebar row title is one line with an ellipsis and a full-text tooltip; trailing items (count, lock, state) stay visible; no horizontal scroll.
- **Rail badges (US4):** Inbox badge (waiting colour, none at zero), Tasks badge (neutral), "99+" cap; project avatar waiting mark in the top-right corner; every rail item has an accessible name and tooltip with its count or state.
- **Tooltips:** added to the "Sin proyecto" and "Ajustes" rows.
- **Strings and tokens:** new visible strings through `t()` (Spanish); colours from existing tokens; no change to task ordering or grouping.

## How to test

- `cd app && npx tsc --noEmit`
- `cd app && npx vitest run` (129 files, 1583 tests)
- Playwright: `app/e2e/sidebar.spec.ts`
- Visual captures: `DELILAH_SCREENS` before/after captures in `specs/022-rebump-sidebar-shell/captures/`
- Preview: `scripts/preview.sh`, then in the UI:
  1. Click the fold button at the top; the rail shows, the button stays in the same corner; click again; reload and the choice is kept.
  2. Drag the sidebar's right edge: it stops at 180 and 380 px; double-click resets to 248 px; reload keeps the width; Tab to the separator and use Home/End/arrows.
  3. Use a task with a long title at 180 px: one line, ellipsis, tooltip with the full title, key and status visible.
  4. Fold the sidebar with 6 inbox items and a project waiting on you: Inbox shows 6, the project avatar has the mark, the letter stays readable.

## Compatibility

No HTTP API, CLI or stored-data change. The sidebar width is a new per-viewer setting in local storage; a missing or invalid value falls back to the default. No version bump: the release is decided separately.

## Docs updated

- `docs/usage.md`: fold button, resizing, rail badges.
- `docs/status.md`: spec 022 status.
- `docs/decisions.md`: decisions for the shell change (width range, room rule, rail badges).
- `specs/022-rebump-sidebar-shell/`: spec, plan, tasks, progress and verification notes.

## Reviews

- Phase reviews passed for phases 2–6 (spec compliance and architecture). One HIGH finding (no live feedback while dragging, shadowed by inline `--side-w`) was fixed in WP-04F.
- UI verification (preview, dark theme, 1024x768): all four user stories pass in the browser. Light theme and the `aria-value*` attributes were not read in the browser; both are covered by unit tests and the light-theme captures.

## Known failures

- `app/e2e/screens.spec.ts`: permission-card test fails; it is pre-existing on the base branch and not caused by this change.

## Open LOW findings

- 180 and 640 px limits are duplicated as TS constants and CSS literals in `SidebarShell.tsx` and `Sidebar.css`; nothing ties them together.
- `room` matches the CSS max-width only while `.side-shell` is a direct child of `.body`; the stored width and `aria-valuenow` can be stale after a window shrink until the next interaction.
- Focus handoff is tested only wide to rail; rail to wide and the resizer-separator case are untested.
- Rail: the project task count at the avatar's bottom-right slightly touches the letter.
- At 180 px a selected row shows only the first letter or two of its title, because the key and icons take the space.
- "Mostrar N más" and "Backlog · N" rows have an ellipsis but no tooltip.
- Unrelated and pre-existing: `GET /api/v1/prs` is polled roughly 750 times in a few minutes of use. Not in scope here.
