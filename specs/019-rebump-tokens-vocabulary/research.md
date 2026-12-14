# Research: Rebump tokens and vocabulary (019)

No NEEDS CLARIFICATION remained; these are the choices that had alternatives.

## R1 · Applying a forced theme
- **Decision**: `data-theme` attribute on `<html>`; dark stays the default `:root`, light is repeated under `:root[data-theme="light"]`.
- **Rationale**: works with the existing token blocks and `getComputedStyle` readers; no JS-injected colours.
- **Alternatives**: CSS `light-dark()` (needs every token rewritten, large diff); toggling a class (same as attribute, no benefit); injecting a `<style>` at runtime (harder to guard with `styles.test.ts`).

## R2 · No flash at start-up
- **Decision**: `localStorage` mirror read synchronously in `main.tsx` before render; daemon preference remains the source of truth.
- **Rationale**: the release CSP blocks inline `<head>` scripts; the preference arrives asynchronously from the daemon.
- **Alternatives**: wait for the preference before first render (visible delay, couples start-up to the daemon); accept the flash (violates US2 scenario 4).

## R3 · Contrast values
- **Decision**: values in plan D1, computed with the same luminance formula as `tokens.test.ts`; 3:1 for marks and control borders (WCAG 1.4.11), 4.5:1 for text.
- **Alternatives**: raising `--bd2` instead of a new token (would darken decorative borders and cards everywhere; rejected in spec FR-005).

## R4 · Breakpoint home
- **Decision**: keep `useWidth.ts`, move the Jira constant there, export one `BREAKPOINTS` object.
- **Alternatives**: new `breakpoints.ts` (extra module for four numbers); CSS custom properties (cannot be used in media queries).
