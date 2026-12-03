# Data model: Task screen (spec 023)

No daemon or database changes. UI-only state:

- **TabModel** (`editor/session.ts`): `OVERVIEW`, `CHANGES`, `PRS`, session tabs, file tabs. Removed: `OFFICE` (persisted `office` → falls back to `OVERVIEW`). Added: `readOnly?: boolean` on a session tab (finished session opened from the phase popover); `preview` tab present only while the preview runs.
- **SessionView** = `"chat" | "terminal" | "split"` per session (stored where `viewOf` stores it today); `splitWith?: sessionId` per task (must be a different, existing session; cleared if that session disappears).
- **Preferences** (localStorage): `delilah.split-ratio` (0.25–0.75, default 0.5), `delilah.chat-detail` (`"summary" | "full"`, default summary).
- **UndoDone** (component state): `{ previousPhase, previousStatus, mergedByDone }` kept for the toast window.
- **AutopilotTrail** (derived, not stored): `[{ label, state: done|current|pending, at?: ISO time }]`, `n/4`.
- **Phase popover rows** (derived): per phase `{ phase, state, sessionId?, live }` from `headerPhaseOf`/`COLUMNS` and the task's sessions.
