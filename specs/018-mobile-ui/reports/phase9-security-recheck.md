# Phase 9 security re-check (commit 3789030, WP-15 a75bb45)

## (1) SSRF in push subscription URL: RESOLVED

validate() in crates/delilah-daemon/src/push/subscriptions.rs requires scheme https, parses with http::Uri, lowercases
the parsed host, rejects any '@' in the authority, allows only port none/443, and matches the host against PUSH_HOSTS.
Checked:
- evilpush.apple.com: stripped prefix "evil" does not end with '.', rejected.
- push.apple.com.evil.com: not equal and not a suffix match, rejected.
- ".push.apple.com": prefix "." has len 1, rejected.
- Trailing dot, IPv4/IPv6 literals (IPv6 keeps brackets), userinfo, case, odd ports: none match, fail closed.
- Backslash tricks: http::Uri refuses them at parse.
- Redirects: the sender is web_push HyperWebPushClient, which does not follow redirects.
- fcm.googleapis.com is an exact match only.
- LOW (not blocking): subscriptions stored before this fix are not re-validated on send. Purge or re-check
  endpoints at send time (or in a migration) if any exist outside dev.
- LOW: notify.windows.com and push.apple.com allow any subdomain, which is acceptable (vendor-controlled).

## (2) WP-15 client: no CRITICAL/HIGH

- sw.js notificationclick: the url comes from the notification data, which is inboxUrl(data.url). That returns either
  a constant "/m/#/inbox" or the regex group 1 (which must end in "#/inbox/") plus an encoded id. A push payload
  like "https://evil.com/#/inbox/x" would match the regex and keep its origin. LOW: the payload is signed by the
  daemon's VAPID key and encrypted for the subscription, so only the daemon can author it. As defense in depth,
  force the result to start with "/m/#/inbox" (or resolve with new URL(u, location.origin) and compare origins)
  in inboxUrl.
- navigate()/openWindow() run only on the same-origin /m/ client, so there is no open redirect in practice.
- Notices.tsx: localStorage holds only kinds and quiet hours (no tokens or endpoint). Parsing is try/caught. LOW:
  stored quiet_from/quiet_to are not shape-checked client-side, but the server validates HH:MM.
- Fetch handler: only same-origin GET, API network-first, caches /api/ responses (including authenticated ones) in
  Cache Storage. LOW: those stay on the device after logout. Clear the API cache on unpair.
