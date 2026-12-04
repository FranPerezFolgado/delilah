// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { api } from "../api";
import type { DraftView } from "../reviewDrafts";
import { CommentBox, DraftCard, ReviewBar } from "./ReviewBar";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const d = (id: string, over: Partial<DraftView> = {}): DraftView => ({
  id, file: "a.ts", line: 3, side: "add", text: "why?", created_at: "", stale: false, ...over,
});

describe("ReviewBar", () => {
  it("counts the drafts or says there are none", () => {
    const { getByText, rerender, getByRole } = render(<ReviewBar taskKey="K-1" drafts={[]} onSent={() => {}} />);
    getByText("No comments");
    expect((getByRole("button", { name: "Send to the agent" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<ReviewBar taskKey="K-1" drafts={[d("1"), d("2")]} onSent={() => {}} />);
    getByText("2 unsent comments");
    rerender(<ReviewBar taskKey="K-1" drafts={[d("1")]} onSent={() => {}} />);
    getByText("1 unsent comment");
  });

  it("sends all drafts in one request and clears on success", async () => {
    const send = vi.spyOn(api, "sendReviewComments").mockResolvedValue(null);
    const onSent = vi.fn();
    const { getByRole } = render(
      <ReviewBar taskKey="K-1" drafts={[d("1"), d("2", { side: "del", line: 5, text: "no" })]} onSent={onSent} />,
    );
    fireEvent.click(getByRole("button", { name: "Send to the agent" }));
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("K-1", [
      { file: "a.ts", line: 3, side: "add", text: "why?" },
      { file: "a.ts", line: 5, side: "del", text: "no" },
    ]);
  });

  it("keeps the drafts and shows the reason when sending fails", async () => {
    vi.spyOn(api, "sendReviewComments").mockRejectedValue(new Error("agent is not running"));
    const onSent = vi.fn();
    const { getByRole, findByRole } = render(<ReviewBar taskKey="K-1" drafts={[d("1")]} onSent={onSent} />);
    fireEvent.click(getByRole("button", { name: "Send to the agent" }));
    expect((await findByRole("alert")).textContent).toContain("agent is not running");
    expect(onSent).not.toHaveBeenCalled();
  });
});

describe("CommentBox", () => {
  it("saves on ⌘↵ and cancels on Esc; empty text is not saved", () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    const { getByRole } = render(<CommentBox onSave={onSave} onCancel={onCancel} />);
    const box = getByRole("textbox");
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "  fix this " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onSave).toHaveBeenCalledWith("fix this");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onCancel).toHaveBeenCalled();
  });
});

describe("DraftCard", () => {
  it("shows the text, flags a stale draft and removes it", () => {
    const onRemove = vi.fn();
    const { getByText, getByRole } = render(<DraftCard draft={d("1", { stale: true })} onRemove={onRemove} />);
    getByText("why?");
    getByText("no longer in the diff");
    fireEvent.click(getByRole("button", { name: "Remove comment" }));
    expect(onRemove).toHaveBeenCalledWith("1");
  });
});
