## Spec compliance — Phase 4 re-check (HIGH-1, fix 6991d4d)
- Same element: SidebarShell.tsx:16 inline `--side-w` on `.side-shell`; Resizer scope=".side-shell" (l.27); Resizer.tsx:59,71,81 does `handle.closest(".side-shell").style.setProperty`, so the drag writes the element holding the inline value. FIXED.
- room: SidebarShell.tsx:30 uses `shell.parentElement.clientWidth - mainMin` (the shell's parent, = .body), matching CSS max-width calc(100% - 640px). Infinity fallback if no parent. OK.
- Re-render mid-drag: the style prop value is unchanged during a drag (state only changes on commit), so React does not rewrite the DOM; SidebarShell.test.tsx "a pointer drag moves --side-w..." rerenders mid-drag and asserts 288px kept, then 308px, no setItem until lostpointercapture, one commit (308). Covered. Resizer reads `latest` props, so ending after a re-render commits correctly.
- FR-003: pointer drag now live (unit test + e2e mid-drag width check, sidebar.spec.ts); keyboard/dblclick untouched. FR-006: clamp via room unchanged in semantics; existing e2e 640 tests remain; the removed `.side-shell > .resizer` CSS rule duplicated Resizer.css, no behaviour change. No new gaps. Extra: none.
Residual LOW (already logged): 180/640 duplicated in TS and CSS; stale width state after window shrink.

VERDICT: ✅ COMPLIANT
