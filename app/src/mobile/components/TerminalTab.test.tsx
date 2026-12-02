// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { configureApi, resetApi } from "../../api";
import { setLanguage } from "../../i18n";

const term = vi.hoisted(() => ({
  opts: null as Record<string, unknown> | null,
  write: vi.fn(),
  resize: vi.fn(),
  onData: vi.fn(),
  attachCustomKeyEventHandler: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    options = {};
    constructor(o: Record<string, unknown>) {
      term.opts = o;
    }
    open() {}
    write = term.write;
    resize = term.resize;
    onData = term.onData;
    attachCustomKeyEventHandler = term.attachCustomKeyEventHandler;
    dispose = term.dispose;
  },
}));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));

import TerminalTab from "./TerminalTab";

class FakeSocket {
  static last: FakeSocket;
  binaryType = "";
  readyState = 1;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  close = vi.fn();
  constructor(
    public url: string,
    public protocols?: string[],
  ) {
    FakeSocket.last = this;
  }
  send(d: unknown) {
    this.sent.push(d);
  }
}

beforeEach(() => {
  setLanguage("en");
  vi.stubGlobal("WebSocket", Object.assign(FakeSocket, { OPEN: 1 }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  configureApi({ baseUrl: "", authHeaders: () => ({ Authorization: "Bearer dlh_x" }) });
});
afterEach(() => {
  cleanup();
  resetApi();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("TerminalTab", () => {
  it("opens the terminal socket with the token subprotocol", () => {
    render(<TerminalTab sessionId="s1" />);
    expect(FakeSocket.last.url).toContain("/api/v1/sessions/s1/terminal");
    expect(FakeSocket.last.protocols).toEqual(["delilah.v1", "dlh_x"]);
  });

  it("is read-only: no stdin, no input handler, nothing is ever sent (no resize)", () => {
    render(<TerminalTab sessionId="s1" />);
    expect(term.opts?.disableStdin).toBe(true);
    expect(term.onData).not.toHaveBeenCalled();
    const ws = FakeSocket.last;
    ws.onopen?.();
    ws.onmessage?.({ data: JSON.stringify({ type: "size", cols: 100, rows: 30 }) });
    ws.onmessage?.({ data: new ArrayBuffer(2) });
    expect(ws.sent).toEqual([]);
    // It draws at the size the Mac announces instead of claiming its own.
    expect(term.resize).toHaveBeenCalledWith(100, 30);
  });

  it("closes the socket on unmount", () => {
    const { unmount } = render(<TerminalTab sessionId="s1" />);
    const ws = FakeSocket.last;
    unmount();
    expect(ws.close).toHaveBeenCalled();
  });
});
