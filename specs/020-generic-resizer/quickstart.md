# Quickstart: verifying spec 020

1. `cd app && npx tsc --noEmit && npx vitest run` (all green; new tests listed in tasks.md).
2. `scripts/preview.sh` (background; never the installed daemon on 7420). Open the UI URL it prints.
3. Resizer: open a task, drag the tree edge, Tab to it and use ←/→/Shift/Home/End, double-click, reload (width kept). Hide the tree with it focused: focus lands on the tree toggle.
4. Dialogs: open «Nueva tarea», press Tab 15 times (stays inside), Esc (focus returns). Open the update chip (Escape closes, focus returns).
5. ⌘K: from the inbox type a task title, ↓, Enter (task opens); «ajustes»/«bandeja» run their commands; Esc closes; ⌘P still opens the file finder.
6. Screens: `DELILAH_SCREENS` Playwright captures; compare with `docs/redesign/despues/` (before) and `docs/redesign/objetivo/C-*.png` (target).
7. Native-only pieces (macOS menu, Dock) are not touched by this spec.
