# Quickstart: trying spec 023

```bash
scripts/preview.sh --fresh     # prints the UI (http://localhost:150N) and API (127.0.0.1:750N)
cd app && npx tsc --noEmit && npx vitest run
```

Never use port 7420 or `scripts/dev-daemon.sh`. Walk through (register a fixture repo as a project, create a task):

1. Header has two rows; resize the window: title stays one line, right group stays put.
2. "Fase · n/5" opens the phase popover; an ended session leaves the tab strip and opens read-only with "Reabrir fase".
3. Chat | Terminal | Dividir: needs two sessions; drag the divider; below 900 px Dividir is hidden.
4. ⋯ → Oficina de la tarea opens the Office (look unchanged); no Oficina tab in the row.
5. Autopilot on → chip "Autopiloto · n/4" with Pausar.
6. Files tab shows extension badges; Vista previa tab appears only while running (start it from the panel or ⌘K).
7. ⋯ → Marcar como hecha → Undo toast; Reabrir tarea en Implementar/Revisión.
8. An agent question shows option buttons in the chat.

Screens: `DELILAH_SCREENS=… npx playwright test e2e/screens.spec.ts`; compare with `docs/redesign/objetivo/B-*.png`.
