# Implementation Plan: Rebump tokens and vocabulary (Spec 0)

**Branch**: `019-rebump-tokens-vocabulary` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

## Summary

Four front-end-only changes, no daemon code: (1) corrected colour tokens plus a new `--ctl` token, guarded by `tokens.test.ts`; (2) a theme selector (Auto/Light/Dark) stored as the daemon preference `theme`, applied through `data-theme` on `<html>`, honoured by `styles.css` and by `theme.ts` so editor and terminal follow live; (3) a three-entry glossary applied to every UI string, with English pairs; (4) the responsive thresholds gathered in `useWidth.ts` and documented. Layout, Office art and daemon API are untouched (FR-012, FR-013).

## Technical Context

**Language/Version**: TypeScript 5 + React (Vite) in `app/`; CSS custom properties. No Rust change.
**Primary Dependencies**: existing only (xterm, CodeMirror, vitest, Playwright for screenshots).
**Storage**: existing daemon preference store (`api.preference` / `api.setPreference`, key `theme`); a `localStorage` mirror (key `delilah.theme`) read synchronously at start-up to avoid a flash. No migration.
**Testing**: `cd app && npx tsc --noEmit && npx vitest related --run <files>`; everything with `npx vitest run`; screenshots with `app/e2e/screens.spec.ts` (`DELILAH_SCREENS`).
**Target Platform**: Tauri desktop (macOS) and the web UI in the browser preview.
**Project Type**: desktop app with web UI.
**Performance Goals**: theme change applies in one frame (set attribute, re-read variables); under SC-003's 1 s.
**Constraints**: no raw colours outside token blocks (`styles.test.ts`); i18n coverage test fails on missing or orphan English keys; the release CSP blocks inline scripts, so no inline `<head>` script.
**Scale/Scope**: ~12 files edited, ~6 guard/test files extended.

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template, so there are no project gates. Project rules from `CLAUDE.md` applied instead: contracts `api.rs` ↔ `api.ts` untouched; no version bump; docs updated (`status.md`, `usage.md`, `architecture.md`, `decisions.md`); try changes in `scripts/preview.sh`, never the installed daemon. Re-checked after design: no violation.

## Design decisions (resolves the open items of checklists/a11y-i18n.md)

### D1 · Colour tokens (CHK001–010)
Surfaces a control sits on: `--bg`, `--side`, `--panel`, `--card`, `--dialog` (`--sel`/`--hov` are state backgrounds, excluded; stated in the guard). Non-text target 3:1 (WCAG 1.4.11) for `--ctl` and for `--wait`/`--neutral` used as marks; text target 4.5:1 for every text pair already in `PAIRS`. Focus ring (`--focus`) keeps its existing value and is added as a 3:1 mark pair. Disabled controls are exempt (WCAG), as is `--bd` (decorative separators).

