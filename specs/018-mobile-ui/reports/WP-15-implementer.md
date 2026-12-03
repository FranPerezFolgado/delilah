## WP-15 — done
Tasks:    T070 ✓, T071 ✓
Files:    app/public/m/{manifest.webmanifest,sw.js,icon-192.png,icon-512.png,apple-touch-icon.png} — new (PNG icons, not SVG)
          app/scripts/make-mobile-icons.mjs — dependency-free PNG generator for the icons
          app/vite.mobile.config.ts — publicDir "public/m" so sw.js lands at the bundle root = /m/sw.js (scope /m/)
          app/mobile.html — manifest, theme-color, apple meta/touch icon
          app/src/mobile/main.tsx — registers /m/sw.js (scope /m/) in production
          app/src/mobile/{router.ts,router.test.ts,MobileApp.tsx} — `notices` route (More link works); face-id still unrouted (WP-16)
          app/src/mobile/screens/Notices.tsx (+test) — permission request, 5 kind toggles, quiet hours, test push, turn off
          app/src/mobile/screens/Inbox.tsx (+test) — "Mientras no estabas" digest card (GET digest, "Entendido" → digest/seen)
          app/src/api.ts, i18n/en/mobile.ts, mobile.css — pushVapid/putPushSubscription/deletePushSubscription/pushTest/digest/digestSeen + types, strings, styles
Tests:    sw.test.ts (4, runs the real sw.js against a stubbed scope: push/tag/url decode+re-encode, badge set/clear, tap navigate/focus/openWindow), Notices.test.tsx (5), Inbox digest (2), router (+notices). `npx tsc --noEmit && npx vitest run` 1579 pass; `npm run build:mobile` ok, initial 151.7 KB gzip (limit 250).
Notes:
- The daemon has no GET for the subscription, so kinds/quiet hours are mirrored in localStorage ("delilah.notices") and re-PUT on each change; the browser's pushManager tells whether it is subscribed.
- sw.js is plain JS; the URL logic lives in it and is tested by evaluating the file (no TS twin). The SW re-encodes the inbox id (encodeURIComponent after a safe decode) so ids with ':' or '/' reach the router.
- Caching: shell stale-while-revalidate for /m/, network-first (cached fallback) for GET /api/ except /api/v1/ws. Cached API responses stay on the phone.
- Side effect: the desktop vite config uses the default publicDir ("public"), so a desktop build will also copy app/public/m/ into dist/m/ (harmless, a few KB; vite.config.ts is outside my files).
- Not verifiable here: real push on iOS (needs an installed PWA over HTTPS).
