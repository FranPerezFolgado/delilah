# Tasks: Spec J

## Phase 1: shared dot (WP-1)
- [x] T001 [US1] `components/ui/StatusDot.{tsx,css,test.tsx}`, export from `ui/index` (FR-001, FR-003)
- [x] T002 [US1] `StatusBadge.css` shapes for `::before` (FR-001)
- [x] T003 [US1] `vocab.ts` `sessionDotLabel` + test + English strings

## Phase 2: adoption (WP-2, parallel with WP-3)
- [x] T004 [US1] Sidebar rows, session rows, folded summary; row name includes status (FR-002)
- [x] T005 [US3] Sidebar "Sin tareas" for an empty project (FR-008)
- [x] T006 [US1] TaskTabs and TaskView session dots (FR-002)
- [x] T007 [US1] PrBadge and ChecksBlock names and CI shapes (FR-001, FR-002)
- [x] T008 [US1] Menu bar popover dots; FloorMini count name (FR-002)

## Phase 2: states (WP-3, parallel with WP-2)
- [x] T009 [US2] StatusBar "Conectando…" and retry; disconnected banner dot shape (FR-004)
- [x] T010 [US2] App re-fetches on reconnect (FR-005)
- [x] T011 [US3] Board empty state (FR-006)
- [x] T012 [US3] Project view "Nueva tarea" (FR-007); Office explanatory line (FR-009)
- [x] T013 [US4] Jira view and import dialog states; Jira status dot name if it has no adjacent text (FR-010)

## Phase 3: verification (WP-4)
- [x] T014 Full `tsc` + `vitest`, e2e suite, screenshots in `e2e/screens.spec.ts`, UI check in a preview
- [x] T015 `docs/usage.md`, `docs/status.md`, `docs/decisions.md`
