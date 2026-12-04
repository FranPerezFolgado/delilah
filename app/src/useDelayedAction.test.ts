// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { CANCEL_WINDOW_MS, useDelayedActions } from "./useDelayedAction";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useDelayedActions", () => {
  it("runs the action only after the 5 s window, counting down", () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useDelayedActions());
    act(() => result.current.start("a", "Permitir", run));
    expect(CANCEL_WINDOW_MS).toBe(5000);
    expect(result.current.pending.a).toEqual({ label: "Permitir", remaining: 5 });
    act(() => void vi.advanceTimersByTime(2100));
    expect(result.current.pending.a.remaining).toBe(3);
    expect(run).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(3000));
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.current.pending.a).toBeUndefined();
  });

  it("cancel sends nothing", () => {
    const run = vi.fn();
    const { result } = renderHook(() => useDelayedActions());
    act(() => result.current.start("a", "x", run));
    act(() => result.current.cancel("a"));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(run).not.toHaveBeenCalled();
    expect(result.current.pending.a).toBeUndefined();
  });

  it("keeps one window per key and ignores a second start for the same key", () => {
    const a = vi.fn();
    const b = vi.fn();
    const { result } = renderHook(() => useDelayedActions());
    act(() => {
      result.current.start("a", "x", a);
      result.current.start("a", "x", a);
      result.current.start("b", "y", b);
    });
    act(() => void vi.advanceTimersByTime(5000));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("reports a failed action through onError", async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useDelayedActions(onError));
    act(() => result.current.start("a", "x", () => Promise.reject(new Error("boom"))));
    await act(async () => void vi.advanceTimersByTime(5000));
    expect(onError).toHaveBeenCalledWith("a", "boom");
  });

  it("cancels what is pending when the owner unmounts, and never sends it", () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useDelayedActions());
    act(() => result.current.start("a", "x", run));
    unmount();
    expect(run).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(CANCEL_WINDOW_MS + 1000));
    expect(run).not.toHaveBeenCalled();
  });
});
