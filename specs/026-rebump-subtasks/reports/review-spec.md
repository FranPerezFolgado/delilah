## Spec compliance — 026 phases 1 and 2 (T001–T011), range c9d9e188..HEAD

Static review of the diff and tests; no tests were run. Paths are relative to the repo root.

Covered: US1.1, US1.3–US1.5, US2.1, US3.1–US3.2, US4.1, US4.2 (see D2), US5.1–US5.5, FR-001, FR-002 (no migration), FR-004, FR-005 (nothing found that changes normal tasks or project screens).

Key evidence:
- Detach: `crates/delilah-core/src/hierarchy.rs` `check_detach` (test `detach_refusals`); `crates/delilah-daemon/src/api_hierarchy.rs:188` with tests at 718–911 (skip add/clear, refusals, atomicity, parent ready); CLI test `detach_takes_a_task_key`.
- Parent screen: `TaskScreen.test.tsx:983-1011`, `TaskMenu.test.tsx:170-254`, `SubtaskList.test.tsx:33-101`.
- Parent PR is forced to draft by the daemon (`pr_api/open.rs`, test `a_parent_task_pr_is_a_draft_unless_progress_is_ready`), so "Open PR (draft)" holds although the dialog checkbox starts unchecked.

Missing: none.

Deviates:
- D1 (Medium) US1.2 "no new Claude session is offered": an ended session of a parent task that renders in chat view still shows "Reabrir", which calls `api.reopenSession` and starts Claude again. `app/src/components/ConversationView.tsx:484-490` shows it whenever `!session.live`; `app/src/components/TaskScreen.tsx:944-948,1016-1023` passes `onReopen={reopen}` with no parent check. Only the `ReadOnlyBanner` button and the Claude entries in "+ Session" and the shortcut were removed.
- D2 (Low) US4.2 / US1.3: with all subtasks merged, the only "Mark ready" in the PR tab sits inside a closable notice (`app/src/components/PrView.tsx:497-504`). After closing it the PR card has no button until the view remounts or the data changes. With several drafts, the Subtasks tab button sends the user to that tab. The closable notice predates this change.
- D3 (Low) FR-003 vocabulary: the new Spanish string "Marcar PR como listo" is masculine, while the app says "la PR" and "Marcar como lista". "Merged" is also "integradas" in `SubtaskList.tsx` and "fusionadas" in the new board and PR strings.

Extra (small, none asked by spec or plan):
- "Abrir cambios" button in the parent summary card (`SubtaskList.tsx`).
- Parent board cards no longer show phase bars (`BoardView.tsx`, test "a parent card has no phase bars").

Untested:
- US1.2 for an ended chat-view session of a parent (the case in D1). The test at `TaskScreen.test.tsx:1002` checks the tabs and the session switch.

VERDICT: GAPS (1 Medium, 2 Low)
