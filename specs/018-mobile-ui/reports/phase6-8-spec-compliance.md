## Spec compliance — phases 6-8 (US2 WP-11, US3 WP-12, US4 WP-13), f6c23ef..ec38ec6

Covered: T046-T065 are all implemented with tests. US2 scenarios 1-3 (lands on Conversación; Terminal only for a live PTY session, no input, no resize; "Mensaje enviado a Delilah" toast; confirm sheet before "Parar el agente"), US3 scenario 1 (Revisar sheet lists project, agent, base branch and what runs; nothing starts before confirm), US4 scenarios 1-3 (stale mode in Shell.test.tsx, one usage bar per agent with the 80 % mark and "sin datos de uso", Parar todos with count). FR-011, FR-013 (except as noted), FR-014 (except Avisos/Face ID targets, which belong to phase 9), FR-020, FR-052. Classes: history Read, mac Read, keep-awake Answer, branches Read, attachments Launch; stop, stop-all, done, reopen, autopilot and saving-mode Answer; phase Launch.

Missing:
- HIGH FR-021 / T055: a device launch is not logged with the device name where New launches. The log line sits in `create_task` (crates/delilah-daemon/src/api.rs, around line 655, the backlog route `POST /tasks`). New.tsx:100 launches through `api.run` -> `POST /api/v1/runs` -> `run::start_run_with`, and run.rs has no Caller or device logging. Only the backlog save is logged, and that starts nothing.
- MEDIUM FR-012: the Conversación composer has no "attach" (Conversation.tsx composer: textarea and send only). Attach exists only in New. Mic is FR-040, a later phase, so that part is fine. T049 does not list attach either, so this is a task-list gap as well.
- MEDIUM FR-013: the chosen agent is sent as `agent` in the `POST /runs` body, but `RunRequest` (run.rs ~line 190) has no `agent` field. The daemon ignores it silently. Harmless today because only Claude is offered (no /agents, accepted), but the Revisar sheet would claim an agent that does not run if /agents ever appears first.

Extra:
- `New` also reply-sends the attachment paths to the Claude session after launch (New.tsx ~115-120). This is a sensible way to hand the images over, but no task or requirement asks for it.

Deviates:
- LOW US2 / FR-011: "Cambiar fase" is offered only for non-queued, non-done tasks, and `PHASES` omits the final column. This is a reasonable restriction, but the spec does not state it.
- Backlog does not persist base_branch, no /agents endpoint, raw-body attachments: accepted, not reported.

Untested:
- The server-side device-name log (FR-021) has no test. The mobile Terminal "no resize" rule is tested client-side only; the server-side ignore is phase 1 scope.

VERDICT: ⚠️ GAPS (0 CRITICAL, 1 HIGH, 2 MEDIUM, 1 LOW)
