# Plan: Spec H (028)

Front-end only. Contract: `Task.agent?` (optional, absent = Claude) in `app/src/api.ts`; `api.rs` untouched (the daemon will fill it when an adapter lands).

## Phases (one commit each, tests first)

1. **Identity**: `app/src/agents.ts` (`agentOf`, `taskAgent`), `components/ui/AgentMark.{tsx,css,test.tsx}`, `Task.agent?`, `api.usageByAgent()` (agents, else legacy report as Claude).
2. **Usage per agent**: `StatusBar` (`usage: AgentUsage[]`, segments, fold at > 2 with a popover), `App.tsx` state, `StatusBar.css`, tests.
3. **Where the agent shows**: `TaskHeader`, `InboxView` (row + detail head), `NewTaskDialog` (Agente line, `NewTask.agent`), `Sidebar` (glyph before the key); tests, `i18n/en`.
4. **Verify and docs**: preview with fake agents (ui-verifier: before/target/result), `docs/status.md`, `docs/usage.md`, `docs/decisions.md`, PR.

## Risks

- `StatusBar.test.tsx` and `App` tests use the old `usage` shape: update them in phase 2.
- Row width in the sidebar: the glyph is 14 px and drops first at the narrowest width (CSS only).
