// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { api, ApiError } from "../api";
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

describe("ReviewBar errors", () => {
  const fail = async (err: Error, drafts: DraftView[]) => {
    vi.spyOn(api, "sendReviewComments").mockRejectedValue(err);
    const { getByRole, findByRole } = render(<ReviewBar taskKey="K-1" drafts={drafts} onSent={() => {}} />);
    fireEvent.click(getByRole("button", { name: "Send to the agent" }));
    return (await findByRole("alert")).textContent;
  };

  it("409 no-session says there is no agent running", async () => {
    const text = await fail(new ApiError("no session", 409, false, "no-session"), [d("1")]);
    expect(text).toContain("There is no agent running on this task");
  });

  it("413 says to send in two batches", async () => {
    const text = await fail(new ApiError("too big", 413, false, "too-large"), [d("1")]);
    expect(text).toContain("The comments do not fit in one message: send them in two batches");
  });

  it("400 with more than 50 drafts says to send in two batches", async () => {
    const many = Array.from({ length: 51 }, (_, i) => d(String(i)));
    const text = await fail(new ApiError("send between 1 and 50 comments, got 51", 400), many);
    expect(text).toContain("too many comments for one message: send them in two batches");
  });

  it("any other failure keeps the daemon's text", async () => {
    const text = await fail(new ApiError("boom", 500), [d("1")]);
    expect(text).toContain("boom");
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
