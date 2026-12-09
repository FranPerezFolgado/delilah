# Plan: Spec J

**Stack**: React + TS (`app/`), vitest. No Rust, no migration, no API change.

## Design decisions

0. **CI states map once** (`ciTone` in `vocab.ts`): failure → err, success → ok, pending → run, anything else → neutral. The shape overrides in `PrView.css` go away.
1. **One dot component** `components/ui/StatusDot.tsx`: `<StatusDot tone label? className? />`. With `label` it renders `role="img"`, `aria-label`, `title`; without, `aria-hidden`. It adds the class `sdot` plus the tone; callers keep their own class (`sb-dot`, `ttab-dot`, `tv-dot`) for size and colour, so existing selectors keep working. Shapes live only in `StatusDot.css`, with a selector strong enough to beat the callers' `background`. `StatusBadge.css` repeats the shapes for its `::before` (a pseudo-element cannot use the component).
1b. **Task tabs** derive the dot name from `dot` and `ended` inside `TaskTabs` (no `TaskScreen` change); a tab with neither (starting) has no name.
2. **Labels** come from the existing vocabulary: `statusOf(...).label` for tasks; new `sessionDotLabel(session)` in `vocab.ts` ("Te espera", "Trabajando", "Inactiva", "Terminada").
3. **Connecting** is derived (`status === "up" && lastOk === null`), so `connection.ts` keeps its two states and nothing is disabled while connecting. The status bar gets `connecting` and `onRetry` props.
4. **Re-fetch on reconnect**: an effect in `App.tsx` calls the existing `refresh()` when `conn.status` goes from `down` to `up`.
5. **Empty states** reuse the existing `.empty` class and `Button`; no new empty-state abstraction (three small, different cases).
5b. **"Conectar Jira"** from the dialog is an optional `onConnectJira` prop, threaded App → TaskScreen → SubtaskList; inside the Jira view it closes the dialog and reloads settings (loader extracted from the effect).
6. **Narrow edits** in `TaskScreen.tsx`, `Sidebar.tsx`, `BoardView.tsx`: spec 026 is changing them in parallel.

## Files

`components/ui/StatusDot.{tsx,css,test.tsx}`, `components/ui/StatusBadge.css`, `vocab.ts`; `components/{Sidebar,TaskView,TaskTabs,PrBadge,ChecksBlock,StatusBar,DisconnectedBanner,BoardView,ProjectView,JiraView,JiraImportDialog}.tsx` (+ css), `playground/{Building,FloorMini}.tsx`, `tray/TrayWindow.tsx`, `App.tsx`, `i18n/en/*`, `e2e/screens.spec.ts`, `docs/{usage,status,decisions}.md`.

## Risks

- Accessible names that gain the status can break exact-name queries in unit and e2e tests: update them in the same package.
- Merge with spec 026 in `Sidebar.tsx`, `BoardView.tsx`, `docs/decisions.md`.
