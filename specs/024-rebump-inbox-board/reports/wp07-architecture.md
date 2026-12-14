# WP-07 architecture review (01a8ef6, c53ddc6) vs plan decisions 4 and 5

Verdict: sound. needsYou.ts is the single owner, no CRITICAL or HIGH. 0 CRITICAL, 0 HIGH, 3 MEDIUM, 3 LOW.

Checked OK
- needsYou.ts imports NEEDS_YOU from api.ts and does not redeclare it. The only declarations are api.ts:747-751.
- No leftover `BLOCKING.includes(...).length` counters. Badge (alerts.ts), Sidebar via App `waiting`, trayModel, trayPanel, StatusBar and the Inbox pill all go through needsYou/needing.
- alerts.ts:81 keeps BLOCKING for the pop-up, with the comment decision 5 asks for.
- vocab.ts keeps BLOCKING only for `clearable` (not counting), with a comment saying so.
- No import cycle: needsYou -> api, i18n, vocab; vocab -> api.
- StatusBar takes `inbox` as an optional prop defaulting to `[]`, so old callers still work. It does not import InboxView. The InboxView/StatusBar link is only the shared module.

[MEDIUM] app/src/needsYou.ts:15
Problem: `waitingTasks` is exported, and plan decision 5 says StatusBar uses it, but no production code calls it. StatusBar.tsx:37-41 still counts `wait` in its own loop, so the "tasks that wait" rule has two owners (dead export plus inline loop).
Fix: have StatusBar take `counts.wait` from `waitingTasks(tasks)`, or delete the export until WP-08 (board "N esperan") uses it.

[MEDIUM] app/src/trayModel.ts:~14 (the `TrayState` doc comment), and the trayModel/trayPanel behaviour
Problem: tray state "attention" and the "Por resolver" section now come from NEEDS_YOU, not BLOCKING. The comment "something blocks an agent" is now false. The menu bar icon turns to attention for non-blocking kinds (branch, handoff, suggest-review). This follows decision 5, but it is a behaviour change nobody has flagged. Also, `blocking` is still the local variable name in both files.
Fix: update the comment, rename the local to `pending`/`needed`, and add a line in docs/decisions.md or docs/status.md.

[MEDIUM] app/src/components/InboxView.tsx:183, Expired() (~line 330), remaining()
Problem: the expiry predicate `expires_at && Date.parse(expires_at) <= now` now exists in needing() and again in Expired(). Expired() and `remaining()` read Date.now() themselves, so the pill count and the "Caducados" list can disagree around the boundary. `needsYou(items)` is also called twice in one expression.
Fix: export `isExpired(item, now)` from needsYou.ts and use it in all three places. Compute `const pending = needsYou(items)` once.

[LOW] app/src/components/GlobalNotices.tsx:67
Problem: a third phrasing of the same unit remains ("{n} tarea te espera / tareas te esperan"), next to itemsUnit/tasksUnit. This is the "duplicated unit labels" risk. The toast counts tasks, so it is semantically close to tasksUnit but worded differently.
Fix: either use tasksUnit there or note in needsYou.ts that the toast is deliberately separate.

[LOW] app/src/needsYou.ts:17-18 and app/src/i18n/en/InboxView.ts:24-27
Problem: the strings for the shared units live in the InboxView i18n file, but five modules use them. The i18n catalogue is organised per component, so a future edit to InboxView.ts could silently drop a key that StatusBar and the tray use.
Fix: move the four keys to an i18n/en/needsYou.ts and register it, matching the per-module convention.

[LOW] app/src/vocab.ts:39 and app/src/api.ts:749
Problem: `clearable = !BLOCKING`, but counting uses NEEDS_YOU. Kinds like failed, branch and handoff are counted as needing you yet are clearable by "Limpiar avisos", and they get the new ✕. This is probably intended (the pill drops when you dismiss), but the two lists now have different jobs and only the vocab.ts comment tells you so.
Fix: add one line to the NEEDS_YOU doc comment in api.ts: "counted, but only BLOCKING is protected from clear".
