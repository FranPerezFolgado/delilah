// The phone app's service worker (scope /m/): caches the shell, goes to the network first for the
// API, shows pushes and sends a tap to `/m/#/inbox/<id>`. Plain script: no build step reaches it.
const SHELL = "delilah-shell-v1";
const API = "delilah-api-v1";

/** Answers that hold file contents or terminal/conversation text: never kept in the cache. */
const SENSITIVE = /\/(file|files|tree|image|changes|history|spec|terminal|conversation)(\/|$)/;

// The page tells the worker the token is gone (unpair, 401): drop every cached API answer.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "clear-api-cache") event.waitUntil(caches.delete(API));
});

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== API).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** The page a push or a tap opens. The daemon's url holds the inbox id raw (it has ':' and may
 *  have '/'), so the id is decoded if it was escaped and encoded again for the router. */
function inboxUrl(url) {
  const m = /^(.*#\/inbox\/)(.+)$/.exec(url || "");
  if (!m) return "/m/#/inbox";
  let id = m[2];
  try {
    id = decodeURIComponent(id);
  } catch {
    // not escaped: keep it raw
  }
  return m[1] + encodeURIComponent(id);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) {
    if (url.pathname.startsWith("/api/v1/ws")) return;
    // Network first; the last answer when offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !SENSITIVE.test(url.pathname)) {
            const copy = res.clone();
            caches.open(API).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error())),
    );
    return;
  }
  if (!url.pathname.startsWith("/m/")) return;
  // The shell: cached copy at once, refreshed in the background.
  event.respondWith(
    caches.open(SHELL).then((cache) =>
      cache.match(req).then((hit) => {
        const fresh = fetch(req).then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        });
        return hit || fresh;
      }),
    ),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const work = [
    self.registration.showNotification(data.title || "Delilah", {
      tag: data.tag,
      data: { url: inboxUrl(data.url) },
      icon: "/m/icon-192.png",
    }),
  ];
  if (typeof data.badge === "number" && self.navigator && self.navigator.setAppBadge) {
    work.push(data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge());
  }
  event.waitUntil(Promise.all(work));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/m/#/inbox";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).pathname.startsWith("/m/"));
      if (open) return open.navigate(url).then((c) => (c || open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
