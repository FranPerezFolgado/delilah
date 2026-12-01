## WP-18 — done
Tasks:    T058 ✓
Files:    app/src/components/TaskHeader.tsx — exported PhaseAgentSelectors (3 selects: plan/implement/review, "Como la tarea" = unset); shown on saving-mode, non-done, non-parent tasks; change PATCHes the whole `phase_agents` set via api.updateTask
          app/src/components/NewTaskDialog.tsx — reuses PhaseAgentSelectors inside the saving-mode section (visible only when saving mode/autopilot is on); sends `phase_agents` in run and createTask only when saving mode is on and one was picked
          app/src/api.ts — added `phase_agents?: PhaseAgents` to BacklogChange, NewBacklogTask, RunRequest
          app/src/i18n/en/TaskHeader.ts — 4 new EN strings (NewTaskDialog.ts unchanged: dialog reuses the same keys)
          app/src/components/TaskHeader.test.tsx, NewTaskDialog.test.tsx — new tests
Tests:    TaskHeader "phase agents" (4: only saving-mode, none when done, PATCH full set / clear drops it, EN + Antigravity greyed w/o opt-in); NewTaskDialog "phase agents" (3: only with saving on + sent in run, not sent when none/saving off again, EN).
          cd app && npx tsc --noEmit && npx vitest related --run ... : pass (80 files, 1117 tests)
Notes:    - Tests were written with the implementation in one pass; I did not run a separate RED step.
          - Backend gap: PATCH phase_agents is backlog-only (store guard), so in TaskHeader the selectors on a started task will surface the daemon's error via onError. POST /tasks and /runs do not yet read `phase_agents` in NewTask (contract lists only agent/agent_model); WP-17/19 must accept it, otherwise the dialog's choice is silently ignored.
          - No CSS added for `.th-phase-agents` / `.th-phase-agent` (TaskHeader.css not in allowed files); selects use the global `input` class.
