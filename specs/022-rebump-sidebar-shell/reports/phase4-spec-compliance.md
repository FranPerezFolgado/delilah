## Spec compliance — Phase 4 (US2 resizer), d072c81..881e0cb

Covered: T010 (SidebarShell.test.tsx: separator attrs, arrows/Shift/Home/End + storage, dblclick reset, no separator in rail, unfold restores width, room clamp 900->260 / tiny->180, focus hand-off), T012 (SidebarShell.tsx:20-37), T013 (Sidebar.css:82-83, no overflow hidden on shell), FR-004, FR-005, FR-003 keyboard/dblclick. EN string added (src/i18n/en/SidebarShell.ts).
T011 e2e (app/e2e/sidebar.spec.ts) is NOT startup-only: it covers startup (900px, stored 380), after ⌘\ forcing wide, after window resize to 860 and back to 1100, each asserting main >= 640. FR-006 covered in all four cases.

HIGH-1 Deviates (FR-003 pointer drag): SidebarShell.tsx:16 sets inline `--side-w` on `.side-shell`, but the Resizer is given `scope=".body"` (SidebarShell.tsx:32), so a drag does `.body.style.setProperty("--side-w", ...)` (ui/Resizer.tsx:~84). The nearer inline value on `.side-shell` shadows it, so the sidebar does not follow the pointer during the drag. It only jumps on release, when state updates. Plan decision 1 says the var is written on the wrapper itself ("scope is the wrapper's closest .side-shell's own element"); T012 text says `.body` (spec internally inconsistent). `.body` is still needed for `room`. Fix: scope=".side-shell" with room computed from `shell.parentElement.clientWidth` (or set the var on `.body` and drop the inline style, but then max-width/min-width must still hold). No test exercises pointer drag, so nothing catches this.

Untested: pointer drag (pointerdown/move/up) on the sidebar resizer, in both unit and e2e. Not required by T010 literally, but it hides HIGH-1.

Missing: none of T010-T013 outright. Extra: none.

VERDICT: GAPS
