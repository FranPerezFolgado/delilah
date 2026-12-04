# Quickstart: verifying 024

```bash
cargo test -p delilah-daemon inbox
cd app && npx tsc --noEmit && npx vitest run
scripts/preview.sh --fresh      # prints UI http://localhost:150N and API http://127.0.0.1:750N
```

Walkthrough in the preview (never the installed daemon on 7420):
1. Seed a permission, a question, and a few notices (fixture repos). Inbox lists all; the pill, Sidebar badge and status bar show the same number with "por resolver".
2. Press `A` on a permission: it arms, nothing is sent. `⌘↵` starts a 5 s countdown; Cancel stops it; otherwise the answer is sent and focus lands on the next item.
3. A notice shows its remaining time; "Limpiar avisos" removes notices only; Deshacer restores them.
4. Board at 1280 and 860 px: edge indicators, waiting control, one banner, 2-line titles, tab order has no nested controls.
5. Sidebar: waiting first, "Ver las N tareas…"; status bar at 860 px still shows Logs and Settings.
