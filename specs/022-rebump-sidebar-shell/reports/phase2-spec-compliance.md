## Spec compliance — Phase 2 (Foundational: shell wrapper), 9856cc9..bfa0f34

Covered:
- T003 ✓ app/src/components/SidebarShell.test.tsx: wrapper div.side-shell#sidebar-panel, valid stored width (300), null/"abc"/"100"/"500" -> 248, storage throws -> 248, rail class and no role=separator.
- T004 ✓ SidebarShell.tsx:5-6,9-17: constants exactly as specified, readWidth via useState initialiser, class `side-shell[ rail]`, id, inline `--side-w`, no Resizer (as required). The inline-style allowlist was updated (inline-style.test.ts:7).
- T005 ✓ App.tsx: `<SidebarShell rail={rail}>` around `<Sidebar>`, props unchanged (diff is re-indentation plus the import); the ⌘\ / toggle-sidebar / railPref code is untouched.
- T006 ✓ Sidebar.css:1-2 shell rules match plan §2 verbatim; the old `.sidebar` block and `nav.sidebar{width:248px}` are merged into one rule (`flex:1; width:auto; min-width:0`, gap 2px as the old nav.sidebar override gave); the 56px rail rule is kept.
- Plan decisions 1-3 (phase scope): shell owns the width, the layout contract holds, and the state is useState(readWidth).
- Checks run: tsc --noEmit clean; vitest SidebarShell, inline-style and Sidebar tests: 52/52 pass.

Missing: none for this phase (Resizer, onChange/writeWidth, focus fallback are later phases).

Extra: exports SIDEBAR_WIDTH_KEY (harmless; the Resizer will need it). Progress/report docs updated.

Deviates: none.

Untested (acceptable here):
- The CSS layout contract (max-width keeps main >= 640, wide look unchanged at 248) is not unit-tested. It is deferred to the captures and ui-verifier (T030).
- The wide look is only "unchanged" if no other rule relied on `.sidebar{width:232px}`. The 248 override won before, so the effective width stays 248 via --side-w.

Notes (LOW): the plan says the width state lives in the shell and `readWidth` is called once at mount, so a shell remount re-reads storage; fine.

VERDICT: ✅ COMPLIANT
