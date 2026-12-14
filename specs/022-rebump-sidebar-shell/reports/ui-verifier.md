# UI verification: sidebar shell (spec 022), preview slot 5 (http://localhost:1505), dark theme, viewport 1024x768
- US1 PASS: fold button at the same position (~22,50 in the 800px screenshot frame) in rail and wide; no fold row at the bottom (only Ajustes); Cmd+\ flips both ways; rail/wide choice survives reload.
- US2 PASS: drag follows the pointer; clamps at 380 (drag past it) and 180 (drag far left); double click on the edge resets to 248; 180 survives reload; rail has no separator (not in the a11y tree). Keyboard on the separator (reached by Tab after Ajustes): Home -> 180, End -> 380, ArrowLeft x3 shrinks by steps (~16 px each). role=separator, name "Cambiar el ancho de la barra lateral" confirmed; aria-valuemin/max/now set in Resizer.tsx:119-121 and unit-tested but the browser tool does not expose them, so values were inferred from edge pixel positions, not read.
- US3 PASS: at 180 a long task title (LIBRE-13) is one line with ellipsis; Sidebar.tsx:188 has title tooltip (tooltip hover not exercised, DOM has the full text); trailing "LIBRE-7" key and status icons visible; no horizontal scrollbar.
  Note: the selected row at 180 shows only "C..." of the title because the trailing key + icons take the space.
- US4 PASS: rail Inbox badge "6" (amber), Tareas "13" (neutral); signal avatar has waiting mark top-right; aria-labels "Bandeja, 6 pendientes", "Tareas, 13 pendientes", "signal, 7 tareas, espera respuesta".
- Avatar project count (bottom-right): the "7" touches/overlaps the lower-right of the "S" glyph slightly; legible but cramped. Minor.
- Light theme: not checked (no theme switch found).
- Console: no errors. Network: no 4xx/5xx; but GET /api/v1/prs and /tasks/LIBRE-7/prs are polled very frequently (~750 requests in a few minutes of use); likely pre-existing and unrelated to the sidebar, worth a look.
- Data added: task LIBRE-13 (long title) in the preview state only.
