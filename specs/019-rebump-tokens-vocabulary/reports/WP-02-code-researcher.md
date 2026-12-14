## Map for WP-02 (T004-T008)

Files:
- app/src/styles.css:2-17 dark `:root` tokens (--bd2 #41434a, no --ctl yet); 18-36 light media block `:root:not([data-theme="dark"])` (--bd2 #d2d2cd, --tx3 #6b6e75, --wait #c58a2a, --neutral #8a8d93); 37-~55 forced `:root[data-theme="light"]` (identical values). T005 edits both light blocks and the dark block.
- app/src/styles.css:83 `.btn` border var(--bd2) (task says l.66: stale). :86-87 `.btn-p` (primary-tx on primary). :90 `.kbd` border var(--bd2): intentional per T006, do not change. :111 `.input` border var(--bd2) (task says l.94: stale); :113 `textarea.input`. No select rule found in this file.
- app/src/components/AskCard.css:12 `.ac-opt`, :16 `.ac-num` (also --bd2, not in T007 list), :18 `.ac-reply`; :2 `.ac-chat` is intentional (card).
- app/src/components/BoardView.css:4 `.board-chip`, :9 `.board-more button`.
- app/src/components/JiraView.css:6 `.jv-chip`, :38 `.jv-task` (not in T007 list), :71 `.javatar.none` dashed (avatar placeholder, intentional).
- app/src/components/NewTaskDialog.css:26 `.choice`; :20 `.ntd-dirty` (not in T007 list; a notice box, not a control).
- app/src/components/SpecPanel.css:17 `.sp-chip`, :24 `.sp-box`.
- Control borders OUTSIDE the WP allowed list (decide owner): app/src/components/ui/Toggle.css:1 `.toggle` and :4 `.toggle .sw`; ui/Segmented.css:1 `.seg`; ui/Button.css:4 `.b-s`; ui/OptionCard.css:1 `.opt`; ui/PrChip.css:2; ui/Dialog.css:2, ui/Menu.css:3, ui/Toast.css:3,12,16 (surfaces, not controls); components/TaskTabs.css:23 `.ttabs-new`; playground/FlowView.css:8 `.fv-zoom button`; codemirror.ts:29-30 (`.cm-searchMatch`, tooltip).
- Intentional --bd2 (keep, per T006): ConversationView.css:3, FirstRun.css:1,5, InboxView.css:31 `.tag`, Markdown.css:22,23,26, MarkdownImage.css:4, ProposalCard.css:1 `.pc`, PrView.css:9, UpdateNotice.css:11, styles.css:67,70 scrollbar, styles.css:90 `.kbd`.

Patterns:
- tokens.test.ts is a parser over the raw CSS (comments stripped): `LIGHT_MEDIA_RE`/`LIGHT_FORCED_RE` pick the two light blocks; `THEMES` maps dark/light to parsed token objects.
- tokens.test.ts:46-58 `SURFACES` and `PAIRS` (tuples [fg, bg], checked >= 4.5 unless `KNOWN_LOW` has the key `"<theme> <fg> on <bg>"`); :60-66 `NAMES` (every token must exist in both themes as #rrggbb). :72-74 `KNOWN_LOW` holds only `"light --tx3 on --side"`; :96-102 is the "stale" test that reads KNOWN_LOW. T004 must delete both KNOWN_LOW and that stale test, and add `--ctl` to NAMES (:61) and the new pairs to PAIRS.
- styles.test.ts: `sheets` = every app/src CSS file keyed "./x.css"; `body()` (l.27-32) strips comments and the token blocks from styles.css only. `ALLOW` (l.81-96) holds sub-element font/radius exceptions; `violations()` checks font-size/border-radius, not border colours. No --bd2 test exists yet: T006 adds a new describe here, scanning `border*` declarations per selector across `sheets`.
- Token blocks are the only place with raw hex (test l.40-47), so new --ctl values go in styles.css token blocks only.

Tests:
- app/src/tokens.test.ts (contrast, names, both-light-blocks identity, color-scheme) and app/src/styles.test.ts (no raw colours, old token names, scale). Run: `cd app && npx vitest run src/tokens.test.ts src/styles.test.ts`.

Watch out:
- Line numbers in tasks.md for .btn (66) and .input (94) are stale; current are 83 and 111.
- Editing light tokens in styles.css changes both light blocks; the identity test (tokens.test.ts:104) fails if only one is edited.
- ui/Toggle.css, ui/Segmented.css, ui/Button.css, ui/OptionCard.css, TaskTabs.css and playground/FlowView.css hold control borders but are outside the WP file list: T007 is incomplete without them, or the owner must confirm they stay on --bd2.
- The T006 "intentional" list does not name .dialog/.menu/.toast/.opt/.ntd-dirty/.ac-num/.jv-task; the test will fail on them unless the list (or the control list) is extended.
- Other callers of tokens: app/src/editor/codemirror.ts:29-30 uses var(--bd2) (not a CSS file, outside the allowed list).
