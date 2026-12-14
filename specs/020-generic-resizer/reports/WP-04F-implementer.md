## WP-04F — done
Tasks: 1 ✓, 2 ✓, 3 ✓, 4 ✓, addition (Resizer) ✓ (already correct; shared helper)
Files:
- app/src/components/ui/focus.ts (new) — focusProgrammatically(): sets tabindex="-1" if not natively focusable, then focuses
- ui/Dialog.tsx — opener-gone fallback uses it on <main>; skipped if focus already went somewhere real (outer restored its opener)
- ui/Dialog.test.tsx — tests: plain <main> without tabIndex; outer+inner closing together keeps focus on outer opener
- UpdateNotice.tsx / .test.tsx — document Escape ignored while [aria-modal="true"] exists; test added
- ui/Resizer.tsx — inline tabindex logic replaced by the shared helper (it already set tabindex; existing test with plain <main> covers it, so no new test)
- specs/020-generic-resizer/contracts/ui-components.md — className prop, nested-dialog paragraph
Tests: cd app && npx tsc --noEmit && npx vitest run src/components: 71 files, 947 tests pass.
Notes: new tests were not run before the fix, so RED was not observed.
