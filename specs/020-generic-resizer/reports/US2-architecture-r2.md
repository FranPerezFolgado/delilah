# US2 architecture re-review (ced0869..fd5cb22)

Verdict: no CRITICAL, no HIGH. 0 MEDIUM, 2 LOW. All four earlier findings are resolved.

Resolved
- HIGH (main not focusable): Dialog now calls focusProgrammatically(main), which sets tabindex=-1 before focus(). The real `<main className="shell-main">` (App.tsx:402) needs no change. The new test renders a plain `<main>` and would fail on the old code, where focus() was a no-op.
- MEDIUM (simultaneous unmount): the fallback now skips when activeElement is a real element outside this dialog. Order-independent: parent-first leaves focus on the restored opener, and child-first lets the outer restore last. Caveat: the test's `<main />` has no tabindex, so it passes against the old code (focus() was a no-op there). It does guard the new code, because without the `at` check focusProgrammatically would steal focus.
- MEDIUM (nested contract): documented in contracts/ui-components.md (the nested dialog must be a React and DOM descendant). The Tab stopPropagation coupling remains by design, now stated.
- LOW (UpdateNotice Escape): guarded on `[aria-modal="true"]`. The test would fail without the fix. Dialog's own Escape already stops native propagation, so the guard covers other modals and callers.

focus.ts is sound: tiny, one responsibility, and its regex is identical to the one Resizer used inline. Resizer's behaviour is unchanged. Dialog (a ui/ sibling) and Resizer both depend on it, which is the right direction.

[LOW] app/src/components/ui/Dialog.tsx:32
Problem: the guard "focus is on anything real, outside this dialog, so skip the fallback" also skips when a user-focused unrelated element exists. That matches intent but is implicit.
Fix: none needed. Optionally name the condition, e.g. a `focusIsElsewhere` const.

[LOW] app/src/components/ui/focus.ts:3
Problem: the tagName regex ignores `disabled`, hidden inputs and `contenteditable`. This is harmless for current callers (main, a toggle).
Fix: none now. Note the limit in the docstring if it gains more callers.
