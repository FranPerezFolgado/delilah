# P6 UI verification, preview slot 4 (UI 1504 / API 7504), 1024x768 pane
Setup: registered fixtures/signal; tasks VER-1, VER-2 driven by events (start, workspace-ready, phase-reached), no workspace, no real agent. Project workflow set to phased via PUT settings (needed for autopilot).

1 PASS (partial): row 1 = key, one-line truncated title, status, Claude, Phase, Autopilot chip, ⋯; row 2 = tab strip + "+ Session". Window resize not checked (pane fixed).
2 PARTIAL: "Phase · 1/5" popover opens with Specify/Plan/Implement/Review/Done. Ended-session tab / read-only / "Reabrir fase": NOT CHECKED (needs real sessions).
3 NOT CHECKED: Chat|Terminal|Dividir needs two sessions; no agent.
4 NOT CHECKED this run (Office opened in P5 report; menu item present: "Task office"); no Office tab in the row: PASS.
5 PASS: after enabling phased workflow, chip "Autopilot · 1/4" shown; popover has "Pause autopilot" and explanatory text; click -> toast "Autopilot paused: you decide the next step", chip disappears. Without phased workflow, ⋯ > Autopilot gives 409 (backend) and no visible error feedback seen in UI (LOW).
6 NOT CHECKED: Files tab/badges and Preview tab need a real workspace.
7 PASS (partial): ⋯ > Mark as done -> status Done, toast "marked as done" with Undo; Undo with no workspace -> toast "Could not undo: the workspace is gone." (graceful). "Reopen in Implement/Review" buttons shown; click gives 409 "no workspace any more" and no visible toast/feedback (LOW; fake workspace). The body "Mark as done" button shows no Undo toast (LOW/INFO, only the ⋯ path was seen with Undo).
8 NOT CHECKED: needs an agent question.
Console: only stale ERR_CONNECTION_REFUSED from earlier loads, plus the expected 409s above.
No HIGH/CRITICAL issues. UI labels are English (quickstart says Spanish strings).
