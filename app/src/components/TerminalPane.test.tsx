// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { setLanguage } from "../i18n";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const terms: { options: { theme?: { background?: string } } }[] = [];

vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    options: { theme?: { background?: string } };
    cols = 80;
    rows = 24;
    constructor(o: { theme?: { background?: string } }) {
      this.options = { ...o };
      terms.push(this);
    }
    loadAddon() {}
    open() {}
    write() {}
    resize() {}
    focus() {}
    dispose() {}
    attachCustomKeyEventHandler() {}
    onData() {
      return { dispose() {} };
    }
  },
}));
const fits = vi.hoisted(() => ({ propose: vi.fn() }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { proposeDimensions() { return fits.propose(); } } }));
vi.mock("@xterm/addon-webgl", () => ({ WebglAddon: class {} }));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("../api", () => ({ terminalUrl: () => "ws://test" }));

import { TerminalPane } from "./TerminalPane";
import { setTheme } from "../theme";

class FakeWS {
  static OPEN = 1;
  static all: FakeWS[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeWS.all.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {}
}

beforeAll(() => setLanguage("es"));

afterEach(() => {
  cleanup();
  FakeWS.all = [];
  fits.propose.mockReset();
  setTheme("auto");
  localStorage.clear();
  terms.length = 0;
  vi.unstubAllGlobals();
});

it("re-reads the terminal colours when the theme changes, and stops after unmount", () => {
  vi.stubGlobal("WebSocket", FakeWS);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const root = document.documentElement;
  root.style.setProperty("--term-bg", "#111111");
  const { unmount } = render(<TerminalPane sessionId="s" kind="claude" focused={false} />);
  expect(terms[0].options.theme?.background).toBe("#111111");
  root.style.setProperty("--term-bg", "#eeeeee");
  setTheme("light");
  expect(terms[0].options.theme?.background).toBe("#eeeeee");
  unmount();
  root.style.setProperty("--term-bg", "#222222");
  setTheme("dark");
  expect(terms[0].options.theme?.background).toBe("#eeeeee");
  root.style.removeProperty("--term-bg");
});

const noRO = () => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });

it("shows a connecting state until the channel opens, then drops it", () => {
  vi.stubGlobal("WebSocket", FakeWS);
  noRO();
  render(<TerminalPane sessionId="s" kind="claude" focused={false} />);
  expect(screen.getByRole("status").textContent).toContain("Conectando");
  act(() => {
    FakeWS.all[0].readyState = 1;
    FakeWS.all[0].onopen?.();
  });
  expect(screen.queryByRole("status")).toBeNull();
});

it("shows an error with Reintentar when the channel fails, and Reintentar calls onRetry", () => {
  vi.stubGlobal("WebSocket", FakeWS);
  noRO();
  const retry = vi.fn();
  render(<TerminalPane sessionId="s" kind="claude" focused={false} onRetry={retry} />);
  act(() => FakeWS.all[0].onerror?.());
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(retry).toHaveBeenCalledTimes(1);
});

it("reconnects by itself on Reintentar when no onRetry is given", () => {
  vi.stubGlobal("WebSocket", FakeWS);
  noRO();
  render(<TerminalPane sessionId="s" kind="claude" focused={false} />);
  act(() => FakeWS.all[0].onerror?.());
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(FakeWS.all.length).toBe(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("offers Ver logs only when onOpenLogs is passed", () => {
  vi.stubGlobal("WebSocket", FakeWS);
  noRO();
  const logs = vi.fn();
  const { rerender } = render(<TerminalPane sessionId="s" kind="claude" focused={false} />);
  act(() => FakeWS.all[0].onerror?.());
  expect(screen.queryByRole("button", { name: "Ver logs" })).toBeNull();
  rerender(<TerminalPane sessionId="s" kind="claude" focused={false} onOpenLogs={logs} />);
  fireEvent.click(screen.getByRole("button", { name: "Ver logs" }));
  expect(logs).toHaveBeenCalled();
});

it("refits when its container is resized, once the size settles", () => {
  vi.useFakeTimers();
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal("WebSocket", FakeWS);
  let fire = () => {};
  vi.stubGlobal("ResizeObserver", class { constructor(cb: () => void) { fire = cb; } observe() {} disconnect() {} });
  fits.propose.mockReturnValue({ cols: 100, rows: 30 });
  render(<TerminalPane sessionId="s" kind="claude" focused />);
  act(() => {
    FakeWS.all[0].readyState = 1;
    FakeWS.all[0].onopen?.();
  });
  FakeWS.all[0].sent.length = 0;
  act(() => {
    fire();
    vi.advanceTimersByTime(200);
  });
  expect(FakeWS.all[0].sent).toContain(JSON.stringify({ type: "resize", cols: 100, rows: 30 }));
  vi.useRealTimers();
});

it("paints the theme terminal background on its container (and so its padding)", () => {
  vi.stubGlobal("WebSocket", FakeWS);
  noRO();
  const { container } = render(<TerminalPane sessionId="s" kind="claude" focused={false} />);
  const css = readFileSync("src/components/TerminalPane.css", "utf8");
  expect(container.querySelector(".pane-term")).not.toBeNull();
  expect(css).toMatch(/\.pane-term\s*\{[^}]*background:\s*var\(--term-bg\)/);
  expect(css).toMatch(/\.pane-term \.xterm[^{]*\{[^}]*padding/);
});
