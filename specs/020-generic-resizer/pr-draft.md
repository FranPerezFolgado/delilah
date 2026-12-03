feat: generic resizer, keyboard-safe dialogs and ⌘K palette

## What and why

Panels can now be resized the same way everywhere: drag the edge, nudge with ←/→ (Shift for larger steps), jump to the limits with Home/End, double-click to reset, and the width is remembered per panel. The file tree moves onto this shared component with no visible change. Dialogs keep the keyboard inside and return focus to their trigger, focus survives re-renders, and ⌘K opens a command palette (arrow keys, Enter, and tasks).

This is the foundation for specs A (sidebar) and B (chat/terminal split), which need the same resizer on other edges.

## Changes

- **Resizer (`ui/`)**: generic `Resizer` with configurable edge, limits, default and storage key; `storedWidth` helper; tree adapter keeps today's look and behaviour.
- **Dialogs**: focus trap and `aria-modal` on every dialog-like overlay; the update notice is no longer announced as a dialog and closes with Escape.
- **Focus**: kept across list refreshes and when a focused control disappears (falls back to the control that toggled it).
- **Palette (⌘K / Ctrl+K)**: command registry with label scoring; built-in commands include Ajustes and Logs; the chosen command runs after the palette closes.
- **Docs**: `docs/status.md`, `docs/usage.md`, `docs/decisions.md`, `docs/development.md`; spec and reports under `specs/020-generic-resizer/`.

## How to test

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run      # 127 files, 1527 tests
```

Manual, in a preview (`scripts/preview.sh`):

1. Open a task; drag the file tree edge, use ←/→/Shift/Home/End on it, double-click to reset, reload: width is kept.
2. Open each dialog, Tab repeatedly (focus stays inside), Escape (focus returns to the trigger).
3. Press ⌘K (Ctrl+K off macOS): type, move with arrows, Enter runs the command.

Preview walk: PASS.

## Notes

- **Frontend only.** No HTTP API, daemon, migration or stored-data change.
- **No version bump**; the release is decided separately.
- **Overlaps spec 019** (`019-rebump-tokens-vocabulary`, not merged): both branches add small amounts of code to `app/src/App.tsx`. Resolve the conflict when the second one merges.
- **Known gaps (not blocking):**
  - Not checked: `UpdateNotice` in the live walk, and native Tauri behaviour (menu, notifications).
  - E2E `screens` spec: the seed step fails on a fresh daemon at the inbox permission-card poll (`app/e2e/screens.spec.ts` ~326). This is pre-existing, so the full `screens` run is red and the new redesign screenshots are not generated yet.
- **Open review findings** (none CRITICAL/HIGH; full list in `specs/020-generic-resizer/progress.md`):
  - MEDIUM: `editor/session.ts` imports `components/ui/storedWidth` (layering inverted; move to a neutral location).
  - MEDIUM: resizer focus fallback to `aria-controls` target is baked in; document or make injectable.
  - MEDIUM: the dialog audit is a regex on `role="dialog"`, so role-less overlays (InboxView, JiraView, Menu) are not covered; scroll position across refresh is not asserted in jsdom.
  - MEDIUM: built-in palette commands register only while the palette is open; `App.tsx` modal guard reads `[aria-modal]` directly.
  - LOW (selection): missing `aria-controls` on some tree toggles, `useKeptFocus` duplicated, command ids not namespaced, Mod+K clashes silently with a user binding, undocumented `className` prop, brittle audit grep.
