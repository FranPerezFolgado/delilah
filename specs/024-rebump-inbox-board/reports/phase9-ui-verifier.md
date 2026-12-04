## UI verification, spec 024 phase 9 @ seeded preview slot 6 (seed-preview.sh --serve --slot 6 --fresh; stopped)
PASS bulk Deshacer after Limpiar avisos: toast "3 avisos quitados / Deshacer"; Avisos 3 -> 0, Deshacer restored all 3 (Avisos 3 again).
PASS Limpiar avisos leaves base-stale (LIBRE-12) and failed (LIBRE-5) items; count stayed 8.
PASS board at 860 px (iframe emulation, no resize tool): 5 columns + header edge control "2 columnas mas · 1 esperan", one banner, Logs and Ajustes visible in status bar.
PASS status badge in the card's bottom row (Backlog/Error/Trabajando/Te espera, etc.); PR chip row above.
PASS sidebar "Ver la tarea..." (singular when 1) opens the board (from Bandeja).
PASS board at 1280 (iframe scaled): 6 columns fit, no edge control.
PARTIAL hover full title: card button has title={task.title} (BoardView.tsx:219); native tooltip not capturable, not seen.
NOT CHECKED armed A/D, announcement, "Permitir siempre" rule/disabled: seed produces no permission inbox item (LIBRE-7 ends as a question "Listado hecho.").
NOT CHECKED empty state "Todo al dia": answering needs a live session; after done+archive via API the last question item (session stopped, "Reabrir y responder") remains.
NOT CHECKED sidebar plural "Ver las N tareas...": only 1 hidden task in seed.
Minor: Aviso rows render "caduca en 1 dhace 2 min" with no gap between expiry label and age.
T024 crops (docs/redesign/objetivo does not exist, so saved here, uncommitted): specs/024-rebump-inbox-board/reports/crops/024-inbox-1280.png (real viewport 1024 px, 800x600 capture, not 1280), 024-board-1280.png (1280 iframe at 0.625 scale), 024-board-860.png (860 iframe at 0.78 scale). Sidebar is auto-collapsed in the board crops.
Console/network: not exhaustively read.
VERDICT: PARTIAL
