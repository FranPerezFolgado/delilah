// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerCommand, resetCommands, useCommands } from "./commands";

beforeEach(() => resetCommands());

describe("commands registry", () => {
  it("registerCommand returns an unregister function", () => {
    const { result } = renderHook(() => useCommands());
    let off = () => {};
    act(() => {
      off = registerCommand({ id: "a", label: "A", run: vi.fn() });
    });
    expect(result.current.map((c) => c.id)).toEqual(["a"]);
    act(() => off());
    expect(result.current).toEqual([]);
  });

  it("a duplicate id replaces the earlier command", () => {
    const { result } = renderHook(() => useCommands());
    act(() => {
      registerCommand({ id: "a", label: "First", run: vi.fn() });
      registerCommand({ id: "a", label: "Second", run: vi.fn() });
    });
    expect(result.current).toHaveLength(1);
    expect(result.current[0].label).toBe("Second");
  });

  it("an old unregister does not remove the replacement", () => {
    const { result } = renderHook(() => useCommands());
    let off1 = () => {};
    act(() => {
      off1 = registerCommand({ id: "a", label: "First", run: vi.fn() });
      registerCommand({ id: "a", label: "Second", run: vi.fn() });
    });
    act(() => off1());
    expect(result.current.map((c) => c.label)).toEqual(["Second"]);
  });

  it("useCommands re-renders on change and has a stable snapshot otherwise", () => {
    let renders = 0;
    const { result, rerender } = renderHook(() => {
      renders++;
      return useCommands();
    });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    const before = renders;
    act(() => {
      registerCommand({ id: "b", label: "B", run: vi.fn() });
    });
    expect(renders).toBeGreaterThan(before);
    expect(result.current).not.toBe(first);
  });
});
