# WP-07 UI verification, feature 020 @ preview slot 4 (http://localhost:1504, fresh state)

Method: preview of this worktree; fixture repos registered (signal repo, parent); 5 free tasks created, LIBRE-1 started (--checkout --no-prompt) so the task screen has a workspace tree. Browser pane used for a first drag check (PASS); the rest driven with headless Chromium (Playwright, 1400x900, light and dark) reading real DOM/aria values. UI language was English (browser locale), so «Sin resultados» appeared as "No results". Console errors: none. Network 4xx/5xx: none.

## 1. Tree resizer
- PASS default width 260 (aria-valuenow 260, min 180, max 640, vertical separator, tabindex 0)
- PASS drag 100px left: 260 -> 360, localStorage delilah.tree-width = 360
- PASS Left +16, Right -16, Shift+Left +48, Shift+Right -48 (right-side panel: Left widens)
- PASS Home -> 180, End -> 640
- PASS double-click resets to 260 (stored 260)
- PASS reload keeps width (292 before, 292 after; stored 292)
- PASS (with note) hide tree with handle focused (Meta+B and the delilah:toggle-tree event): focus lands on the task `main` area, not body. The brief said "tree toggle"; spec FR/US3 allows "toggle or main area, never body", so it conforms.

## 2. Dialogs
- PASS "New task": role=dialog, aria-modal=true, 15x Tab + 5x Shift+Tab never left the dialog; Esc closes; focus back on the "New task" opener
- PASS "Delete…" (backlog task): same, 15x Tab inside, Esc closes, focus back on "Delete…"
- NOT CHECKED UpdateNotice: depends on the Tauri updater state, not reachable in the browser preview
- NOT CHECKED other dialogs (Jira import, Add project, Open PR): not individually walked

## 3. Command palette
- PASS Meta+K opens from inbox, board and task screen; input focused (combobox, "Command palette"), first row aria-selected
- PASS Meta+K again closes (all three screens)
- PASS empty query: 5 commands (New task, Open the Inbox, Open the board, Open Jira, Open Projects) then 4 latest tasks (LIBRE-5..2)
- PASS "ban": LIBRE-1 Banner nuevo, LIBRE-2 Bandeja vacia; Down/Up move the selection
- PASS Esc closes, focus returns to the previously focused sidebar button
- PASS no match ("zzzzqq"): "No results" (English locale; Spanish string not seen)
- PASS Enter on a task opens it (LIBRE-1 screen)
- PASS "ajustes" -> Settings screen opens; "logs" -> delilahd logs dialog opens, Esc closes
- PASS "bandeja" filters to the task LIBRE-2 (quickstart step 5; there is no «bandeja» command in this build, the Inbox command is "Open the Inbox")
- PASS Meta+P still opens the file finder ("Open file") on a task screen
- PASS light and dark both give the same results (screenshots in the scratchpad, not attached)

## Not checked
- Native-only (Tauri menu, Dock, updater): NOT CHECKED
- Quickstart step 1 (tsc/vitest) and step 6 (DELILAH_SCREENS captures): not run here

## Side effects
Cleanup: preview stopped (slots 1504/7504 closed). State is in fixtures/preview-home-4 (git-ignored). One stray project Idea session was opened on `parent` by a mis-click of mine; it lives only in the preview state.

VERDICT: PASS (UpdateNotice and native parts NOT CHECKED)
