## Spec compliance — Phase 5 (US1 Bandeja, WP-10, T039-T045)
Range 3794928..6910bcc. mobile.css styling excluded per brief.

Covered: T039-T045 all implemented with tests.
- T039 stop-all: actions.rs stop_all (Claude + Working only, through conversation::stop), route api.rs, class Answer (class.rs), test stop_all_stops_only_the_working_claude_sessions, api.stopAll + api.test.ts.
- T040-T043 cards: PermissionCard (Approve/Deny via permissions route), QuestionCard, PlanCard (handoff confirm/decline), DoneCard; useAnswer gives pending/done/error with reason, nothing marked answered until the daemon confirms (US1.2, US1.3). cards.test.tsx.
- T044 Inbox.tsx: Esperan/Todo filter, live reload on inbox/sessions/resync (answered-elsewhere ask disappears), dismiss, "+ Idea" (POST /tasks free:true = backlog, no agent), "Parar todo" row with count and ConfirmSheet. Inbox.test.tsx.
- T045 strings in i18n/en/mobile.ts.
- US1 scenarios 1-3, FR-010 (filter, 4 card kinds, + Idea, Parar todo), FR-020 (stop-all classified Answer; "+ Idea" uses existing Launch-class POST /tasks), FR-022 (no new write capability beyond one answer-level endpoint) covered.

Missing: none in scope. FR-010 "Mientras no estabas" digest is not in this phase (T069/T071, phase US5), so not a gap here.

Extra: none significant. Stopped-count notice and "settled" result lines in Todo are small UI additions consistent with US1.2.

Deviates: none.

Untested / notes (LOW):
- Route /sessions/stop-all next to /sessions/{id}/... : axum prioritises static segments, no collision seen; no router-level test hitting the route or the device-token class beyond the CLASSES table entry.
- Inbox "working" count uses api.sessions() (live && claude && working) while the server counts LiveState::Working; counts could differ briefly (the confirm sheet may name a slightly stale count). LOW.
- PermissionCard disables buttons if item.session or item.permission is missing, with no explanatory text. LOW.

VERDICT: ✅ COMPLIANT
