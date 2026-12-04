# P5 architecture review (5077a25..HEAD, app/src)

Verdict: 0 CRITICAL, 0 HIGH, 4 MEDIUM, 3 LOW. Plan-review items 1 (Dividir as layout), 4, 5, 7, 8 are respected.

## Checked and OK
- Split state is UI-only (`useState` in TaskScreen, `delilah.split-ratio` in SplitPane); no `updateTask({view})`.
- Toggling Dividir does not remount: `SplitPane` always renders the same `div.split` wrapper, children keep `key={s.id}` in the same parent; only classes change.
- Subscriptions (`usePreviewRunning`, `usePreviewCommand`, `onAskAnswered`) all return cleanups.

[MEDIUM] app/src/components/TaskScreen.tsx:~896
Problem: The right-hand terminal is mounted via `mounted.has(s.id) || (splitOn && split.withId === s.id)` but never added to `mounted`, so leaving Dividir unmounts it and loses scrollback; this breaks the "terminals stay mounted once shown" rule and the plan's no-remount intent.
Fix: Add `split.withId` to `mounted` when the split starts (same pattern as `shownSession`), and drop the extra OR.

[MEDIUM] app/src/components/TaskScreen.tsx:~1060 / ContextPanel.tsx:usePreviewCommand
Problem: The ⌘K "Iniciar vista previa" command lives in ContextPanel, which is rendered only while `treeVisible` (hidden under Dividir, Changes, tree toggled off), so the command and the Detalle/Autopilot/Ahorro switches vanish in exactly those states.
Fix: Move `usePreviewCommand` to TaskScreen (or a hook called there, with `task`) so it is tied to the task, not to a collapsible panel; consider a ContextPanel-independent route for Detalle while split.

[MEDIUM] app/src/components/TaskScreen.tsx:~79-84
Problem: `officeAsked` is a module-level mutable Set read during render to decide `exists`; state lives outside React, never cleared, and the App-side `officeFor` + `onOfficeShown` handshake duplicates it (two sources of truth for one request).
Fix: Keep one owner: a `useState`/ref inside TaskScreen set by `showOffice` and by `openOffice`, or persist an explicit "office" value; clear it on owner change.

[MEDIUM] app/src/components/ContextPanel.tsx (imports) / TaskScreen.tsx
Problem: ContextPanel is a grab-bag: it owns the file tree, `DetailSwitch` (from ConversationView, cross-module coupling), preview command, `usePreviewRunning` and `PreviewPane`; TaskScreen imports hooks and a tab body from the panel file. Also `usePreviewRunning` and `PreviewControl` both fetch `getPreview` and subscribe to "tasks" (duplicate polling), and `usePreviewCommand` calls `api.projects()` although TaskScreen already receives `projects`.
Fix: Move `usePreviewRunning`/`PreviewPane` to a PreviewTab module (or PreviewControl.tsx); pass the preview state down to PreviewControl; use the `projects` prop. Move `DetailSwitch` to its own file.

[LOW] TaskScreen.tsx (1083 lines, +258)
Problem: Ended-session, reopen, split, retries and office logic all added inline; file keeps growing.
Fix: Extract a `useEndedSessions`/`useSplit` hook when next touched.

[LOW] TaskScreen.tsx:~907
Problem: In split, both panes get `on = true`, so `TerminalPane focused` is true for the terminal while the chat is also "shown"; focus ownership is ambiguous.
Fix: Pass `focused={on && !left}` for the terminal or track the last-focused pane.

[LOW] TaskScreen.tsx:~228 (`sessionById0`)
Problem: Duplicate of the existing `sessionById` helper under a numeric-suffix name, with `!` assertions.
Fix: Reuse `sessionById` (hoist it above its first use).
