# Keyboard & Accessibility Requirements Quality Checklist: Spec C (generic resizer, dialogs, ⌘K)

**Purpose**: Unit tests for the requirements: are they complete, clear, consistent and measurable for keyboard and assistive-technology use?
**Created**: 2026-12-03
**Feature**: [spec.md](../spec.md)
**Depth / audience**: Standard; PR reviewer (defaults, no interactive questions)

## Resizer: completeness and clarity

- [X] CHK001 Is the direction rule for ←/→ stated for both edge sides, not only for a panel on the right? [Completeness, Spec §US1-2, §FR-003]
- [X] CHK002 Is "the room the main column needs" quantified or sourced (value, who provides it)? [Clarity, Spec §FR-005]
- [X] CHK003 Is "follows the pointer without lag" measurable, or replaced by a verifiable rule (no re-render per move, commit on release)? [Measurability, Spec §US1-1, §FR-002]
- [X] CHK004 Is the keyboard step behaviour defined when a step would cross a limit (clamp vs ignore)? [Edge Case, Spec §FR-003]
- [X] CHK005 Is the repeated-key case ("write storage once" vs "every press") stated as a requirement, not only in Edge Cases? [Consistency, Spec §Edge Cases]
- [X] CHK006 Are the exact accessible name and tooltip strings (Spanish) and their reuse for other panels specified, given the label is a parameter? [Gap, Spec §FR-001, §US1-6]
- [X] CHK007 Is touch/stylus input addressed or explicitly out of scope? [Gap]
- [X] CHK008 Is the focus indicator requirement stated (visible on keyboard focus, same line as hover) without changing today's look? [Clarity, Spec §FR-006]
- [X] CHK009 Is the compatibility requirement for already stored widths testable (named key and value format)? [Measurability, Spec §SC-001, §FR-006]
- [X] CHK010 Is the behaviour defined when two resizers of the same screen are active at once (one drag at a time)? [Edge Case, Gap]

## Dialogs and focus

- [X] CHK011 Is the list of "overlays that identify themselves as dialogs" enumerated or derivable, so completeness can be checked? [Completeness, Spec §FR-009]
- [X] CHK012 Is the decision for the update notice (dialog vs disclosure) made or left to the plan with criteria? [Ambiguity, Spec §US2-3]
- [X] CHK013 Is the fallback when the opener no longer exists defined (not only "if it still exists")? [Edge Case, Spec §US2-2]
- [X] CHK014 Are nested dialogs (a confirm opened from a dialog) covered for trap and focus return? [Coverage, Gap]
- [X] CHK015 Is "inert to assistive technology" stated as an outcome distinct from `aria-modal` support differences? [Clarity, Spec §US2-1]
- [X] CHK016 Are focus fallbacks ordered unambiguously (toggle control, next row, previous row, container)? [Clarity, Spec §FR-010, §US3]
- [X] CHK017 Is the list of "keyed lists" that must keep focus bounded (the FR defers it to the plan)? [Ambiguity, Spec §FR-011]
- [X] CHK018 Is preservation of typed text and scroll in inputs/lists separated from focus preservation, or in scope? [Gap, Spec §US3]

## ⌘K palette

- [X] CHK019 Is the exact list of v1 commands fixed, or the rule that selects them from existing shortcuts? [Completeness, Spec §FR-013]
- [X] CHK020 Is the result cap defined as a requirement (number) and ordering stated (commands before tasks, recency, match quality)? [Clarity, Spec §FR-013, §Edge Cases]
- [X] CHK021 Is the matching rule defined (substring, token, accent/case) consistently between US4-2 and FR-013? [Consistency]
- [X] CHK022 Is the behaviour when ⌘K is pressed while the palette is open (toggle/close) specified? [Edge Case, Gap]
- [X] CHK023 Is the ⌘K vs ⌘P relationship defined for text fields and the terminal, where ⌘K may be taken by the terminal (clear screen)? [Conflict, Gap]
- [X] CHK024 Are announcements specified for result count changes and "Sin resultados" (live region)? [Coverage, Spec §US4-4, §US4-5]
- [X] CHK025 Is the contract for other specs to register commands described (what a registration contains, when it disappears)? [Clarity, Spec §FR-014]
- [X] CHK026 Is the Settings → Shortcuts display requirement consistent with the 019 boundary on shortcut vocabulary? [Conflict, Spec §FR-015, §Boundaries]

## Measurability and evidence

- [X] CHK027 Is "20 consecutive Tab presses" in SC-003 consistent with US2's wording and applicable to dialogs with fewer focusable controls? [Consistency, Spec §SC-003]
- [X] CHK028 Is "at most 3 key presses plus typed text" (SC-005) consistent with arrow navigation needed to pick among results? [Consistency, Spec §SC-005]
- [X] CHK029 Is "no pixel differences" (SC-006) bounded by a tolerance or comparison method? [Measurability, Spec §SC-006]
- [X] CHK030 Are target screenshots listed per state (normal, filtered, empty, light, dark) so completeness is checkable? [Completeness, Spec §Screenshots]

## Dependencies and assumptions

- [X] CHK031 Is the dependency on spec 019 (shortcut vocabulary, strings) and the order of merging stated? [Dependency, Spec §Decisions]
- [X] CHK032 Is the assumption that the shared dialog already satisfies trap/Escape/focus-return validated by a named test? [Assumption, Spec §Assumptions]

## Evidence (WP-07)

Items were resolved in plan.md/research.md/contracts before implementation (all 32 ticked on that basis) and the behaviour they describe was then checked:
- vitest: 127 files / 1527 tests green, `tsc --noEmit` clean (Resizer, Dialog, UpdateNotice, dialogs audit, Sidebar/Inbox/TaskScreen focus, Palette, CommandPalette, commands, fuzzy, shortcuts).
- Live walk in `scripts/preview.sh` (reports/WP-07-ui-verifier.md): resizer drag/keys/Home/End/double-click/persistence PASS; dialog Tab trap and Escape focus return PASS; ⌘K from inbox/board/task, filter, empty, Enter, Ajustes/Logs, ⌘P unchanged PASS; light and dark.
- Not checked: UpdateNotice in a live app (needs Tauri updater; covered by unit tests only), other dialogs, native Tauri behaviour, scroll position in lists (jsdom).
- Note: hiding the tree with the handle focused leaves focus on the task main area, not the toggle (allowed by US3 scenario 1).
