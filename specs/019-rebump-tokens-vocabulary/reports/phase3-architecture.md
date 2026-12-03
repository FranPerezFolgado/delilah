# Phase 3 architecture review: theme selector (4ade7d9..64ea189)

Verdict: sound shape, no HIGH findings. 2 MEDIUM, 4 LOW. The preference key is backward compatible.

Source of truth: `<html data-theme>` is the effective state, `localStorage["delilah.theme"]` is a best-effort mirror, and the daemon preference `theme` is the durable value. The React `theme` state in App is a fourth copy.

[MEDIUM] app/index.html:8 / app/src/main.tsx:19
Problem: the flash is only mostly avoided. `applyStoredTheme()` runs in a deferred module script, so the first paint can happen with the OS scheme before it runs. In production the CSS is a `<link>` in the head, so a forced light or dark theme can paint the wrong way for one frame. Also, when localStorage is empty (first run after upgrade, or a different webview origin), the daemon value only arrives after the GET, so there is a visible switch.
Fix: put a 3-line inline script in the head of index.html that reads the key and sets `data-theme` (check the Tauri CSP allows it). Keep `applyStoredTheme` as the fallback, or have both share the key through a tiny shared constant.

[MEDIUM] app/src/theme.ts:55-61 and app/src/App.tsx:181-192
Problem: state is duplicated with no subscription. The `storage` event updates the DOM and notifies the editor and terminal subscribers, but not App's `theme` state, so Settings can show a stale selection in another window or tab. There is no live reconcile with the daemon either.
Fix: expose `subscribeTheme` and `getTheme` and use `useSyncExternalStore` in App (or a `useTheme()` hook). That removes the local `useState` and `applyTheme`, and the storage listener then keeps the UI correct by itself.

[LOW] app/src/App.tsx:185-191
Problem: ordering race. The mount GET can resolve after the user changes the theme and overwrite their choice with the stale daemon value. Separately, if the PUT fails the local state stays changed, only a toast shows, and the next load reverts to the daemon value.
Fix: ignore the GET result if the user has already set a theme (a ref flag). On a PUT error, either revert or say that the change is local only.

[LOW] app/src/theme.ts:77-92
Problem: the `onSchemeChange` name no longer matches what it does (it now fires for forced themes too). Each subscriber adds its own matchMedia listener, and `setTheme` notifies even when the value did not change. Cleanup is correct: the set entry and the mq listener are both removed, so I found no leak.
Fix: rename to `onThemeChange`, or keep the old name as an alias. Use one shared matchMedia listener that fans out to the subscribers, and skip notify when the value is unchanged.

[LOW] app/src/theme.ts:63-69
Problem: the module has an import-time side effect, the window `storage` listener, and it is never removed. This is harmless in the app but leaks across vitest module resets.
Fix: install the listener lazily on the first subscribe, or from `applyStoredTheme`.

[LOW] crates/delilah-daemon/src/preferences.rs:43-55
Problem: `theme` is not validated on the server, unlike `agent-permissions`. Any JSON is stored, and the client coerces anything unknown to `auto`.
Fix: optional. Accept only "auto", "light" or "dark" for `theme` for consistency.

## Backward compatibility
- The daemon preferences are a generic key/value store (`pref:{key}`, any key of 40 characters or fewer). A new client writing `theme` to an old daemon works. An old daemon returns null for a missing key, and the `v != null` guard handles that.
- Old clients never read `theme`, so they are unaffected.
- The stored value is a plain string, with no schema change and no migration.
- Unknown values from a newer client read as `auto` and are not written back, so a future value is not clobbered by a read. It could be clobbered if the user saves.
- The `api.ts` contract is unchanged, since the existing `preference` and `setPreference` are reused.

## Coupling
- theme.ts has no new imports, and App and SettingsView depend on it only through types and functions.
- SettingsView takes `theme` and `onTheme` as props, consistent with `language` and `onLanguage`.
- The CSS side (`:root:not([data-theme="dark"])` and `[data-theme="light"]`) stays consistent with `isDark()`.
