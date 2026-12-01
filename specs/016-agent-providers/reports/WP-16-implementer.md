## WP-16 — done
Tasks:    T055 ✓
Files:
- app/src/components/InboxView.tsx — failureText(): "waiting" items whose daemon text is the needs-login hint or "turn timed out" show a localized text (row and detail); other texts untouched.
- app/src/components/TaskHeader.tsx — status line "Antigravity agotó su cuota; se reanuda a las {time}" for antigravity tasks in paused-by-limit.
- app/src/i18n/en/InboxView.ts, app/src/i18n/en/TaskHeader.ts — EN entries (Spanish keys).
- app/src/components/InboxView.test.tsx, TaskHeader.test.tsx — new tests.
Tests: InboxView: needs-login EN/ES, timed-out EN/ES, other waiting text unchanged; TaskHeader: quota line EN/ES, none for Claude. `cd app && npx tsc --noEmit && npx vitest related --run ...` pass (1110 tests).
Notes: States have no own TaskStatus; needs-login and timed-out are waiting-for-user tasks with an inbox item, recognised by the daemon's English text (agent_events.rs LOGIN_HINT, "the turn timed out") — fragile if those strings change. TaskView.tsx's paused notice still says "Claude llegó al límite" (not in WP file list; out of scope).
