## WP-09 — done
Tasks:    T040 ✓
Files:    app/src/chain.ts — agentName(); sessionName gives "<agent> principal" for agy primary
          app/src/components/ConversationView.tsx — waiting/stopped/needs-terminal strings use the session's agent for antigravity
          app/src/i18n/en/ConversationView.ts — EN entries for the new templated strings
          app/src/components/ConversationView.test.tsx, SessionChain.test.tsx — new tests
Tests:    agy strings (es+en), unknown agy tool generic card, sessionName per agent. tsc + vitest related (11 files, 209 tests): pass.
Notes:    Claude sessions keep the old literal keys (legacy.ts untouched, i18n orphan test stays green), so Claude text is identical; antigravity uses {agent} templates. ToolCard already falls back to the generic card (no change needed).
