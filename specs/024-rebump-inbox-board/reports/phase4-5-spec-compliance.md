## Spec compliance — phases 4 (US3) and 5 (US4)

Covered: FR-011 (inbox.rs InboxItem.expires_at, api.ts; test expires_at_is_omitted_when_none...), FR-012 (collect_at sets it only for !needs_you kinds with life(); notices_expire_and_decisions_never_do), FR-013 daemon side (7-day window, include_expired; InboxView Expired section), FR-014 (Limpiar avisos in "Avisos" header, blocking untouched, Undo toast pre-existing), FR-016 (needsYou.ts used by pill, sidebar, badge alerts.ts, trayModel, trayPanel, StatusBar; "elementos por resolver"), FR-017 for the status bar (tasksUnit "tareas esperan"; board is a later phase).

Deviates (HIGH): US3 scenario 5 / FR-014 spirit — the new per-row ✕ (InboxView.tsx DismissX, ~l.288) calls dismissInbox and refreshes with no confirmation toast and no Deshacer; the spec requires Undo in the toast. The detail-pane dismiss (l.488) is the same. No test covers it.

Gaps (MEDIUM):
- SC-001 (100% of "Te espera"/"Error" tasks have an Inbox item, automated comparison over all blocking states): no such test found (needsYou.test.ts only counts tasks and items).
- US4 scenario 3 "zero is not shown": StatusBar hides the pending item count at 0, but the "wait/run/pause/err" zero case relies on pre-existing code; no new test asserts it for the new item pill.
- Scenario 3/FR-013 "hidden without user action": the UI filters by Date.now() only when the list is re-fetched or re-rendered (needing()); the InboxView list itself is not time-filtered client-side, so an open Inbox shows an expired notice until the next refresh (spec says "when the Inbox refreshes or is reopened", so acceptable).

Extra (LOW): alerts.ts keeps BLOCKING for pop-up (documented in comment, consistent with spec intent); tray section renamed "Por resolver".

Untested: "caduca en N" label (remaining()) and Expired history section have InboxView tests per the diff (72 lines added); DismissX Undo absent.

VERDICT: ⚠️ GAPS
