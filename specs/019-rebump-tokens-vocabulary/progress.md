# Progress — 019-rebump-tokens-vocabulary

Branch: 019-rebump-tokens-vocabulary · Base: db3d3e3 · Started: 2026-12-03
Mode: format=html commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | 1A | done | 1 | 99fd1f6 | phase 1 reviewed |
| WP-02 | 2 | 2A | verified | 1 | | files extended: ui/Toggle|Segmented|Button|OptionCard.css, TaskTabs.css, playground/FlowView.css ; --wait-on light = #140c00 (white 4.20:1), record in T020 |
| WP-03 | 3 | 3A | pending | 0 | | |
| WP-04 | 3 | 3B | pending | 0 | | |
| WP-05 | 4 | 4A | pending | 0 | | |
| WP-06 | 5 | 5A | pending | 0 | | |
| WP-07 | 6 | 6A | pending | 0 | | |

Commits: one per phase (tasks.md). Uncommitted user files (docs/status.md, docs/handoff/, docs/redesign/*, specs/018-mobile-ui/) must never be staged.

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 1 | test-reviewer | MEDIUM | raw-colour scan misses named colours/oklch/lab/hwb and TSX inline styles | app/src/styles.test.ts:43 |
| 1 | test-reviewer | MEDIUM | body() strips unanchored `:root[data-theme="light"] {` rules, hiding raw colours there (latent) | app/src/styles.test.ts:23 |
| 1 | test-reviewer | LOW | contrast runs on media block only; selector text asserted, not behaviour | app/src/tokens.test.ts |
