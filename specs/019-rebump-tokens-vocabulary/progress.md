# Progress — 019-rebump-tokens-vocabulary

Branch: 019-rebump-tokens-vocabulary · Base: db3d3e3 · Started: 2026-12-03
Mode: format=html commits=yes autonomy=auto

| WP | Phase | Group | Status | Attempts | Commit | Notes |
|----|-------|-------|--------|----------|--------|-------|
| WP-01 | 1 | 1A | done | 1 | 99fd1f6 | phase 1 reviewed |
| WP-02 | 2 | 2A | verified | 1 | c6f9644 | files extended: ui/Toggle|Segmented|Button|OptionCard.css, TaskTabs.css, playground/FlowView.css ; --wait-on light = #140c00 (white 4.20:1), record in T020 |
| WP-02F | 2 | 2F | done | 1 | fix-phase2 | fix: .md-img-ask, .toast-more/.toast-clear to --ctl, guard self-test |
| WP-03 | 3 | 3A | verified | 1 | phase3 | tray shares origin: inferred from config, not run |; T009 no separate RED run |
| WP-04 | 3 | 3B | verified | 1 | phase3 | T014 no App test (tsc only) |
| WP-05 | 4 | 4A | done | 1 | phase4 | prose "tu checkout" leftovers (see report) |
| WP-06 | 5 | 5A | done | 1 | 0b74812 | tests not seen RED separately |
| WP-07 | 6 | 6A | pending | 0 | | |

Commits: one per phase (tasks.md). Uncommitted user files (docs/status.md, docs/handoff/, docs/redesign/*, specs/018-mobile-ui/) must never be staged.

## Open findings

| Phase | Reviewer | Severity | Finding | File |
|-------|----------|----------|---------|------|
| 1 | test-reviewer | MEDIUM | raw-colour scan misses named colours/oklch/lab/hwb and TSX inline styles | app/src/styles.test.ts:43 |
| 1 | test-reviewer | MEDIUM | body() strips unanchored `:root[data-theme="light"] {` rules, hiding raw colours there (latent) | app/src/styles.test.ts:23 |
| 1 | test-reviewer | LOW | contrast runs on media block only; selector text asserted, not behaviour | app/src/tokens.test.ts |
| 2 | spec-compliance | MEDIUM | .toast-more/.toast-clear on --bd2 (FR-005) | Toast.css | -> WP-02F
| 2 | test-reviewer | HIGH | .md-img-ask is a button exempted as placeholder | styles.test.ts:158 | -> WP-02F
| 2 | test-reviewer | MEDIUM | guard ignores outline/background-color; no self-test | styles.test.ts:161 | -> WP-02F
| 2 | test-reviewer | LOW | LIGHT_FORCED_RE unanchored in tokens.test.ts; duplicate primary-tx pair; .btn-p .kbd only via token pair | tokens.test.ts | -> WP-02F partly
| 2 | test-reviewer (recheck) | MEDIUM | --bd2 guard: background-color only checked on `.toggle .sw`, box-shadow not covered | app/src/styles.test.ts |
| 3 | architecture | MEDIUM | first paint may use OS scheme: applyStoredTheme runs in a deferred module script; fix = inline head script in app/index.html | app/index.html, theme.ts |
| 3 | architecture | MEDIUM | React `theme` state is a 4th copy without subscription; storage event from another window leaves Settings stale (useSyncExternalStore) | App.tsx:181 |
| 3 | test-reviewer | MEDIUM | theme reconcile in App.tsx (daemon wins, setPreference, failure toast) has no test | App.tsx:181 |
| 3 | architecture/test | LOW | mount GET can overwrite a just-picked theme; failed PUT leaves it local; onSchemeChange misnamed; storage listener at import; daemon does not validate theme values; weak assertions (useWidth 960/961 tautology, storage corrupt/unrelated key, throwing storage, test cleanup, Claro/ArrowLeft) | see reports/phase3-*.md |
| 4 | WP-05 | LOW | prose "tu checkout" / "con el checkout limpio" intentionally left (not labels) | see WP-05 report |
| 4 | spec-compliance | MEDIUM | UI prose still says "tu checkout"/"your checkout" (spec.md:44 intent); reword or record exemption in decisions.md | ProjectView.tsx:69, TaskScreen.tsx:829, NewTaskDialog.tsx:399, legacy.ts |
| 4 | spec-compliance | LOW | docs/usage.md:633 bold "in your checkout" reads as a label; "worktree" in ProjectSettings.tsx:158; vocab.test regexes only match exact strings | docs/usage.md, ProjectSettings |
| 3 | ui-verifier | LOW | Theme selector, data-theme, mirror and no-flash pass. Scenario "controls lighter" holds only in dark: light --ctl #80838a is darker than --bd #e3e3df (more contrast, as intended); spec wording only. Native tray not checked. | reports/phase3-ui-verifier.md |
| 6 | WP-07 | MEDIUM | T021 screenshots not captured: e2e screens seed test fails at app/e2e/screens.spec.ts:328 (permission card never shows "ls -la"; not checked against main); no project-settings screen in the spec | reports/WP-07-implementer.md |
| 6 | WP-07 | LOW | docs/status.md entry added by WP-07 is left uncommitted (file has user edits) | docs/status.md |
