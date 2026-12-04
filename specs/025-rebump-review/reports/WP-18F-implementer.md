## WP-18F — done
Tasks:    1 ✓ (ci passed to ArmedBanner), 2 ✓ (distinct line-button names)
Files:
- app/src/components/PrView.tsx — `ci={pr.snapshot?.ci}` on ArmedBanner
- app/src/components/PrView.test.tsx — new PrView-level test (pending/failure show "Waiting for checks", success shows "Will merge…"); existing armed test now expects "Waiting for checks" (its ci is pending)
- app/src/components/DiffRows.tsx — aria-label: "Comentar línea N (añadida)" / "(eliminada)" / plain for context; markup unchanged without comment props
- app/src/i18n/en/ReviewBar.ts — EN pairs "(added)" / "(removed)"
- app/src/components/DiffRows.test.tsx, ChangesView.test.tsx — selectors updated (DiffRows also asserts the plain label is absent on a line with only add/del)
- app/e2e/pr.spec.ts — add-line regex now `(añadida)`; the armed banner selector is "Esperando checks" (the fixture's check is IN_PROGRESS, so the fix makes the banner say that)
Tests:    `npx tsc --noEmit` ok; `npx vitest run` 1600 passed; `npx playwright test e2e/pr.spec.ts` 4 passed
Notes:    ReviewBar.test.tsx and MergeWhenGreen files needed no change.
