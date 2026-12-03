# US2 architecture review (fcb8a46..ced0869)

Verdict: no CRITICAL. 1 HIGH, 2 MEDIUM, 3 LOW.

[HIGH] app/src/components/ui/Dialog.tsx:27 (with app/src/App.tsx:402)
Problem: the opener-gone fallback calls `document.querySelector("main")?.focus()`, but the real `<main className="shell-main">` has no tabIndex={-1}, so focus() is a no-op in the app. Focus falls to body, which is the bug the fallback exists to fix. The test passes only because it renders its own `<main tabIndex={-1}>`. The Dialog also now depends silently on a shell invariant.
Fix: add tabIndex={-1} to the shell main in App.tsx. Add an App-level test, or make Dialog set the attribute itself before focusing (`if (!m.hasAttribute("tabindex")) m.tabIndex = -1`). Better, take a `restoreFocus` target from the shell instead of querying the DOM.

[MEDIUM] app/src/components/ui/Dialog.tsx:25-28
Problem: nested dialogs are DOM and React descendants of the outer one. If the outer closes while the inner is still open (e.g. both unmount together), cleanups run in sequence. The outer focuses its opener, then the inner's opener (inside the outer, now disconnected) falls back to main and steals focus. The order is React-version dependent. Tests cover only inner-then-outer close.
Fix: add a test for simultaneous unmount. Consider a small module-level dialog stack so only the top dialog restores focus, or skip the fallback when focus is already outside any dialog and not on body.

[MEDIUM] app/src/components/ui/Dialog.tsx:44
Problem: Tab stopPropagation on the React synthetic event also stops the native event at the root, so any document-level Tab listener (global hotkeys, UpdateNotice-style handlers) is silenced while a dialog is open. Nesting is solved by event bubbling, which is implicit coupling: it works only because the inner dialog is rendered inside the outer's subtree. A portal-rendered Dialog would still bubble through React but would not be in the outer's DOM.
Fix: guard on `e.target`/`e.defaultPrevented` or use a shared stack instead. At least document the "nested = rendered as a child" requirement on Dialog and in contracts/ui-components.md.

[LOW] app/src/components/ui/dialogs.audit.test.ts:19
Problem: the grep audit is brittle. It scans only non-test .tsx files. It misses `role: "dialog"` in objects, `.ts`/`.jsx`, `createElement`, `role={ROLE}` constants, and `alertdialog`. The regex `["'{]+` also matches loosely. A passing audit does not prove there is only one dialog implementation.
Fix: widen it to .ts/.tsx/.jsx and match `\brole\s*[=:]\s*\{?\s*["'](alert)?dialog`. Or replace it with an ESLint `no-restricted-syntax` rule on JSXAttribute role="dialog", which is more robust and gives editor feedback. Keep the test only as a backstop.

[LOW] app/src/components/UpdateNotice.tsx:37-42
Problem: the disclosure has Escape-to-pill focus return, but the document-level keydown handler also fires for an Escape meant for an open Dialog (Dialog's stopPropagation does not reach native document listeners registered outside React's root path). The panel can close, and the pill can take focus, while a dialog is on top.
Fix: ignore the event if `e.defaultPrevented` or if `document.querySelector('[aria-modal="true"]')` exists. Or attach the listener to `root` via onKeyDown instead of document.

[LOW] app/src/components/UpdateNotice.tsx:54-62
Problem: a11y semantics are right (role=group plus aria-label, aria-expanded, no aria-haspopup). The disclosure has no aria-controls, and the group label duplicates the button name, so screen readers announce it twice.
Fix: optional. Add an id plus aria-controls, or use a shorter group label.
