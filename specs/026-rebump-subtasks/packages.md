# Work packages: 026

One phase, group 2A (no shared files; per-component CSS and i18n). T001 already done.

| WP | Tasks | Files | Reviewers |
|----|-------|-------|-----------|
| WP-01 | T002–T004 | `crates/delilah-core/src/hierarchy.rs`, `crates/delilah-daemon/src/{api_hierarchy,api,store,jira_import,integration,inbox}.rs`, `store/*.rs`, `pr_loop/merge.rs`, `crates/delilah-cli/src/*` (+ any file that matches exhaustively on `Refusal`) | security, contract |
| WP-02 | T005–T009 | `app/src/components/{TaskScreen,TaskHeader,TaskMenu,TaskDoneBanner,ContextPanel,SubtaskList,BacklogTaskView,TaskView}.*`, their tests and `app/src/i18n/en/` entries | spec |
| WP-03 | T010–T011 | `app/src/components/{BoardView,PrView}.*`, their tests and `app/src/i18n/en/` entries | spec |
