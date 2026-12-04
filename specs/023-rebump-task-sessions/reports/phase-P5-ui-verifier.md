# P5 UI verification (preview slot 4, 1024x768 pane)
PARTIAL. Task LIBRE-1 driven by hand via POST /events (start, workspace-ready, phase-reached specify): no workspace and no real agent, so no sessions could be created.
1 PASS (header rows, Task tab only, no Office tab, phase list opens with 5 phases). Note: label reads "Phase · –/5" while Specify is in progress (project workflow, hand-driven event).
2 PASS: menu has Mark as done / Task office / Copy branch name / Autopilot / Saving / Archive / Delete; Office opens with Office|Flow. Reopen not checked (task not done). UI labels are English.
3 NOT CHECKED: Terminal session gave "LIBRE-1 has no workspace (archived?)"; Claude session needs a real agent.
4 NOT CHECKED: no context panel visible without a session/workspace.
5 NOT CHECKED: could not resize the pane to 800 px.
