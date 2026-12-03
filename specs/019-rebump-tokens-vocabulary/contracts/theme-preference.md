# Contract: theme preference

The daemon API does not change. The UI uses the existing preference endpoints (`api.preference("theme")`, `api.setPreference("theme", value)`) with one new key.

- Key: `theme`. Value: JSON string `"auto" | "light" | "dark"`. Absent = `auto`.
- Unknown values written by anything else are read as `auto`.
- DOM contract: `<html data-theme="light|dark">` forces a theme; no attribute = follow the system. `styles.css`, `theme.ts` (`isDark`, `onSchemeChange`) and the editor/terminal depend on it.
- Local mirror: `localStorage["delilah.theme"]`, same values; best-effort (reads and writes wrapped in try/catch).
