# Work packages: 027

| WP | Tasks | Depends | Allowed files (under `app/src`) |
|---|---|---|---|
| WP-1 | T001–T003 | — | `components/ui/*`, `vocab.ts`, `i18n/en/vocab.ts` |
| WP-2 | T004–T008 | WP-1 | `vocab.ts`(+test), `components/{Sidebar,TaskView,TaskTabs,PrBadge,ChecksBlock}.*`, `components/PrView.css`, `playground/FloorMini.*`, `tray/*`, their `i18n/en/*` |
| WP-3 | T009–T013 | WP-1 | `App.tsx`(+test), `components/{StatusBar,DisconnectedBanner,BoardView,ProjectView,JiraView,JiraImportDialog,SubtaskList,TaskScreen}.*`, `playground/Building.*`, `styles.css`(+test), their `i18n/en/*` |
| WP-4 | T014–T015 | WP-2, WP-3 | `app/e2e/*`, `docs/*` |

WP-2 and WP-3 share no files and run in parallel.
