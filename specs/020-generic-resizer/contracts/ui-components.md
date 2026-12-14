# UI contracts: spec 020

No HTTP or daemon contract changes (`api.rs` ↔ `api.ts` untouched).

## `Resizer` (`app/src/components/ui/Resizer.tsx`)
```ts
interface ResizerProps {
  width: number; min: number; max: number; defaultWidth: number;
  grows: "left" | "right";       // drag/arrow direction that widens the panel
  controls: string;              // id of the panel (aria-controls)
  label: string; title?: string; // Spanish strings, passed through t() by the caller
  className?: string;           // generic class `.resizer`; TreeResizer passes "tresize"
  fallbackFocus?: string;        // selector for focus if unmounted while focused (default "main")
  scope: string; cssVar: string; // live drag: scope.closest(selector).style.setProperty(cssVar, `${w}px`)
  room?: (scope: HTMLElement) => number | undefined; // largest width the screen allows
  onChange: (width: number) => void; // called once per commit; the caller persists (drag end, key, double-click)
}
```
Behaviour: `role="separator"`, `aria-orientation="vertical"`, `aria-valuemin/max/now`, `aria-controls`, `tabIndex=0`. Keys: grows-direction arrow ±16 (Shift ±48), opposite arrow the reverse, Home = min, End = max. Double-click = default. Commit clamps to `[min, min(max, room)]`; no commit if unchanged. On unmount while focused, focus moves to the `aria-controls` toggle, else `main`. The look is the current one (6 px strip, 2 px line shown on hover, focus-visible and while dragging).

## `Dialog` nesting
A nested dialog must render inside the outer dialog's React subtree (its DOM too): `Dialog` stops `Tab` from bubbling so the outer trap ignores the inner one's keys, which only works if the inner one is a descendant of the outer one.

## `TreeResizer` (adapter, unchanged public API)
`{ width, controls, onChange }` with: min 180, default 260, max 640, `grows: "left"`, `scope: ".tscreen"`, `cssVar: "--tree-w"`, `room: screen => screen.clientWidth − 320`, persists to `delilah.tree-width` in its `onChange` via `setTreeWidth`.

## Command registry (`app/src/commands.ts`)
`registerCommand(cmd: Command): () => void`; `useCommands(): Command[]`. Duplicate `id` replaces. The palette reads it; features register in `useEffect` and return the unregister function.

## `Palette` (`app/src/components/ui/Palette.tsx`)
`{ title; placeholder; entries: PaletteEntry[]; onQueryChange?; onRun(entry); onClose }`: combobox + listbox, ↑/↓ wrap, Home/End, Enter, Esc, live result count; built on `Dialog`.

## Shortcut
`ActionId` `"command-palette"`, `Mod+K`, group "General", label «Abrir la paleta de comandos».
