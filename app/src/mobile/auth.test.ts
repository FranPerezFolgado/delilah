// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, configureApi } from "../api";
import { clearToken, getToken, initAuth, setToken, takePairSecret } from "./auth";

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  configureApi({ baseUrl: "http://127.0.0.1:7420", authHeaders: () => ({}), onUnauthorized: null });
});

describe("token storage", () => {
  it("stores and clears the token", () => {
    expect(getToken()).toBeNull();
    setToken("dlh_a");
    expect(getToken()).toBe("dlh_a");
    clearToken();
    expect(getToken()).toBeNull();
  });

  it("tells the service worker to drop its cached API answers", () => {
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    clearToken();
    expect(postMessage).toHaveBeenCalledWith({ type: "clear-api-cache" });
  });

  it("survives blocked storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(getToken()).toBeNull();
    expect(() => setToken("x")).not.toThrow();
    expect(() => clearToken()).not.toThrow();
  });
});

describe("takePairSecret", () => {
  it("reads the secret and clears it from the URL", () => {
    window.location.hash = "#pair=abc_DEF-1";
    expect(takePairSecret()).toBe("abc_DEF-1");
    expect(window.location.hash).toBe("#/pair");
    expect(takePairSecret()).toBeNull();
  });

  it("ignores other fragments", () => {
    window.location.hash = "#/inbox";
    expect(takePairSecret()).toBeNull();
    expect(window.location.hash).toBe("#/inbox");
  });
});

describe("initAuth", () => {
  it("sends the bearer token on the same origin", async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => new Response("[]"));
    vi.stubGlobal("fetch", f);
    initAuth();
    setToken("dlh_t");
    await api.tasks();
    expect(f.mock.calls[0][0]).toBe("/api/v1/tasks");
    expect(f.mock.calls[0][1]?.headers).toEqual({ Authorization: "Bearer dlh_t" });
  });

  it("a 401 clears the token and goes to #/pair", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    initAuth();
    setToken("dlh_t");
    window.location.hash = "#/tasks";
    await api.tasks().catch(() => {});
    expect(getToken()).toBeNull();
    expect(window.location.hash).toBe("#/pair");
  });
});
