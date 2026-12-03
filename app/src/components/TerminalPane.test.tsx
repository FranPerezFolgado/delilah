// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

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
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { proposeDimensions() { return undefined; } } }));
vi.mock("@xterm/addon-webgl", () => ({ WebglAddon: class {} }));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("../api", () => ({ terminalUrl: () => "ws://test" }));

import { TerminalPane } from "./TerminalPane";
import { setTheme } from "../theme";

class FakeWS {
  static OPEN = 1;
  readyState = 0;
  close() {}
}

afterEach(() => {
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
