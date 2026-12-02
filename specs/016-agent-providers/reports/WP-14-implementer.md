## WP-14 — done
Tasks:    T047 ✓, T048 ✓, T049 ✓, T050 ✓
Files:
- app/src/api.ts — AgentStatus/AgentsStatus, AntigravityPrefs + DEFAULT_ANTIGRAVITY_PREFS, api.getAgents(refresh), api.setTaskAgent(key, agent, model?), agent/agent_model on RunRequest, NewBacklogTask, BacklogChange
- app/src/components/NewTaskDialog.tsx — Agente select (disabled + reason for missing CLI / no opt-in), default-agent preselect, Antigravity free-text model vs Claude model select, agent/agent_model sent (agent omitted when untouched Claude)
- app/src/components/SettingsView.tsx — new "Agentes" section (default agent, CLI status re-probed on open with ?refresh=1, Antigravity opt-in off by default + warning, turn limit, model, effort)
- app/src/components/TaskHeader.tsx — agent badge (menu), "Cambiar a X…" with disabled reasons (working, ask waiting, handoff mid-stage, CLI missing, no opt-in), confirm then setTaskAgent; done tasks show plain badge
- app/src/components/SessionChain.tsx — agent name per session (.chain-agent)
- app/src/i18n/en/{NewTaskDialog,SettingsView,TaskHeader}.ts — EN strings (Spanish is the source key)
- tests: NewTaskDialog/SettingsView/TaskHeader/SessionChain .test.tsx (SettingsView api mock extended; section-count test now 8 sections)
Tests:    5 picker tests, 5 settings tests, 5 header tests, 1 chain test. `cd app && npx tsc --noEmit` clean; `npx vitest run` full: 115 files / 1388 tests pass.
Notes:
- "Background work running" refusal is not known client-side; the daemon's 409 busy surfaces through onError.
- No CSS for .th-agent/.chain-agent (CSS files not in scope); they reuse badge/muted classes.
- TaskHeader fetches getAgents + antigravity pref once on mount (not done tasks).
