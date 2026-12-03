# Phase 3 test review (spec 019, diff 4ade7d9..64ea189, app/)

Verdict: the four behaviours asked about are asserted for real. Gaps are in App.tsx wiring and a few weak assertions.

Run: `npx vitest run src/theme.test.ts src/components/SettingsView.test.tsx src/components/TerminalPane.test.tsx src/editor/codemirror.test.ts src/useWidth.test.ts`: 5 files, 51 tests, all passed.

## Checked behaviours

- data-theme before notify: covered. `theme.test.ts` "setTheme sets the attribute before notifying subscribers" (line ~69) records `attr()` inside the callback. If notify ran first, `isDark()` would return false under the OS-light mock and the test would fail.
- Mirror: covered. "setTheme sets and removes data-theme and writes the mirror" checks `localStorage` and the attribute removal on `auto`.
- Storage event: covered for the mirror key and for an unrelated key (`theme.test.ts:131`).
- Throwing localStorage: covered for `setTheme` and `applyStoredTheme` (`theme.test.ts:~80`). Storage is restored in afterEach before `clear()`, so there is no leak.
- TerminalPane unsubscribe: real. Without `off()`, the post-unmount `setTheme("dark")` would have re-read `#222222`, and the test would catch it.
- codemirror follows setTheme: real (`codemirror.test.ts` "follows setTheme, not only the OS").

## Findings

[MEDIUM] app/src/App.tsx:181 (missing test: App.test.tsx has no theme cases)
Problem: The theme reconcile in App (daemon `preference("theme")` overrides the local mirror, and the select path calls `api.setPreference` and sets a toast on failure) has no test.
Fix: In App.test.tsx, mock `api.preference` to return "dark" and assert `document.documentElement.dataset.theme === "dark"`. Also assert that choosing a theme calls `api.setPreference("theme", v)`, and that a rejected call shows the toast.

[LOW] app/src/useWidth.test.ts:54
Problem: "main width 960 is compact (inclusive), 961 is not" compares literals (`960 <= COMPACT_MAIN`) and never runs the hook, so it passes even if the code is wrong. This is a tautology.
Fix: Drive `useContainerWidth` with a ResizeObserver width of 960 and 961, and assert the compact flag. Or delete the test.

[LOW] app/src/theme.test.ts:131-140
Problem: The storage test never checks a corrupt `newValue` (should read as auto) and does not check that the unrelated key leaves `seen` unchanged.
Fix: Dispatch `{key: "delilah.theme", newValue: "garbage"}` and assert the attribute is null. Assert `seen` has length 1 after the unrelated-key dispatch.

[LOW] app/src/theme.test.ts:~91
Problem: The throwing-storage test only asserts that nothing throws. It does not check the fallback value.
Fix: Add `expect(applyStoredTheme()).toBe("auto")` under the throwing stub.

[LOW] app/src/editor/codemirror.test.ts:25-40
Problem: The first test never destroys its view, so its subscriber stays alive into later tests.
Fix: Call `view.destroy()` in that test (or in afterEach).

[LOW] app/src/components/TerminalPane.test.tsx:49-64
Problem: `unmount()` and `removeProperty("--term-bg")` run only on the success path. A failed assertion leaves the DOM mounted and the CSS variable set.
Fix: Move the cleanup into afterEach or a try/finally.

[LOW] app/src/components/SettingsView.test.tsx:275-284
Problem: Only "Oscuro" click and ArrowRight are checked. The "Claro" option and ArrowLeft are not. `toBeTruthy()` after `getByRole` is redundant, since getBy already throws.
Fix: Add a click on "Claro" asserting `onTheme("light")`, and drop the redundant `toBeTruthy()` lines.
