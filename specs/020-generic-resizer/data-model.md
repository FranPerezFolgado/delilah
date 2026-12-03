# Data model: spec 020

No daemon data. Client-side shapes only.

- **ResizerConfig** (props of `Resizer`): `min`, `max`, `defaultWidth` (px, min ≤ default ≤ max), `grows` ("left"|"right"), `controls` (id of the panel), `label`, `title?`, `storageKey?`, `scope` (CSS selector, ancestor carrying the variable), `cssVar`, `room?(scopeEl)`.
- **StoredWidth**: one `localStorage` entry per `storageKey`, value = rounded integer px as a string; invalid or out of range = default; storage errors = in-memory only. Tree: `delilah.tree-width` (unchanged).
- **Command**: `{ id: string; label: string; hint?: string; run(): void; keywords?: string[] }`. Unique by `id`; lives while registered.
- **PaletteEntry**: `{ key; kind: "command" | "task"; label; hint?; run() }`; tasks are derived from the task list as `KEY · title`, never stored.
- **ActionId** gains `"command-palette"` (default `Mod+K`).
