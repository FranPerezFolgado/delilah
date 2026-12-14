## UI verification, spec 024 @ seeded preview slot 6 (scripts/seed-preview.sh --serve --slot 6 --fresh; stopped)
Note: preview.sh runs the real Claude, so seed-preview.sh (fake claude/gh) was used. Slot 5 was taken by another worktree. Browser viewport 1024x768; no resize tool, so 860 px not reproducible.
- US1/US3 notice expiry label: PASS ("caduca en 1 d", "caduca en 23 h" on notices; blocking items have none). Expired history ("Caducados") present, empty (nothing expired yet).
- US3.5 dismiss with X + Deshacer: PASS (notice removed, toast Deshacer restored it).
- US3.4 Limpiar avisos: PARTIAL. Removed notices (+ base-stale, setup-error ones, which are needs-you but not BLOCKING), kept questions and CI failure; count 8 -> 6. Toast Deshacer appeared but my click used a stale ref and the toast was gone afterwards, so undo of the bulk clear was NOT verified.
- US2 keyboard J: PASS (selection moves through rows). Question: key 1 + cmd+Enter shows "Enviando en 5 s / Cancelar envio"; Cancel stops it, nothing sent; second send completed after 5 s, row collapsed to "Resuelto", selection moved to next item, no Undo offered.
- US2 armed permission (A/D, rule preview, disabled "Permitir siempre"): NOT CHECKED, seed has no pending permission item.
- US2.6 empty state "Todo al dia": NOT CHECKED (fake agent re-asks, cannot empty queue).
- US4 one count: PASS. Inbox head, sidebar badge and status bar all showed 8, then 6 after clearing; board says "4 tareas esperan" / "4 esperan" (tasks), status bar "1 trabajando"; zero counters absent.
- US5 board: PASS. Columns ~164 px (128 in 800 scaled shot), 2-line titles with status bottom row, header edge control "2 columnas mas · 1 esperan >", chip "4 esperan", ONE banner "4 tareas esperan / Ir a la Bandeja"; a11y tree shows card and "Responder" as sibling buttons (no nesting). Hover full-title not checked.
- US6.1 sidebar: PASS order waiting, running, paused then "Mostrar 1 mas" and "Ver las 1 tareas..." (minor: plural grammar when N=1). Not verified that it opens the board.
- US6.2 status bar 860 px: PARTIAL. Logs and Ajustes visible at 1024 and in an ~800 px frame; exact 860 not forced.
- Native (notifications, Dock/tray badge): NOT CHECKED.
Console/network errors: none observed in the checks made (not exhaustively read).
VERDICT: PARTIAL
