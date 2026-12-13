// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api } from "../../api";
import { setLanguage } from "../../i18n";
import { HistoryTab } from "./HistoryTab";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ev = (id: number, summary: string) => ({ id, at: "2026-01-01T10:00:00Z", kind: "k", summary });

describe("HistoryTab", () => {
  it("shows the first page and loads older ones with the cursor", async () => {
    const spy = vi
      .spyOn(api, "history")
      .mockResolvedValueOnce({ events: [ev(9, "newest"), ev(8, "middle")], next: 8 })
      .mockResolvedValueOnce({ events: [ev(7, "oldest")], next: null });
    render(<HistoryTab taskKey="P-1" />);
    await screen.findByText("newest");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText("oldest");
    expect(spy).toHaveBeenLastCalledWith("P-1", 8);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(screen.getByText("newest")).toBeTruthy();
  });

  it("empty and error states", async () => {
    vi.spyOn(api, "history").mockResolvedValueOnce({ events: [], next: null });
    const { unmount } = render(<HistoryTab taskKey="P-1" />);
    await screen.findByText("Nothing in the history yet.");
    unmount();
    vi.spyOn(api, "history").mockRejectedValue(new Error("boom"));
    render(<HistoryTab taskKey="P-2" />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("boom"));
  });
});
