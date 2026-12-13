## Spec compliance — Phase 4 (Mobile shell, WP-09, T031-T038)
Covered: T031-T038 all implemented; FR-004 (strings via t(), EN catalog in app/src/i18n/en/mobile.ts), FR-005 (system light/dark, mobile.css), FR-006 (Pair.tsx:33, token in localStorage via auth.ts:19, no cookie), FR-015 indicator (Shell.tsx:25-33), T031 (api.ts:896-925, api.test.ts), T032 router.ts/router.test.ts, T033 auth.ts (try/catch, fragment cleared auth.ts:42, 401 -> clear + #/pair auth.ts:60 / api.ts:921), T034 live.ts (subprotocol live.ts:54, backoff 500ms->5s :83, >=10 min refetch :90-105, connected|stale(lastSeen)), T035 Pair (6-digit/secret, name, 400/401/429 errors), T036 Shell + tab bar, T037 main.tsx/MobileApp, T038 check-mobile-size.mjs (250 KB gzip, xterm/CodeMirror scan). vitest src/mobile src/api.test.ts src/i18n: 122 passed.
Missing: none.
Extra: none material (api.pair added in api.ts:963 is needed by T035).
Deviates:
- MEDIUM app/src/mobile/MobileApp.tsx:14,38 + screens/Pair.tsx:25: `pairSecret` is read once at module load and passed on every render. After a failed redeem with a QR secret (one-time, now consumed/expired/429) the form keeps hiding the code input (Pair.tsx:56), so the user cannot fall back to the typed code until a full reload, and a reload has no secret (fragment already cleared). Spec US0a/FR-006 allow "typed or QR"; recovery path is missing.
- LOW app/src/api.ts:921: a 401 from the pair call itself (wrong code) also runs onUnauthorized (clearToken + navigate #/pair). Harmless today, but conflates "wrong code" with "token revoked".
- LOW FR-015 "stale disables actions": only the mechanism exists (LiveContext/useActionsEnabled, live.ts:128-130); no action exists yet in the shell, so nothing disables. Acceptable for this phase; verify in screen phases. Shell.test covers the indicator.
- LOW FR-003 manifest/service worker and FR-004 "every language the desktop supports": only EN catalog added (desktop has only en/); coverage test passes.
Untested: check-mobile-size.mjs has no automated test (script only, allowed by T038).

VERDICT: ⚠️ GAPS (no CRITICAL/HIGH)
