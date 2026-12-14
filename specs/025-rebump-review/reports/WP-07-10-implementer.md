## WP-07+WP-10 — done
Tasks:    T016 ✓, T017 ✓, T024 ✓, T025 ✓
Files:
- app/src/components/ChecksBlock.tsx (new) — "Checks · N" title, summary (Checks en verde / N check(s) fallan / N en curso), status dot with shape per outcome plus text, name/link, duration or detail, "Reintentar" only on failed+rerunnable (shows daemon error in role=alert), omitted-count line from checks_total/checks_shown. Auto-fix switch untouched in PrView head.
- app/src/components/MergeWhenGreen.tsx (new) — MergeWhenGreenButton (ConfirmDialog naming PR, base, method, "solo mientras Delilah esté abierto"), ArmedBanner (waiting/merging, "Cancelar"), droppedText (cancelled -> null; unknown reason -> generic text, so a future `head-changed` falls back gracefully), shared METHODS.
- app/src/components/PrView.tsx — uses ChecksBlock and the merge-when-green pieces; arm handler (toast if daemon merged at once), disarm, rerun; moved METHODS/check helpers out; "Fusionar" unchanged (disabled with reason).
- app/src/components/PrView.css — tokens only; block, banner, shape marks.
- app/src/i18n/en/ChecksBlock.ts, MergeWhenGreen.ts (new) — English pairs.
- Tests: ChecksBlock.test.tsx, MergeWhenGreen.test.tsx (new), PrView.test.tsx (7 new in "checks and merge when green").
Tests:    cd app && npx tsc --noEmit clean; npx vitest run src/components src/i18n src/styles.test.ts: 80 files, 1081 pass (includes i18n coverage and styles guards).
Notes:
- api.ts not touched (types already matched the daemon). `dropped.reason` is a plain string in the UI, so new reasons need no type change.
- Live update uses the existing Prs SSE (`on("prs", load)`), no new code.
- Arm is only offered when a method is known (same condition as Fusionar) and the PR has checks.
- node_modules symlink removed; I deleted the shared vitest cache dirs when i18n tests were stale.
- Not checked in a browser (no preview run).
