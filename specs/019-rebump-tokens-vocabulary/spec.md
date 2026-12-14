# Feature Specification: Rebump tokens and vocabulary (Spec 0)

**Feature Branch**: `019-rebump-tokens-vocabulary`
**Created**: 2026-12-03
**Status**: Draft
**Input**: Spec 0 of `docs/redesign/specs-plan.md` ("Tokens y vocabulario"). The mock `docs/redesign/rebump-2026-12.html` is a structure mock, not a pixel guide: where it differs from the current app on something this spec does not change, the current app wins.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Controls and hints are readable (Priority: P1)

A person using Delilah in either theme can see where a switch or a text field starts and ends, can read secondary text and the "waiting for you" amber, and can read keyboard hints inside primary buttons.

**Why this priority**: These are accessibility defects found in the audit (`docs/redesign/audit-findings.md`); every later spec builds on the corrected tokens.

**Independent Test**: Open Settings and the new-task dialog in light and dark; measure contrast of control borders, secondary text, amber and key hints against their background.

**Acceptance Scenarios**:
1. **Given** any theme, **When** a switch, a field or a select is shown on any surface, **Then** its border or track has at least 3:1 contrast against that surface.
2. **Given** the light theme, **When** secondary text (`--tx3`) is on the sidebar, panel or background, **Then** it has at least 4.5:1, and the known-low exception is gone.
3. **Given** a primary button with a key hint (for example "⌘↵"), **When** shown in either theme, **Then** the hint has at least 4.5:1 against the button.
4. **Given** the amber "waiting" colour and the neutral colour, **When** used as text or marks, **Then** they meet the ratios the token guard requires in both themes.

---

### User Story 2 - Choose the theme (Priority: P1)

A person can pick Auto, Light or Dark in Settings → General. Auto follows the system as today. The choice is remembered and applies live, including the code editor and the terminal.

**Why this priority**: Today the theme cannot be chosen; people on a dark system who want a light app (or the reverse) have no way.

**Independent Test**: Switch the setting with the app open and check the UI, an open file in the editor and a terminal tab all change without reload; restart and check it persists.

**Acceptance Scenarios**:
1. **Given** Auto and a dark system, **When** the system switches to light, **Then** the whole UI, editor and terminal switch (current behaviour kept).
2. **Given** Light chosen on a dark system, **When** the app loads, **Then** it is light everywhere and ignores later system changes.
3. **Given** the choice is changed, **When** the editor and terminal are open, **Then** they follow immediately.
4. **Given** the app restarts, **Then** the choice is still applied, with no flash of the other theme beyond the first paint.

---

### User Story 3 - One vocabulary (Priority: P2)

Every place that says merge, "your checkout" or "worktree" uses the same words in Spanish and English: "Fusionar" / "Merge", "En mi carpeta" / "In my folder", "Copia aislada" / "Isolated copy".

**Why this priority**: The audit found the same concept under several names; it is a wording-only change with no behaviour risk.

**Independent Test**: Search the UI strings for the old wordings; open the PR tab, project settings, projects list, new-task dialog and backlog task view in both languages.

**Acceptance Scenarios**:
1. **Given** any screen that offers the workspace mode, **When** shown in Spanish, **Then** the options read "En mi carpeta" and "Copia aislada"; in English "In my folder" and "Isolated copy".
2. **Given** the PR tab, **When** the merge action is shown, **Then** it reads "Fusionar" / "Merge" (with the PR number and the "anyway" variant unchanged in meaning).
3. **Given** the language is switched, **Then** no string falls back to Spanish and no English key is left unused (the coverage test passes).

---

### User Story 4 - Breakpoints in one place (Priority: P3)

Contributors find every responsive threshold (rail, overlays, filter collapse) named in one place, with the same behaviour as today.

**Why this priority**: Later specs (A, B, D) add layout rules; they need one documented set of widths.

**Independent Test**: Resize the window across each threshold; behaviour matches the current app.

**Acceptance Scenarios**:
1. **Given** widths 1299/1300, 1199/1200 and 1023/1024, **When** the window crosses them, **Then** the layout changes exactly as today.
2. **Given** the docs, **Then** `docs/architecture.md` (UI section) lists the named breakpoints and their meaning.

### Edge Cases

- A saved theme value that is unknown or corrupt: treated as Auto.
- The preference cannot be read yet at start-up: the system scheme is used until it loads.
- The system scheme changes while Light or Dark is forced: no change.
- Spanish strings that contain the old words inside longer sentences (for example the descriptions under the options) are reworded so no old name remains.
- Existing tasks or projects keep their stored workspace mode; only the labels change.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST offer Auto, Light and Dark in Settings → General, default Auto.
- **FR-002**: The chosen theme MUST be stored in the same preference store as the language and survive restarts.
- **FR-003**: Forcing a theme MUST override the system scheme for the UI, the editor and the terminal, and changing it MUST update all three live.
- **FR-004**: Under Auto the app MUST keep following the system scheme, live.
- **FR-005**: A new colour token for control borders (`--ctl`) MUST exist in both themes, with at least 3:1 contrast against every surface a control sits on; switches, text fields, selects and secondary buttons MUST use it.
- **FR-006**: Light `--tx3` MUST reach at least 4.5:1 on every surface the guard checks, and the `KNOWN_LOW` exception MUST be removed.
- **FR-007**: The "waiting" amber and the neutral colour MUST be adjusted so the guard's text and mark pairs pass in both themes, keeping the hue so "waiting for you" is still recognisable.
- **FR-008**: Key hints inside primary buttons MUST have at least 4.5:1 against the button in both themes.
- **FR-009**: The contrast guard MUST cover the new and changed pairs (`--ctl` on each surface, `--tx3` on the full surface list it applies to, `--wait` as a mark, key hints on primary).
- **FR-010**: The workspace-mode and merge labels MUST follow the glossary in all screens listed in the scenarios, in Spanish and English.
- **FR-011**: Responsive thresholds MUST be defined once, named and documented, with unchanged values and behaviour.
- **FR-012**: No layout, sidebar, task-header or Office change belongs to this spec; the Office keeps its current pixel-art look.
- **FR-013**: No daemon API change beyond reading and writing one more preference key.

### Key Entities

- **Theme preference**: one of Auto, Light, Dark; per user, stored with the other preferences.
- **Glossary entry**: a Spanish/English pair for a concept (merge, current folder, isolated copy).
- **Breakpoint**: a named width threshold and the layout change it triggers.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of switches, fields and selects reach 3:1 against their surface in both themes, checked by the automated contrast guard.
- **SC-002**: 0 text pairs under 4.5:1 in either theme (no known-low exceptions left).
- **SC-003**: A person can change the theme in two clicks from Settings, and the whole app (UI, editor, terminal) has changed within one second, with no reload.
- **SC-004**: 0 occurrences of the old wording ("Tu checkout", "Aislado (worktree)", "Iniciar en un worktree") in the UI, in either language.
- **SC-005**: Existing screens look unchanged except for the corrected colours; the Office and the layout are pixel-identical in the regression screenshots.

## Assumptions

- The theme preference reuses the existing preferences endpoint; no schema or migration is needed.
- "Auto" is the default so nobody sees a change on upgrade except corrected contrast.
- The glossary applies to user-visible text only; internal names such as "worktree" in docs, CLI and code stay.
- Exact colour values are decided in the plan against the guard; the spec fixes the ratios, not the hex codes.
- Screenshots required by `docs/redesign/specs-plan.md` ("before" from `docs/redesign/despues/`, "result" from the Playwright screens run) accompany the implementation.
