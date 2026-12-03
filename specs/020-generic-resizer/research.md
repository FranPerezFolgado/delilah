# Research and decisions: spec 020

Resolves the gaps from `checklists/a11y-keyboard.md`. Format: decision, why, alternatives.

## R1 Resizer API and direction (CHK001, CHK002, CHK008)
- **Decision**: `grows: "left" | "right"` says which drag direction widens the panel; keys follow it (left-growing panel: ← widens). `room(scopeEl)` returns the largest width the screen allows (tree: screen width − 320). Focus indicator unchanged: the existing 2 px line on hover/focus-visible/dragging.
- **Why**: the tree grows leftwards and the sidebar (spec A) grows rightwards; one flag covers both. Today's `clampTreeWidth(width, screenWidth)` already encodes the room rule.
- **Alternatives**: LTR/RTL based on document direction (rejected: the app has no RTL); separate components per side (rejected: duplicated logic).

## R2 Pointer lag, keys at the limits, repeated keys, storage (CHK003–CHK005, CHK007, CHK010)
- **Decision**: lag requirement becomes "no React re-render per pointer move; commit once on release" (testable by render count). A key step that would cross a limit clamps to it; no change means no commit. A held key commits every repeat; each commit writes the number to storage (a few bytes, synchronous): no debounce. Touch and pen work through pointer events; `touch-action: none`; no other touch UI. One drag at a time follows from pointer capture per handle.
- **Spec fix**: Edge Case "write storage once" becomes "storage may be written per change".

## R3 Strings (CHK006)
- **Decision**: `label` and `title` are props; the tree adapter passes today's strings «Cambiar el ancho del árbol» and «Arrastra para cambiar el ancho; doble clic para restablecerlo». The default title is the second one.

## R4 Stored-width compatibility (CHK009)
- **Decision**: key `delilah.tree-width`, value `String(Math.round(width))`, read valid only within min..max, else default. A test writes `"300"` before mounting and expects 300 (and `"9999"` expects the default).

## R5 Dialogs list, nested dialogs, opener gone (CHK011, CHK013, CHK014, CHK015)
- **Decision**: every `role="dialog"` in `app/src` must come from `ui/Dialog` or be an explicit exception: a test greps the source for `role="dialog"` and allows only `ui/Dialog.tsx`, which makes CHK011 checkable. If the opener no longer exists on close, focus `main`; if there is no `main`, leave it. Nested dialogs: Escape already stops propagation; Tab handling also stops, with a test. "Inert to assistive technology" is the behaviour of `aria-modal="true"`; we do not add `inert` to the rest of the app.

## R6 Update notice (CHK012)
- **Decision**: disclosure, not dialog. It holds actions (restart, details), is not blocking, and the app behind it stays usable. Escape closes it and returns focus to its pill. Alternative (make it a real dialog) rejected: a modal for a status chip is heavier than the thing it shows.

## R7 Focus on re-render (CHK016–CHK018)
- **Decision**: order of fallback: the control that toggles it (`aria-controls`), the next row, the previous row, the container, `main`. Keyed lists in scope: Sidebar task list, Inbox list, tree toggle. Each gets a failing-or-passing test first; code changes only where a test fails. Text typed in inputs and scroll are out of scope except the scroll of those lists (keyed rows keep it).

## R8 ⌘K commands, ordering, cap, matching (CHK019–CHK021)
- **Decision**: v1 commands are the "General" actions plus toggle sidebar and quick open (Ajustes and Logs if `App.tsx` already has one handler for each). Cap 9 (the mock's number). Matching: QuickOpen's `score()` (subsequence, case-insensitive, filename-weighted), a new label scorer in `fuzzy.ts` (QuickOpen's path scorer stays as is); accents are folded with `normalize("NFD")` so «Bandeja» matches "bandeja" and "ban". Empty query: 5 commands then 4 most recent tasks. Query: by score, commands before tasks on ties.
- **Spec fixes**: SC-005 becomes "⌘K, the text and Enter; the best match is preselected"; SC-003 becomes "Tab pressed (number of controls + 3) times".

## R9 ⌘K while open, with the terminal, with other modals (CHK022, CHK023)
- **Decision**: ⌘K while the palette is open closes it. With the terminal focused the combo is a registered action, and `TerminalPane` already returns it to the app instead of the shell (as with ⌘P); terminals that clear the screen with ⌘K lose that key, and the user can rebind it in Settings → Shortcuts. If another `[aria-modal="true"]` is open, ⌘K does nothing.

## R10 Announcements (CHK024)
- **Decision**: a visually hidden `role="status"` inside the palette says "N resultados" / "Sin resultados"; the input is `role="combobox"` with `aria-controls`, `aria-expanded`, `aria-activedescendant`; options `role="option"` with `aria-selected`. The hidden-text CSS lives in `Palette.css` (not the global stylesheet).

## R11 Registration contract (CHK025)
- **Decision**: `registerCommand({ id, label, hint?, run, keywords? })` returns an unregister function; a duplicate `id` replaces the previous one; React users register in an effect and unregister on cleanup, so a command exists only while its screen/feature is alive. Documented in `contracts/ui-components.md`.

## R12 Spec 019 overlap (CHK026, CHK031)
- **Decision**: only `shortcuts.ts` (one `ActionId` + one `ACTIONS` row) and `App.tsx` (one `case`, one keydown path, built-in registrations) are shared ground with possible 019 edits; they are small and conflict-resolvable at merge. The palette's strings are inline. If 019 renames shortcut groups or labels, the new row follows its vocabulary at merge. Merge order: 019 first, then this branch rebases. If the overlap proves large, split P3 out (spec Decision Q1).

## R13 Evidence (CHK029, CHK030, CHK032)
- **Decision**: "no pixel differences" is judged by comparing the before/after Playwright captures of the task screen with the tree (and a dialog) with a 0.1% pixel tolerance, or by eye annotated if the tooling is not available; target crops needed: palette normal/filtered/empty × light/dark (6), sidebar edge, split edge. The existing `Dialog.test.tsx` is the named test for the dialog assumption (extended in P2).
