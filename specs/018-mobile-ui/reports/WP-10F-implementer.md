## WP-10F — done
Tasks:    Bandeja CSS ✓
Files:    app/src/mobile/mobile.css — rules for m-inbox, m-filter, m-card (+kind accents), m-actions, m-question, m-stop-all, m-sheet (bottom sheet, safe-area), .btn touch override (min 44px)
Tests:    styles.test.ts 7/7 pass (type/radius scale, no raw colours); tsc ok; build:mobile ok (CSS 2.9 KB gz). Full vitest run exceeded the 2 min tool timeout and ran in the background; its tail showed no failures but I did not see the final count.
Notes:    CSS only, tokens only. .m-filter button.on / [aria-pressed] both styled since the markup's active marker was not checked.
