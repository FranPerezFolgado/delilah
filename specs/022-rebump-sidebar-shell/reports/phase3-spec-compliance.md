## Spec compliance — Phase 3 (US1, T007–T009)
Covered:
- FR-001 ✓ top button in both navs: Sidebar.tsx `top` (.sb-top) first child of rail and wide nav; bottom Row and rail foot toggleBtn removed. Test: "puts the fold button first and keeps it out of the foot, wide and rail" (Sidebar.test.tsx).
- FR-002 ✓ same toggleBtn (label, tooltip with toggle-sidebar hint, onToggleRail); App.tsx untouched; click test calls onToggleRail.
- T007 ✓ first focusable, label/tooltip, no fold in .sb-foot, Ajustes kept, click, focus across flip (wide to rail).
- T008 ✓ .sb-top + effect keyed on `rail` (useLayoutEffect).
- T009 ✓ x=28 in both modes: wide 8 (nav padding) + 4 + 16 (32px .ib half); rail centred by align-items in 56 px; both have 10px top padding, so same y.
- Decision 4 ✓. Decision 7 partial (see below).
- Sidebar.tsx edits local: refs/effect near top, `top` const, one `{top}` per nav, removal of two fold elements. No title edits. Spec D merge risk low.
- Checks: Sidebar.test.tsx 45/45 pass; tsc clean.
Missing: none for this phase.
Extra: none.
Deviates: none.
Untested / notes (LOW):
- Focus handoff only tested wide to rail; rail to wide not tested. Resizer-separator case deferred to T012 (expected).
- The effect only refocuses if activeElement is body/null after the flip; relies on the old element's removal dropping focus. Works in jsdom; real-browser behaviour not verified. onBlur clears the flag only when relatedTarget is set, so unmount blur without a target is intended.
- Spec task says the button is "first focusable"; the test selector `nav button, nav [tabindex]` is fine.

VERDICT: ✅ COMPLIANT (no CRITICAL/HIGH findings)
