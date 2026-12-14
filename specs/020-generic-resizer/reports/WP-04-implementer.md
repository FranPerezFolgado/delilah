## WP-04 — done
Tasks:    T010 ✓, T011 ✓, T012 ✓, T013 ✓, T014 ✓
Files:    app/src/components/ui/Dialog.tsx — opener-gone fallback to `main`; Tab stops propagation
          app/src/components/ui/Dialog.test.tsx — fallback, nested Escape/focus return, Tab trap (controls+3), Tab not bubbling
          app/src/components/UpdateNotice.tsx — panel role="group", no aria-haspopup, Escape returns focus to pill
          app/src/components/UpdateNotice.test.tsx — group/no dialog, Escape focus return, outside mousedown; pill test updated (no aria-haspopup)
          app/src/components/ui/dialogs.audit.test.ts — new, only ui/Dialog.tsx may have role="dialog"
Tests:    RED first (6 failed), then GREEN; npx tsc --noEmit clean; npx vitest run src/components passes
Notes:    No CSS touched. Existing "has an accessible pill" test asserted aria-haspopup="dialog"; changed to the new contract.
