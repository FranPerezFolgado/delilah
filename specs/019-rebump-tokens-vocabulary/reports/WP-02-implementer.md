## WP-02 — done
Tasks:    T004 ✓, T005 ✓, T006 ✓, T007 ✓, T008 ✓
Files:    app/src/tokens.test.ts — KNOWN_LOW and stale test removed; --ctl in NAMES; MARKS pairs (3:1: --ctl/--wait/--neutral/--focus on bg/side/panel/card/dialog); primary-tx on primary key-hint pair; comment on excluded --sel/--hov and disabled
          app/src/styles.css — --ctl (dark #767981, light #80838a), light --tx3 #666970, --wait #a8701a, --neutral #80838a in both light blocks; light --wait-on changed (see Notes); .btn/.input use --ctl; `.btn-p .kbd`
          app/src/styles.test.ts — INTENTIONAL_BD2 test + "named controls use --ctl" test; body() light-forced regex anchored (^, m flag); comment that playground/art/outfit.ts (ts, sprite palette) is outside the raw-colour scan by design
          components/{AskCard,BoardView,JiraView,NewTaskDialog,SpecPanel,TaskTabs}.css, components/ui/{Button,OptionCard,Segmented,Toggle}.css, playground/FlowView.css — border (and switch track background) --bd2 -> --ctl
Tests:    cd app && npx tsc --noEmit && npx vitest run src/tokens.test.ts src/styles.test.ts: 19 pass. Full npx vitest run: 120 files, 1436 pass. RED seen first for both tests.
Notes:
- Brief said app/src/ui/*; real path is app/src/components/ui/*.
- --wait-on: #ffffff only gives 4.20:1 on the new amber, so I used #140c00 (4.62:1) in both light blocks (dark unchanged #2a1a05). Record in docs/architecture.md (T020).
- Classification. Controls -> --ctl: .ac-opt, .ac-reply, .board-chip, .board-more button, .jv-chip, .jv-task (clickable row), .choice, .sp-chip, .sp-box, .btn, .input, .seg, .toggle, .toggle .sw (track), .b-s, .opt, .ttabs-new, .fv-zoom button. Intentional --bd2: .ac-num (decorative badge), .ntd-dirty (notice), .dialog/.menu/.toast (surfaces), .prchip, .un-panel, .tp/.tp-card (tray), .fl-bubble, plus the T006 list.
- OPEN: ui/Toast.css `.toast-more, .toast-clear` are buttons with --bd2 border; Toast.css not in my allowed files, so kept in the intentional list with a comment. Move to --ctl when someone owns it, and remove it from INTENTIONAL_BD2.
- app/src/editor/codemirror.ts:29-30 still var(--bd2) (outside list, not CSS).
- Nothing staged/committed; user files untouched.
