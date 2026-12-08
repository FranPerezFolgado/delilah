// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLive, HIDDEN_RESYNC_MS, type Live, type LiveState } from "./live";

class FakeWs {
  static all: FakeWs[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  closed = false;
  constructor(readonly url: string, readonly protocols: string[]) {
    FakeWs.all.push(this);
  }
  close() {
    this.closed = true;
  }
}

let clock = 1000;
let lives: Live[] = [];
const make = (extra: Partial<Parameters<typeof createLive>[0]> = {}) => {
  const l = createLive({
    token: () => "dlh_tok",
    now: () => clock,
    url: "ws://phone/api/v1/events",
    socket: (u, p) => new FakeWs(u, p) as unknown as WebSocket,
    ...extra,
  });
  lives.push(l);
  return l;
};
const last = () => FakeWs.all[FakeWs.all.length - 1];
const visibility = (v: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: v, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  FakeWs.all = [];
  clock = 1000;
});
afterEach(() => {
  lives.forEach((l) => l.stop());
  lives = [];
  vi.useRealTimers();
});

describe("createLive", () => {
  it("connects with the delilah.v1 subprotocol and the token, and is connected once open", () => {
    const l = make();
    expect(last().protocols).toEqual(["delilah.v1", "dlh_tok"]);
    expect(l.state()).toEqual({ kind: "stale", lastSeen: null });
    last().onopen!();
    expect(l.state()).toEqual({ kind: "connected" });
  });

  it("does not open a socket without a token", () => {
    make({ token: () => null });
    expect(FakeWs.all).toHaveLength(0);
  });

  it("passes event types on, and a resync after connecting", () => {
    const l = make();
    const seen: string[] = [];
    l.onEvent((t) => seen.push(t));
    last().onopen!();
    last().onmessage!({ data: JSON.stringify({ type: "inbox" }) });
    last().onmessage!({ data: "garbage" });
    expect(seen).toEqual(["resync", "inbox"]);
  });

  it("goes stale with the last seen time on close and reconnects with growing backoff", () => {
    const l = make();
    const states: LiveState[] = [];
    l.onState((s) => states.push(s));
    last().onopen!();
    clock = 5000;
    last().onclose!();
    expect(l.state()).toEqual({ kind: "stale", lastSeen: 1000 });
    vi.advanceTimersByTime(499);
    expect(FakeWs.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWs.all).toHaveLength(2);
    last().onclose!();
    vi.advanceTimersByTime(999);
    expect(FakeWs.all).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWs.all).toHaveLength(3);
  });

  it("a short absence keeps the connection", () => {
    const l = make();
    last().onopen!();
    visibility("hidden");
    clock += HIDDEN_RESYNC_MS - 1;
    visibility("visible");
    expect(l.state().kind).toBe("connected");
    expect(FakeWs.all).toHaveLength(1);
  });

  it("after >= 10 min hidden it refetches before enabling actions", async () => {
    let release!: () => void;
    const refetch = vi.fn(() => new Promise<void>((r) => (release = r)));
    const l = make({ refetch });
    FakeWs.all[0].onopen!();
    visibility("hidden");
    clock += HIDDEN_RESYNC_MS;
    visibility("visible");
    expect(FakeWs.all[0].closed).toBe(true);
    expect(l.state().kind).toBe("stale");
    expect(FakeWs.all).toHaveLength(2);
    last().onopen!();
    expect(refetch).toHaveBeenCalledOnce();
    expect(l.state().kind).toBe("stale"); // still fetching
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(l.state()).toEqual({ kind: "connected" });
  });

  it("stop closes the socket and stops reconnecting", () => {
    const l = make();
    last().onopen!();
    l.stop();
    expect(last().closed).toBe(true);
    last().onclose!();
    vi.advanceTimersByTime(10000);
    expect(FakeWs.all).toHaveLength(1);
  });
});
