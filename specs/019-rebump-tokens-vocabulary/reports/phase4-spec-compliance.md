## Spec compliance — Phase 4 (US3 vocabulary, T017-T018), commit 051ef2d

Covered: FR-010 / SC-004 / US3 scenarios 1-2 for labels. The three SC-004 strings plus "Hacer merge", "Mergear", "Your checkout", "In your checkout", "Isolated (worktree)" and "Start in a worktree" have 0 hits in src UI literals, src/i18n/en/*.ts, e2e and docs/usage.md (app/src/vocab.test.ts "one vocabulary", 3 tests). Labels read "En mi carpeta"/"In my folder" and "Copia aislada"/"Isolated copy" (ProjectsView.tsx:26, WherePicker, NewTaskDialog, ProjectSettings, BacklogTaskView; en pairs updated). PrView is clean: "Fusionar", "Fusionar #{n}", "Fusionar igualmente" map to "Merge", "Merge #{n}", "Merge anyway" (i18n/en/PrView.ts:20-21,43). T017 RED and T018 GREEN done; leftovers are listed in the test comment.

Deviates: none against FR-010 or SC-004 as written. FR-010 covers "workspace-mode and merge labels"; SC-004 lists three exact strings. The leftover prose is not a label and matches none of those strings.

Leftover prose, judged:
- ES: ProjectView.tsx:69 "sobre tu checkout"; TaskScreen.tsx:829 "Claude sobre tu checkout, sin tarea."; NewTaskDialog.tsx:399 "rama de tu checkout"; legacy.ts:257 "con el checkout limpio".
- EN pairs: i18n/en/ProjectView.ts:3, legacy.ts:152, 242, 257 ("your checkout", "a clean checkout").
- docs/usage.md:548, 588, 643, 684 ("your checkout"); 633 bold "**in your checkout**".
Verdict on these: they do not break FR-010 or SC-004 (not labels, not the banned strings). They do not follow the user-story intro (spec.md:44, "every place that says ... 'your checkout' ... uses the same words"). A user who sees "En mi carpeta" on the picker and "tu checkout" in the tooltip on the same screen meets two terms for one concept.

Findings:
- MEDIUM: spec.md:44 intent is only partly met. The ES/EN prose above still says "checkout". Either reword ("sobre tu carpeta" / "on your folder", "con la carpeta limpia") or record in spec.md:115 or decisions.md that descriptive prose is exempt. As written, 115 exempts only internal names in docs, CLI and code, not UI prose.
- LOW: docs/usage.md:633 bolds "**in your checkout**" as an option name, next to "**in an isolated copy**" (line 636, changed). It reads as a label and is the inconsistent half of the pair. Change it to "**in my folder**".
- LOW: UI prose "cada worktree necesita" (ProjectSettings.tsx:158, en/ProjectSettings.ts:8) shows a user-visible "worktree". spec.md:115 exempts internal names only in docs, CLI and code. The test does not scan for it, since it only looks for the "Iniciar en un worktree" string.
- LOW: the test regexes cover only exact strings. They would not catch new "checkout" prose, so the leftovers rely on the comment. Acceptable, but the exemption list is not enforced.

Extra: none. Untested: none. The only behaviour added is the vocab test.

VERDICT: ⚠️ GAPS (0 CRITICAL, 0 HIGH, 1 MEDIUM, 3 LOW). FR-010 and SC-004 are met as written. The leftover prose contradicts neither, but it falls short of the US3 intent in spec.md:44 unless an exemption is documented.
