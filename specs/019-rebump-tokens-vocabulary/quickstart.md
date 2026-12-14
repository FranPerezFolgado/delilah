# Quickstart: trying spec 019

Never use the installed daemon (port 7420). From the worktree:

```bash
scripts/preview.sh --fresh
```

Open the printed UI URL, then:

1. Settings → General → "Tema": pick Claro / Oscuro / Automático; the UI, an open file and a terminal tab change with no reload; reload the page and the choice persists without a flash.
2. In light and dark, check switch, field and select borders in Settings and the new-task dialog; check a primary button with a key hint.
3. New task dialog, project settings and PR tab: "En mi carpeta", "Copia aislada", "Fusionar" (and English after switching Idioma).
4. Resize across 1300, 1200 and 1024 px: layout changes as before.

Checks:

```bash
cd app && npx tsc --noEmit && npx vitest run
```
