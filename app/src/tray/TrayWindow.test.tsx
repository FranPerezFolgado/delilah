// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { TrayWindow } from "./TrayWindow";

const live = vi.hoisted(() => ({ handlers: [] as (() => void)[] }));
vi.mock("../live", () => ({
  on: (_: string, f: () => void) => (live.handlers.push(f), () => {}),
  connect: (online: (v: boolean) => void) => {
    online(false);
    live.handlers.forEach((f) => f());
    return () => {};
  },
}));
vi.mock("../trayPanel", () => ({
  MAX_LINES: 5,
  trayPanel: () => ({
    headline: "",
    cards: [],
    waiting: [{ id: "i1", kind: "waiting", task: "PROJ-1" }],
    working: [{ key: "PROJ-2", title: "b", status: { type: "running" }, workflow: "feature", phase: null }],
    paused: [{ key: "PROJ-3", title: "c", status: { type: "paused-by-limit", resume_at: "2026-01-01T10:00:00Z" } }],
  }),
}));
vi.mock("../api", async (orig) => ({
  ...(await orig<typeof import("../api")>()),
  api: new Proxy({}, { get: () => () => new Promise(() => {}) }),
}));

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  live.handlers.length = 0;
});

it("names each line's dot, with the shape of its tone", async () => {
  const { getByRole } = render(<TrayWindow />);
  await waitFor(() => expect(getByRole("img", { name: "Te espera" })).toBeTruthy());
  for (const [name, tone] of [["Te espera", "wait"], ["Trabajando", "run"], ["En pausa", "pause"]]) {
    expect(getByRole("img", { name }).className).toBe(`sdot tp-dot ${tone}`);
  }
});

it("shows the lost daemon as an error shape beside its text", () => {
  const { container } = render(<TrayWindow />);
  expect(container.querySelector(".tp-status .sdot.err")?.getAttribute("aria-hidden")).toBe("true");
});
