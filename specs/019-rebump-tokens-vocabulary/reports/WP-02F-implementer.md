## WP-02F — done
Tasks:    1 ✓, 2 ✓, 3 ✓
Files:    app/src/components/MarkdownImage.css — .md-img-ask border now --ctl
          app/src/components/ui/Toast.css — .toast-more/.toast-clear border now --ctl
          app/src/styles.test.ts — removed both exemptions; guard also matches outline*/background-color; self-test on synthetic CSS; .btn-p .kbd color test
          app/src/tokens.test.ts — LIGHT_FORCED_RE anchored (^ and m flag); duplicate --primary-tx/--primary pair dropped
Tests:    added "the guard catches border, outline and switch-track background forms", ".btn-p .kbd sets color var(--primary-tx)". RED first (exemptions removed: 2 violations), then GREEN: tsc + vitest run tokens/styles = 21 passed.
Notes:    background(-color) with --bd2 stays flagged only for ".toggle .sw" (kept, now covered by the self-test, so not dead). MarkdownImage.css was the CSS file for .md-img-ask.
