# US4 architecture review (5e62362..bd879fb)

Verdict: sound structure, follows the plan. No CRITICAL/HIGH. 3 MEDIUM, 3 LOW.

[MEDIUM] app/src/components/CommandPalette.tsx:25
Problem: the registry is meant for other features, but the built-in commands register only while the palette is mounted (open). A feature that registers at mount and the palette then share no lifecycle contract; the "run" duplicates App's switch (ids reused as ActionIds). Adding a command for a new action means editing BUILTIN here.
Fix: either mount useBuiltinCommands once in App (always registered, as the plan's line "App.tsx gets one mount line" implies) or document in commands.ts that registrations are the caller's lifecycle. Not blocking.

[MEDIUM] app/src/App.tsx:293
Problem: the guard `document.querySelector('[aria-modal="true"]')` couples App to Dialog's DOM output (not to React state). It holds while Dialog sets aria-modal, but any non-Dialog modal or a modal that mounts in the same batch is missed. It is also a global DOM read inside the keyboard handler.
Fix: acceptable per plan (item 7); if a second caller appears, export a `isModalOpen()` helper next to Dialog (ui/) instead of repeating the selector.

[MEDIUM] app/src/components/CommandPalette.tsx:78 (run -> onClose(); hit?.go())
Problem: focus. go() runs synchronously before the palette unmounts, so a command that opens a Dialog (new-task) creates that Dialog with `opener = document.activeElement` = the palette input, which is removed in the same commit. On its close the Dialog sees a disconnected opener and falls back to <main> instead of the element focused before ⌘K. Palette's own close restores correctly.
Fix: run `go` after the close commit (e.g. queueMicrotask/useEffect on a pending ref), or test "new task from the palette, close, focus returns". Add a test; the Dialog fallback keeps it usable, so not HIGH.

[LOW] app/src/fuzzy.ts:29
Problem: `fuzzyFilter` has no production caller (only its test); CommandPalette re-implements the map/filter/sort with fuzzyScore. Speculative abstraction plus duplicated sort logic.
Fix: use fuzzyFilter in CommandPalette (map items to {text, ...}) or delete it.

[LOW] app/src/components/ui/Palette.tsx:25
Problem: Palette owns `query` state and also reports it with onQueryChange, while the caller keeps a second copy (CommandPalette `query`). Two sources for one value; "at resets to 0" is tied to the input change only, so if entries change from outside (a command registered while open) the selection index silently points elsewhere.
Fix: acceptable now; if it grows, make the query controlled or key the selection by entry id.

[LOW] app/src/commands.ts:42
Problem: `resetCommands` is exported from production code for tests only, and the module-level array is a process-wide singleton (OK per plan, 019 and later specs register into it). Duplicate ids replace silently, so two features with the same id will fight without any warning.
Fix: keep; prefix ids by feature (document it) and consider a dev-only console warning on replacement.

Checked, fine
- Coupling: Palette (ui/) depends only on Dialog and i18n; CommandPalette depends on commands, fuzzy, shortcuts; nothing imports back into App. No cycles.
- Dialog nesting: Palette is a Dialog (Esc/Tab/focus trap, size prop); the App guard prevents opening over another modal, and Esc closes only the palette (stopPropagation). New-task opened after the palette is the only focus gap (above).
- App.tsx overlap with 019: +7 lines (1 import, 1 state, 1 case, 1 mount line). Minimal, as planned; a merge conflict is limited to adjacent lines in the switch and the JSX tail.
- Module boundaries: files are small (all < 100 lines); i18n files added per component, consistent with the pattern.
