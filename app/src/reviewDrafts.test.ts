// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { draftKey, toSendable, useReviewDrafts } from "./reviewDrafts";

beforeEach(() => localStorage.clear());

const c = { file: "a.ts", line: 3, side: "add" as const, text: "why?" };

describe("useReviewDrafts", () => {
  it("adds and removes drafts and keeps them under the task's key", () => {
    const { result } = renderHook(() => useReviewDrafts("K-1"));
    act(() => result.current.add(c));
    act(() => result.current.add({ ...c, line: 4, text: "and this?" }));
    expect(result.current.drafts).toHaveLength(2);
    const stored = JSON.parse(localStorage.getItem("delilah.review-drafts.K-1")!);
    expect(stored.map((d: { text: string }) => d.text)).toEqual(["why?", "and this?"]);
    expect(stored[0]).toMatchObject({ file: "a.ts", line: 3, side: "add" });
    expect(stored[0].id).toBeTruthy();
    expect(stored[0].created_at).toBeTruthy();
    act(() => result.current.remove(result.current.drafts[0].id));
    expect(result.current.drafts.map((d) => d.text)).toEqual(["and this?"]);
    act(() => result.current.clear());
    expect(result.current.drafts).toEqual([]);
    expect(localStorage.getItem(draftKey("K-1"))).toBeNull();
  });

  it("reads what a reload left and keeps tasks apart", () => {
    const first = renderHook(() => useReviewDrafts("K-1"));
    act(() => first.result.current.add(c));
    first.unmount();
    expect(renderHook(() => useReviewDrafts("K-1")).result.current.drafts).toHaveLength(1);
    expect(renderHook(() => useReviewDrafts("K-2")).result.current.drafts).toHaveLength(0);
  });

  it("mirrors a change made by another window (storage event)", () => {
    const { result } = renderHook(() => useReviewDrafts("K-1"));
    const value = JSON.stringify([{ id: "x", ...c, created_at: "2026-01-01T00:00:00Z" }]);
    act(() => {
      localStorage.setItem(draftKey("K-1"), value);
      window.dispatchEvent(new StorageEvent("storage", { key: draftKey("K-1"), newValue: value }));
    });
    expect(result.current.drafts.map((d) => d.id)).toEqual(["x"]);
  });

  it("marks a draft stale when its file or line is gone", () => {
    const { result } = renderHook(() => useReviewDrafts("K-1", (d) => d.line !== 3));
    act(() => result.current.add(c));
    act(() => result.current.add({ ...c, line: 9 }));
    expect(result.current.drafts.map((d) => d.stale)).toEqual([true, false]);
  });

  it("survives corrupt storage", () => {
    localStorage.setItem(draftKey("K-1"), "{nope");
    expect(renderHook(() => useReviewDrafts("K-1")).result.current.drafts).toEqual([]);
  });
});

describe("toSendable", () => {
  it("keeps the daemon sides add/del/ctx", () => {
    const d = (side: "add" | "del" | "ctx") => ({ id: "i", file: "f", line: 2, side, text: "t", created_at: "", stale: false });
    expect(toSendable([d("add"), d("del"), d("ctx")]).map((x) => x.side)).toEqual(["add", "del", "ctx"]);
    expect(toSendable([d("del")])[0]).toEqual({ file: "f", line: 2, side: "del", text: "t" });
  });
});
