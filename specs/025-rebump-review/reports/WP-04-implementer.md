## WP-04 — done
Tasks:    T009 ✓, T010 ✓, T011 ✓, T012 ✓
Files:
- app/src/reviewDrafts.ts (+ .test.ts) — useReviewDrafts(task, present?) hook, draftKey, toSendable (del->old, add/ctx->new)
- app/src/components/DiffRows.tsx (+ test, DiffRows.css) — optional onComment / commentsAt, `<button aria-label="Comentar línea N">`; markup byte-identical without props
- app/src/components/ReviewBar.tsx / .css / .test.tsx — ReviewBar, CommentBox (⌘↵/Esc), DraftCard
- app/src/components/ChangesView.tsx (+ test) — wiring; drafts only for task owners (not `@project`); stale = file not in change list or line missing from an opened diff
- app/src/i18n/en/ReviewBar.ts — English pairs for new strings
Tests:    reviewDrafts (6), DiffRows (+3), ReviewBar (5), ChangesView (+1). `cd app && npx tsc --noEmit && npx vitest related --run <files>` + coverage/styles tests: pass (194).
Notes:
- Cleared shared cache app/node_modules/.vitest-cache (main repo's node_modules, via symlink) because the i18n glob was stale; node_modules symlink in the worktree REMOVED.
- styles.test limits radii to 7/10/14/11, so the "+" button uses 7px.
- ReviewBar only renders when the Changes view has files; the e2e (WP-05) must use that view.
