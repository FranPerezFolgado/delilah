// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError, api } from "../../api";
import { setLanguage } from "../../i18n";
import { Notices } from "./Notices";

const sub = { endpoint: "https://push.example/x", toJSON: () => ({ endpoint: "https://push.example/x", keys: { p256dh: "P", auth: "A" } }), unsubscribe: vi.fn(async () => true) };
let current: typeof sub | null;
const pushManager = {
  getSubscription: vi.fn(async () => current),
  subscribe: vi.fn(async () => (current = sub)),
};

function support(permission: NotificationPermission, requested: NotificationPermission = "granted") {
  vi.stubGlobal("Notification", Object.assign(vi.fn(), { permission, requestPermission: vi.fn(async () => requested) }));
  vi.stubGlobal("PushManager", function () {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager }) } });
}

beforeEach(() => {
  setLanguage("en");
  localStorage.clear();
  current = null;
  sub.unsubscribe.mockClear();
  pushManager.subscribe.mockClear();
  vi.spyOn(api, "pushVapid").mockResolvedValue({ public_key: "BAUQ" });
  vi.spyOn(api, "putPushSubscription").mockResolvedValue(null);
  vi.spyOn(api, "deletePushSubscription").mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Notices", () => {
  it("asks for permission, subscribes and sends the subscription with all kinds on", async () => {
    support("default");
    render(<Notices />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on notices" }));
    await waitFor(() => expect(api.putPushSubscription).toHaveBeenCalled());
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(api.putPushSubscription).toHaveBeenCalledWith({
      endpoint: "https://push.example/x",
      keys: { p256dh: "P", auth: "A" },
      kinds: { permission: true, question: true, plan: true, done: true, failed: true },
      quiet_from: null,
      quiet_to: null,
    });
  });

  it("says so when the permission is denied or push is unsupported", async () => {
    support("denied");
    render(<Notices />);
    expect(await screen.findByText(/blocked/i)).toBeTruthy();
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: undefined });
    render(<Notices />);
    expect(await screen.findByText(/doesn't support/i)).toBeTruthy();
  });

  it("a toggle and the quiet hours are saved to the daemon", async () => {
    support("granted");
    current = sub;
    render(<Notices />);
    const done = await screen.findByRole("checkbox", { name: "Finished" });
    fireEvent.click(done);
    await waitFor(() => expect(api.putPushSubscription).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.putPushSubscription).mock.calls[0][0].kinds.done).toBe(false);
    fireEvent.change(screen.getByLabelText("Quiet from"), { target: { value: "22:00" } });
    fireEvent.change(screen.getByLabelText("Quiet until"), { target: { value: "07:00" } });
    await waitFor(() => expect(api.putPushSubscription).toHaveBeenCalledTimes(3));
    const last = vi.mocked(api.putPushSubscription).mock.calls[2][0];
    expect([last.quiet_from, last.quiet_to, last.kinds.done]).toEqual(["22:00", "07:00", false]);
  });

  it("the test push is sent, and a 409 asks to turn notices on", async () => {
    support("granted");
    current = sub;
    const test = vi.spyOn(api, "pushTest").mockResolvedValue(null);
    render(<Notices />);
    fireEvent.click(await screen.findByRole("button", { name: "Send a test" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/sent/i));
    test.mockRejectedValue(new ApiError("none", 409));
    fireEvent.click(screen.getByRole("button", { name: "Send a test" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/turn on/i));
  });

  it("turning off removes the subscription", async () => {
    support("granted");
    current = sub;
    render(<Notices />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off notices" }));
    await waitFor(() => expect(api.deletePushSubscription).toHaveBeenCalled());
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});
