## WP-11 — done
Tasks:    T046 ✓, T047 ✓, T048 ✓, T049 ✓, T050 ✓, T051 ✓, T052 ✓, T053 ✓
Files:    crates/delilah-daemon/src/history.rs (new) — `GET /api/v1/tasks/{key}/history?before=&limit=` (newest first, limit default 50, cap 100, `next` cursor, 404 unknown task, summary = kind + first short text field, ≤200 chars) + 2 tests
          crates/delilah-daemon/src/api.rs — route; lib.rs — `mod history;`
          crates/delilah-daemon/src/auth/class.rs — row `GET /api/v1/tasks/{key}/history` Read (router-walk green)
          app/src/api.ts, api.test.ts — `HistoryEvent`, `HistoryPage`, `api.history(key, before?, limit=30)` + test
          app/src/mobile/screens/{Tasks,Task}.tsx (+tests); components/{Conversation,TerminalTab,ChangesTab,HistoryTab,Details}.tsx (+tests)
          app/src/mobile/MobileApp.tsx — mounts Tasks (#/tasks) and Task (#/task/KEY); router.ts untouched
          app/src/mobile/mobile.css — styles for the new classes (scale test green)
          app/src/i18n/en/mobile.ts — new strings (reused existing desktop keys where they existed)
Tests:    history: pages_newest_first_with_a_cursor, the_limit_is_capped_and_an_unknown_task_is_404; api.history; Tasks (list/subtasks, phase filter, open, phase change confirm + error, live, stale); Task (tabs, lazy tabs, Terminal only with a pty session, unknown task); Conversation (order, send via reply + "Message sent to Delilah", chip, error keeps text, stale, live reload, no raw HTML/img/javascript: links, target=_blank rel=noopener); TerminalTab (token subprotocol as 2nd WebSocket arg, disableStdin, nothing ever sent, draws at announced size); ChangesTab; HistoryTab; Details (PR/CI, Jira, saving mode, autopilot on/resume, done+Undo, reopen+Undo, stop behind sheet, cancel, stale, error).
          cargo test -p delilah-daemon: 1226 passed; tsc ok; vitest run: 1547 passed (136 files); npm run build:mobile ok: initial 147.1 KB gzip (limit 250), TerminalTab/ChangesTab are lazy chunks, no xterm in the initial load.
Notes:    - `mod history;` is declared in lib.rs (approved); the #[path] workaround is gone. cargo test -p delilah-daemon: 1226 passed.
          - react-markdown + remark-gfm now ship in the mobile initial bundle (about +50 KB gzip vs WP-10). Own `SafeMarkdown` in Conversation.tsx (not the desktop Markdown, whose links go through platform `openExternal`, which would act on the Mac): only http(s)/mailto links, as `<a target=_blank rel="noopener noreferrer">`; images render as alt text only; HTML is never rendered.
          - ChangesTab has its own small diff parser (ChangesView's `parse` is not exported and that file is out of scope); it reuses DiffRows.
          - No ToastHost on the phone: "Mensaje enviado a Delilah" and the Undo toast are in-place `.m-toast` status lines (role=status).
          - "Jira ticket" read-only: shown when the key looks like `ABC-123` (key, title, notes); the Task has no Jira fields.
          - Conversation reloads the full conversation (no cursor) on sessions/conversations/activity/resync events and after a send.
          - Terminal tab: shown when the primary open Claude session is live and its runtime is pty. No WebGL/fit addon, no key handler.
          - History summary is derived from the stored event JSON (tag plus phase/reason/repo/mode/label/step); not localized (kind is a kebab-case tag).
          - Backend tests were written with the code, not RED first. vitest cache hid new i18n keys once (clear node_modules/.vitest-cache).
