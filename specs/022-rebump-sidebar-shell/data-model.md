# Data model

- **Sidebar mode**: `rail: boolean` (existing; `delilah:rail`, falls back to the window breakpoint).
- **Sidebar width**: integer px, 180..380, default per research R2; key `delilah.sidebar-width`; invalid or out-of-range → default.
- **Rail badge**: derived, not stored: Inbox = `waiting`, Tareas = `tasks.length`, avatar mark = project has a waiting task (`waitsIn(group)`).