Values (computed with the guard's own formula):

| Token | Dark | Light | Result |
|---|---|---|---|
| `--ctl` (new) | `#767981` | `#80838a` | dark ≥3.15 on all five surfaces; light ≥3.30 (worst: `--side`) |
| `--tx3` | `#979aa1` (unchanged, ≥4.87) | `#666970` | light 4.77 on `--side`, 5.08 on `--bg`; `KNOWN_LOW` deleted |
| `--wait` (mark) | `#e8b45c` (unchanged, 8.51 on `--bg`) | `#a8701a` | light ≥3.65 on bg/side/panel; `--wait-tx`/`--wait-bg` keep text pairs |
| `--neutral` (mark) | `#8d8f96` (4.98, unchanged) | `#80838a` | light ≥3.3 on all five surfaces |
| key hint in `.btn-p` | `--primary-tx` | `--primary-tx` | 11.49 / 14.92 on `--primary` |

`--wait-on` on the new light `--wait` must stay ≥4.5:1 (`PAIRS` already has it); if `#2a1a05` on `#a8701a` is short, `--wait-on` becomes `#ffffff` in the light block only. The implementer settles this against the guard and records the final value; the guard, not these hex codes, is the contract (spec assumption).
Where `--ctl` replaces `--bd2` (controls that carry meaning by their border): `.btn` (styles.css:66), `.input` (:94), select/textarea, `.choice` (NewTaskDialog.css:26), `.ac-opt`/`.ac-reply` (AskCard.css), `.board-chip`, `.jv-chip`, `.sp-chip`, `.sp-box` checkbox, the Segmented control and the new switch track. `.btn-ghost` is unchanged (borderless). Kept on `--bd2` on purpose (containers, dividers, decorative): cards/panels (`.ac-chat`, `.pc`, `.firstrun`), `.tag`, `.kbd`, Markdown tables/quotes, scrollbar, `.conv-user`, avatar placeholder. A test in `styles.test.ts` lists these intentional `--bd2` selectors and fails on any other control selector using `--bd2` for `border`. `.kbd` keeps `--bd2` outside primary buttons (decorative chip, text already ≥4.5:1). `.btn-p .kbd { color: var(--primary-tx); border-color: currentColor; }`. Status not conveyed by colour alone is spec J, not here.

### D2 · Theme override (CHK011–018)
- Setting type `ThemeSetting = "auto" | "light" | "dark"`; `parseTheme(x)` returns `auto` for anything else (corrupt/unknown value).
- CSS: dark remains default `:root`; light block becomes `@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) {…} }` plus an identical `:root[data-theme="light"] {…}`. Forced dark on a light OS needs no extra block. `color-scheme` stays inside each block. A test asserts the two light blocks are identical so they cannot drift (and `tokens.test.ts` parses both).
- `theme.ts`: `getTheme()`, `setTheme(setting)` (sets or removes `data-theme` on `<html>`, writes the `localStorage` mirror in try/catch, notifies subscribers); `isDark()` = attribute if present else `matchMedia`; `onSchemeChange(cb)` keeps its `(dark: boolean) => void` signature and its unsubscribe return, and listens to `matchMedia` changes (ignored while an override is set), to `setTheme` and to the `storage` event on the mirror key. `setTheme` sets the attribute BEFORE notifying, because `TerminalPane.tsx:66` ignores the argument and re-reads CSS variables; a unit test pins this order. `codemirror.ts:56` and `TerminalPane.tsx` then need no edit beyond tests. `parseTheme` follows the `LangSetting`/`parseSetting` style; Settings props are `theme`/`onTheme`, symmetric with `language`/`onLanguage`.
- No flash: `main.tsx` calls `applyStoredTheme()` (sync `localStorage` read) before `createRoot`; the daemon preference is then loaded in `App.tsx` next to the language effect (pattern at `App.tsx:167-178`) and reconciles the mirror. Guarantee, stated precisely: no flash when the mirror exists; on first launch or after app data is cleared (empty mirror) the system scheme shows until the preference loads, then switches once (the spec edge case).
- Settings → General: a `Segmented mode="radio"` labelled "Tema" under "Idioma", options "Automático" / "Claro" / "Oscuro", help text. Keyboard and screen-reader behaviour come from `Segmented` (radio group, arrow keys; already tested), which satisfies CHK011.
- Menu bar popover: `main.tsx` mounts `TrayWindow` for `#tray` in a separate webview/document where `App` is not mounted, so it applies the mirror in the same `applyStoredTheme()` call (runs for every window) and follows later changes through the `storage` event listener in `theme.ts`. A task verifies the Tauri webviews share an origin; if they do not, the popover gets the theme from a Tauri event instead (decided at implementation, recorded in decisions).
- Out of scope, stated: already-rendered terminal scrollback keeps its colours (xterm re-themes the palette only), forced-colors/high-contrast mode.

### D3 · Glossary (CHK019–027)
| Concept | Spanish | English | Replaces |
|---|---|---|---|
| merge action | "Fusionar" | "Merge" | "Hacer merge", "Mergear" and variants in `PrView.tsx` (≈325, 526, 538–540) |
| work in the user's folder | "En mi carpeta" | "In my folder" | "Tu checkout", "En tu checkout · por defecto" (`ProjectSettings.tsx`, `ProjectsView.tsx`, `NewTaskDialog.tsx`, `BacklogTaskView.tsx`) |
| work in an isolated worktree | "Copia aislada" | "Isolated copy" | "Aislado (worktree)", "Iniciar en un worktree" |

Sentence case, no article; the "anyway" variant keeps its current wording with only the verb replaced ("Fusionar igualmente" / "Merge anyway"). Discovery rule for completeness: `grep -rniE "checkout|worktree|merge|fusion" app/src --include=*.tsx --include=*.ts` minus code identifiers, plus `app/e2e/` and `docs/usage.md`; every hit is either reworded or listed as intentional; the same rule runs as an automated test (old strings absent from `app/src` UI literals, `i18n/en/*.ts` values and `docs/usage.md`) to satisfy SC-004 (code/CLI/docs "worktree" stays). Error text from the daemon that reaches the UI is not rewritten. Keys are the Spanish literals, so each changed string needs a matching `i18n/en/*.ts` edit; theme labels and help text get English pairs too. English is longer for "Isolated copy"; the option rows already wrap, verified in the screenshots.

### D4 · Breakpoints (CHK028–031)
Single source: `app/src/useWidth.ts` already holds `RAIL_BELOW=1300`, `OVERLAYS_BELOW=1200`, `COMPACT_MAIN=960`; move `FILTERS_COLLAPSE_BELOW=1024` there (keeping the existing named exports so importers do not break; `JiraView` reuses the `query()` helper instead of building its own `matchMedia` string) and export all four from one `BREAKPOINTS` object with a doc comment per entry. Semantics are fixed and documented: "below N" means `max-width: N-1px`, so 1299 is rail, 1300 is not. `COMPACT_MAIN` is the main area's content width (inclusive, `<=`), not the window. CSS has no width queries and none are added; later specs add entries to this file and to the table in `docs/architecture.md` (UI section), which the existing breakpoint test also reads.

### D5 · Screenshots and docs (CHK032–035)
Before images: `docs/redesign/despues/Ajustes-*`, `NuevaTarea-*`, `Tarea-pr-*`, `ProyectoVista-*`. Result images: Playwright `DELILAH_SCREENS` run of the same screens in light and dark, plus the theme control, saved next to the "before" with the `-019` suffix; differences outside colours and the changed labels are noted. SC-005's "pixel-identical" is measured on the Office and layout regions only (control borders legitimately change). Docs: `docs/usage.md` (theme, labels), `docs/architecture.md` (tokens, `data-theme`, breakpoint table), `docs/decisions.md` (new decision: theme override via `data-theme` + localStorage mirror; `--ctl`), `docs/status.md`.

## Project Structure

### Documentation (this feature)
```text
specs/019-rebump-tokens-vocabulary/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/theme-preference.md
├── checklists/{requirements.md, a11y-i18n.md}
└── tasks.md   # next phase
```

### Source Code (touched)
```text
app/src/styles.css            # tokens, --ctl, data-theme blocks, .btn-p .kbd, controls use --ctl
app/src/theme.ts              # override + subscribers + parseTheme + stored mirror
app/src/main.tsx              # applyStoredTheme() before render
app/src/App.tsx               # load/save preference "theme"
app/src/components/SettingsView.tsx   # "Tema" segmented control
app/src/components/{PrView,ProjectSettings,ProjectsView,NewTaskDialog,BacklogTaskView}.tsx  # glossary
app/src/components/JiraView.tsx, app/src/useWidth.ts  # breakpoints in one place
app/src/i18n/en/*.ts          # English pairs
app/src/{tokens,styles,theme}.test.ts, i18n tests, SettingsView/PrView/Project* tests
docs/{usage,architecture,decisions,status}.md
```

**Structure Decision**: all work stays in `app/`; the three themes of work touch disjoint files except `styles.css`/tests, so phases are: tokens → theme override → vocabulary → breakpoints+docs. Vocabulary and breakpoints are independent of the other two and could run in parallel packages; tokens and theme override both edit `styles.css` and run in sequence.

## Risks

- Duplicated light block can drift → identity test (D2).
- `localStorage` mirror and daemon preference can disagree (other device/state) → daemon wins after load; only first paint uses the mirror.
- Changing Spanish i18n keys breaks tests that assert old text → update those tests in the same package; coverage test is the safety net.
- `--wait-on` pair on the darker amber (D1) → checked by the guard before commit.
- `LIGHT_RE` in `tokens.test.ts:11` only matches `@media … { :root {…} }`; the new selectors break it → `tokens.test.ts` and `styles.test.ts` are rewritten to parse both light blocks, plus the identity test (hard requirement, first task of the tokens phase).
- Tray popover is a separate document → covered by the `storage` listener (D2).

## Complexity Tracking

None: no new dependency, module or contract.
