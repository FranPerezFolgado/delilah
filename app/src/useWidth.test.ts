// @vitest-environment jsdom
import { createElement, useRef } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BREAKPOINTS, COMPACT_MAIN, FILTERS_COLLAPSE_BELOW, OVERLAYS_BELOW, RAIL_BELOW, query, useBreakpoints, useContainerWidth } from "./useWidth";

let listeners: Array<() => void> = [];
let width = 1400;
beforeEach(() => {
  listeners = [];
  width = 1400;
  window.matchMedia = ((q: string) => {
    const max = Number(/max-width:\s*(\d+)/.exec(q)?.[1]);
    return {
      get matches() { return width <= max; },
      media: q,
      addEventListener: (_: string, cb: () => void) => listeners.push(cb),
      removeEventListener: (_: string, cb: () => void) => { listeners = listeners.filter((l) => l !== cb); },
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
});
afterEach(cleanup);

function Bp({ out }: { out: { v?: ReturnType<typeof useBreakpoints> } }) {
  out.v = useBreakpoints();
  return null;
}

describe("useBreakpoints", () => {
  it("rail < 1300 and overlays < 1200", () => {
    const out: { v?: ReturnType<typeof useBreakpoints> } = {};
    render(createElement(Bp, { out }));
    expect(out.v).toEqual({ rail: false, overlays: false });
    act(() => { width = 1250; listeners.forEach((l) => l()); });
    expect(out.v).toEqual({ rail: true, overlays: false });
    act(() => { width = 1100; listeners.forEach((l) => l()); });
    expect(out.v).toEqual({ rail: true, overlays: true });
  });
});

describe("BREAKPOINTS", () => {
  it("keeps the values and the legacy exports in sync", () => {
    expect(BREAKPOINTS).toEqual({ RAIL_BELOW: 1300, OVERLAYS_BELOW: 1200, FILTERS_COLLAPSE_BELOW: 1024, COMPACT_MAIN: 960 });
    expect([RAIL_BELOW, OVERLAYS_BELOW, FILTERS_COLLAPSE_BELOW, COMPACT_MAIN]).toEqual([1300, 1200, 1024, 960]);
  });
  it.each([
    [1299, 1300, true], [1300, 1300, false],
    [1199, 1200, true], [1200, 1200, false],
    [1023, 1024, true], [1024, 1024, false],
  ])("width %i against below %i matches=%s", (w, below, expected) => {
    width = w;
    expect(window.matchMedia(query(below)).matches).toBe(expected);
  });
  it("main width 960 is compact (inclusive), 961 is not", () => {
    expect(960 <= COMPACT_MAIN).toBe(true);
    expect(961 <= COMPACT_MAIN).toBe(false);
  });
});

describe("useContainerWidth", () => {
  it("follows the element through a ResizeObserver", () => {
    let fire: (w: number) => void = () => {};
    const disconnect = vi.fn();
    class RO {
      constructor(cb: ResizeObserverCallback) {
        fire = (w) => cb([{ contentRect: { width: w } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      observe() {}
      unobserve() {}
      disconnect = disconnect;
    }
    vi.stubGlobal("ResizeObserver", RO);
    const out: { w?: number; compact?: boolean } = {};
    function C() {
      const ref = useRef<HTMLDivElement>(null);
      const w = useContainerWidth(ref);
      out.w = w;
      out.compact = w <= COMPACT_MAIN;
      return createElement("div", { ref });
    }
    const r = render(createElement(C));
    act(() => fire(1000));
    expect(out.compact).toBe(false);
    act(() => fire(960));
    expect(out.w).toBe(960);
    expect(out.compact).toBe(true);
    r.unmount();
    expect(disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
