// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Runs the real public/m/sw.js against a stub of the worker scope.
function boot() {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; opts: { tag?: string; data: { url: string } } }[] = [];
  const clients = {
    list: [] as { url: string; navigate: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> }[],
    matchAll: async () => clients.list,
    openWindow: vi.fn(async () => null),
    claim: async () => {},
  };
  const nav = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) };
  const self = {
    addEventListener: (t: string, h: (e: unknown) => void) => (handlers[t] = h),
    registration: { showNotification: async (title: string, opts: never) => void shown.push({ title, opts }) },
    location: { origin: "https://mac.tail.ts.net" },
    navigator: nav,
    clients,
    skipWaiting: () => {},
  };
  const src = readFileSync(new URL("../../public/m/sw.js", import.meta.url), "utf8");
  const store = new Map<string, Map<string, unknown>>();
  const cachesStub = {
    keys: async () => [...store.keys()],
    delete: async (k: string) => store.delete(k),
    open: async (k: string) => {
      const m = store.get(k) ?? new Map();
      store.set(k, m);
      return { put: async (r: { url: string }, v: unknown) => void m.set(r.url, v), match: async () => undefined };
    },
    match: async () => undefined,
  };
  const fetchStub = vi.fn(async () => ({ ok: true, clone: () => ({}) }));
  new Function("self", "caches", "fetch", src)(self, cachesStub, fetchStub);
  const run = async (type: string, event: Record<string, unknown>) => {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  return { run, shown, clients, nav, store, handlers };
}

const pushOf = (p: object) => ({ data: { json: () => p } });

describe("sw.js api cache", () => {
  const get = async (h: Record<string, (e: unknown) => void>, path: string) => {
    let p: Promise<unknown> = Promise.resolve();
    h.fetch({
      request: { method: "GET", url: `https://mac.tail.ts.net${path}` },
      respondWith: (x: Promise<unknown>) => (p = x),
    });
    await p;
    await new Promise((r) => setTimeout(r, 0));
  };

  it("never caches file, terminal or conversation answers, and clears the cache on request", async () => {
    const { handlers, store, run } = boot();
    await get(handlers, "/api/v1/tasks/P-1/file?path=a");
    await get(handlers, "/api/v1/sessions/s/terminal");
    await get(handlers, "/api/v1/sessions/s/conversation");
    expect(store.get("delilah-api-v1")?.size ?? 0).toBe(0);
    await get(handlers, "/api/v1/inbox");
    expect(store.get("delilah-api-v1")?.size).toBe(1);
    await run("message", { data: { type: "clear-api-cache" } });
    expect(store.has("delilah-api-v1")).toBe(false);
  });
});

describe("sw.js", () => {
  it("shows a push with its tag and an inbox url, and sets the badge", async () => {
    const { run, shown, nav } = boot();
    await run("push", pushOf({ title: "P-1", tag: "question:P-1:x:1", url: "/m/#/inbox/question:P-1:x:1", badge: 3 }));
    expect(shown[0].title).toBe("P-1");
    expect(shown[0].opts.tag).toBe("question:P-1:x:1");
    expect(shown[0].opts.data.url).toBe("/m/#/inbox/question%3AP-1%3Ax%3A1");
    expect(nav.setAppBadge).toHaveBeenCalledWith(3);
  });

  it("clears the badge at zero and tolerates a push without data", async () => {
    const { run, shown, nav } = boot();
    await run("push", pushOf({ title: "t", url: "/m/#/inbox/a", badge: 0 }));
    expect(nav.clearAppBadge).toHaveBeenCalled();
    await run("push", {});
    expect(shown[1].title).toBe("Delilah");
    expect(shown[1].opts.data.url).toBe("/m/#/inbox");
  });

  it("does not double-encode an id the daemon already escaped, and keeps '/' safe", async () => {
    const { run, shown } = boot();
    await run("push", pushOf({ title: "t", url: "/m/#/inbox/a%3Ab" }));
    await run("push", pushOf({ title: "t", url: "/m/#/inbox/a/b:c" }));
    expect(shown[0].opts.data.url).toBe("/m/#/inbox/a%3Ab");
    expect(shown[1].opts.data.url).toBe("/m/#/inbox/a%2Fb%3Ac");
  });

  it("a tap navigates and focuses an open window, or opens one", async () => {
    const { run, clients } = boot();
    const close = vi.fn();
    const notification = { close, data: { url: "/m/#/inbox/a%3Ab" } };
    await run("notificationclick", { notification });
    expect(close).toHaveBeenCalled();
    expect(clients.openWindow).toHaveBeenCalledWith("/m/#/inbox/a%3Ab");
    const win = { url: "https://mac.tail.ts.net/m/", navigate: vi.fn(async () => win), focus: vi.fn(async () => win) };
    clients.list.push(win);
    await run("notificationclick", { notification });
    expect(win.navigate).toHaveBeenCalledWith("/m/#/inbox/a%3Ab");
    expect(win.focus).toHaveBeenCalled();
    expect(clients.openWindow).toHaveBeenCalledTimes(1);
  });
});
