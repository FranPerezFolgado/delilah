# Data Model: Rebump tokens and vocabulary (019)

## ThemeSetting
- Values: `"auto"` (default) | `"light"` | `"dark"`.
- Stored: daemon preference key `theme` (JSON string) and `localStorage["delilah.theme"]` mirror.
- Validation: `parseTheme(x)` returns `"auto"` for anything not one of the three values.
- Effect: `auto` removes `data-theme` from `<html>`; the others set it.

## Glossary entry
`{ concept, es, en }`, realised as the Spanish literal key plus its `EN[...]` pair in `app/src/i18n/en/*.ts`. Entries: merge ("Fusionar"/"Merge"), current folder ("En mi carpeta"/"In my folder"), isolated copy ("Copia aislada"/"Isolated copy").

## Breakpoint
`{ name, value, kind }` exported from `app/src/useWidth.ts`: `RAIL_BELOW 1300` and `OVERLAYS_BELOW 1200` (window, `max-width: value-1`), `FILTERS_COLLAPSE_BELOW 1024` (window), `COMPACT_MAIN 960` (main area content width, inclusive).
