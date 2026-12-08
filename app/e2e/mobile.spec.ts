// Smoke test of the phone UI (spec 018): pair a phone, answer a fake ask, and the card leaves
// «Waiting». Run it like the other specs: `npx playwright test e2e/mobile.spec.ts` (needs
// `cargo build -p delilah-daemon -p delilah-e2e -p delilah-cli` first, see docs/development.md).
//
// The isolated e2e daemon does not serve the built `/m` bundle (e2e-env starts it with a clean
// environment), so the phone UI is loaded from Vite as the source page `/mobile.html` (the build emits it as `index.html`) and its same-origin
// `/api` calls and event socket are forwarded to the daemon below. The requests are local, so this checks pairing, the inbox and the answer, not the
// remote/Tailscale rules (those are in the daemon's tests and in the quickstart).
import { expect, test } from "./fixtures";

test.use({ locale: "en-GB", viewport: { width: 390, height: 844 } });

test("pair a phone, answer a fake ask, the card leaves Waiting", async ({ page, api, env, project, scenario }) => {
  const putMobile = (body: object) =>
    fetch(`${env.api}/api/v1/mobile`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  scenario("mobile-ask", {
    steps: [
      { ask: { question: "Which colour?", header: "Colour", options: ["red", "blue"] } },
      { sleep_ms: 3000 },
      { stop: "done" },
    ],
  });
  const p = await project("repo");
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const res = await fetch(env.api + new URL(req.url()).pathname + new URL(req.url()).search, {
      method: req.method(),
      headers: req.headers(),
      body: req.postDataBuffer() ? new Uint8Array(req.postDataBuffer()!) : undefined,
    });
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
  });
  await page.routeWebSocket("**/api/**", (ws) => {
    const url = new URL(ws.url());
    const server = new WebSocket(env.api.replace(/^http/, "ws") + url.pathname + url.search, ["delilah.v1"]);
    const queued: (string | Uint8Array)[] = [];
    server.onopen = () => queued.splice(0).forEach((m) => server.send(m as string));
    server.onmessage = (e) => ws.send(typeof e.data === "string" ? e.data : Buffer.from(e.data as ArrayBuffer));
    server.onclose = () => ws.close();
    ws.onMessage((m) => (server.readyState === WebSocket.OPEN ? server.send(m as string) : queued.push(m)));
    ws.onClose(() => server.close());
  });
  await putMobile({ enabled: true, tailnet_host: "mac.example.ts.net" });
  try {
    const pairing = await api.post<{ code: string }>("/api/v1/devices/pairing");

    await page.goto("/mobile.html");
    await page.getByLabel("Code").fill(pairing.code);
    await page.getByLabel("Phone name").fill("e2e phone");
    await page.getByRole("button", { name: "Pair", exact: true }).click();

    const waiting = page.getByRole("button", { name: /^Waiting/ });
    await expect(waiting).toBeVisible();

    await api.post("/api/v1/runs", {
      key: "",
      title: `Mobile ask ${Date.now()}`,
      project: p.name,
      submodules: [],
      free: true,
      in_checkout: false,
      prompt: "Ask [fake:mobile-ask]",
    });

    const card = page.locator("article.m-card", { hasText: "Which colour?" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    // The e2e daemon is shared: other specs leave their own items in Waiting.
    const before = Number(/\((\d+)\)/.exec((await waiting.textContent()) ?? "")?.[1]);
    expect(before).toBeGreaterThan(0);
    await card.getByRole("button", { name: "blue" }).click();

    await expect(card).toHaveCount(0);
    await expect(waiting).toContainText(`(${before - 1})`);
  } finally {
    await putMobile({ enabled: false, tailnet_host: null }).catch(() => {});
  }
});
