## Spec compliance — US2 dialogs (WP-04, T010–T014, fcb8a46..ced0869)

Covered:
- FR-009 / AC1 (trap, aria-modal): already in Dialog.tsx:65; new tests Dialog.test.tsx "Tab stays in the top dialog", "Tab in a single dialog never leaves it" (controls+3, both directions; SC-003 shape).
- AC2 (focus returns): Dialog.tsx cleanup; tests "Escape closes only the top dialog, and focus returns step by step", "focuses main when the opener is gone".
- AC3 / FR-009 (update notice): UpdateNotice.tsx now role="group", no aria-haspopup, aria-expanded kept, Escape closes + focuses pill; tests: labelled group, Escape+focus, outside mousedown.
- T012 audit: dialogs.audit.test.ts; grep confirms role="dialog" only in ui/Dialog.tsx:65.
- Plan item 4 (Tab stopPropagation): Dialog.tsx; test "stops Tab from reaching ancestors".
- Changed test "has an accessible pill": consistent with AC3/T011 (no aria-haspopup); acceptable.

Missing: none against T010–T014.

Extra: none beyond tasks (the aria-expanded assertion is a harmless tightening).

Deviates:
- HIGH: Dialog.tsx falls back to document.querySelector("main")?.focus(), but the only <main> (app/src/App.tsx:402, className "shell-main") has no tabIndex={-1}. In a real browser focus() on a non-focusable element is a no-op, so when the opener is gone focus stays on body, violating FR-009/FR-010 ("never rest on the page body"). The test passes only because its fixture sets tabIndex=-1 on its own <main>. Fix: add tabIndex={-1} to App.tsx main (and ideally outline:none), or have the fallback set tabindex. The same gap applies to plan item 3 (Resizer fallbackFocus default main).

Untested:
- MEDIUM: SC-003 "every dialog of the app" (Tab controls+3, Escape returns to opener in 100%) is checked only on the shared Dialog, not per dialog. Acceptable since the audit proves all go through Dialog, but the audit is a regex on role=dialog; an overlay that is a custom backdrop without role="dialog" (e.g. InboxView/JiraView overlays, Menu) would not be caught. Not verified here whether they present as dialogs.
- LOW: UpdateNotice Escape handler calls setOpen(false) and pill.focus() synchronously and only when open; focus return when panel closes via the pill toggle or outside click is not asserted (spec only requires Escape).
- LOW: Dialog.test "opener gone" test removes the opener but the "gone" button inside Host is unrelated dead code.
- LOW: Escape in UpdateNotice listens on document; if a Dialog is open at the same time its Escape stopPropagation is React-level, so both could close. Edge case, not in spec.

Tests not run by me (read-only review).

VERDICT: ⚠️ GAPS (1 HIGH, 1 MEDIUM, 3 LOW; 0 CRITICAL)
