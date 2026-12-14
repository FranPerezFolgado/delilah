// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { SplitPane, SPLIT_RATIO_KEY } from "./SplitPane";

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

/** A container of `w` px: the ResizeObserver reports it and clientWidth returns it. */
function sized(w: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      cb: (e: unknown[]) => void;
      constructor(cb: (e: unknown[]) => void) {
        this.cb = cb;
      }
      observe() {
        this.cb([{ contentRect: { width: w } }]);
      }
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => w });
}

const panes = (
  <>
    <div data-testid="chat" className="split-left" />
    <div data-testid="term" className="split-right" />
  </>
);

it("is only a layout wrapper: the children keep their node and parent when it turns on", () => {
  sized(1100);
  const { rerender, getByTestId } = render(<SplitPane active={false}>{panes}</SplitPane>);
  const chat = getByTestId("chat");
  const parent = chat.parentElement;
  expect(screen.queryByRole("separator")).toBeNull();
  rerender(<SplitPane active>{panes}</SplitPane>);
  expect(getByTestId("chat")).toBe(chat);
  expect(chat.parentElement).toBe(parent);
  expect(screen.getByRole("separator")).toBeTruthy();
});

it("starts at 50 % with the 25-75 % limits and each pane at least 360 px at 1100 px", () => {
  sized(1100);
  render(<SplitPane active>{panes}</SplitPane>);
  const sep = screen.getByRole("separator");
  expect(sep.getAttribute("aria-valuenow")).toBe("550");
  const min = Number(sep.getAttribute("aria-valuemin"));
  const max = Number(sep.getAttribute("aria-valuemax"));
  expect(min).toBeGreaterThanOrEqual(360);
  expect(1100 - max).toBeGreaterThanOrEqual(360);
});

it("at a wide container the limits are 25 % and 75 %", () => {
  sized(2000);
  render(<SplitPane active>{panes}</SplitPane>);
  const sep = screen.getByRole("separator");
  expect(sep.getAttribute("aria-valuemin")).toBe("500");
  expect(sep.getAttribute("aria-valuemax")).toBe("1500");
});

it("remembers the ratio in delilah.split-ratio and restores it", () => {
  sized(2000);
  const { unmount } = render(<SplitPane active>{panes}</SplitPane>);
  const sep = screen.getByRole("separator");
  fireEvent.keyDown(sep, { key: "End" });
  expect(localStorage.getItem(SPLIT_RATIO_KEY)).toBe("75");
  expect(SPLIT_RATIO_KEY).toBe("delilah.split-ratio");
  unmount();
  render(<SplitPane active>{panes}</SplitPane>);
  expect(screen.getByRole("separator").getAttribute("aria-valuenow")).toBe("1500");
});

it("resizes from the keyboard and goes back to 50 % on double click", () => {
  sized(2000);
  render(<SplitPane active>{panes}</SplitPane>);
  const sep = screen.getByRole("separator");
  fireEvent.keyDown(sep, { key: "ArrowRight", shiftKey: true });
  expect(sep.getAttribute("aria-valuenow")).toBe("1048");
  fireEvent.doubleClick(sep);
  expect(sep.getAttribute("aria-valuenow")).toBe("1000");
  expect(localStorage.getItem(SPLIT_RATIO_KEY)).toBe("50");
});

it("ignores a stored ratio out of range", () => {
  sized(2000);
  localStorage.setItem(SPLIT_RATIO_KEY, "90");
  render(<SplitPane active>{panes}</SplitPane>);
  expect(screen.getByRole("separator").getAttribute("aria-valuenow")).toBe("1000");
});
