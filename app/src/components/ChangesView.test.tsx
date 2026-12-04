// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { api, type FileChange, type RepoChanges } from "../api";
import { ChangesView } from "./ChangesView";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const file = (path: string, kind: FileChange["kind"] = "modified"): FileChange => ({
  path, old_path: null, kind, additions: 2, deletions: 1,
});
const repo = (files: FileChange[]): RepoChanges => ({ repo: ".", base: "abcdef123456", commits: 1, files });

describe("ChangesView", () => {
  it("shows a skeleton while loading and no empty text until loaded", async () => {
    let done!: (r: RepoChanges[]) => void;
    vi.spyOn(api, "changes").mockReturnValue(new Promise((res) => (done = res)));
    const { container, queryByText, findByText } = render(<ChangesView owner="K-1" onEdit={() => {}} />);
    expect(container.querySelector(".sk")).not.toBeNull();
    expect(queryByText("The branch has not changed anything yet.")).toBeNull();
    done([repo([])]);
    await findByText("The branch has not changed anything yet.");
    expect(container.querySelector(".sk")).toBeNull();
  });

  it("groups files by folder with A/M/D letters and counts through tn", async () => {
    vi.spyOn(api, "changes").mockResolvedValue([
      repo([file("README.md", "added"), file("src/a.ts"), file("src/b.ts", "deleted")]),
    ]);
    vi.spyOn(api, "diff").mockResolvedValue("");
    const { findByRole, container } = render(<ChangesView owner="K-1" onEdit={() => {}} />);
    const src = await findByRole("group", { name: "src" });
    expect([...src.querySelectorAll(".frow")].map((r) => r.textContent?.replace(/[+−]\d+/g, ""))).toEqual(["Ma.ts", "Db.ts"]);
    expect(container.querySelector(".changes-summary")?.textContent).toContain("3 files");
    expect(container.querySelector(".frow .kind")?.textContent).toBe("A");
  });

  it("filters by path and says when nothing matches", async () => {
    vi.spyOn(api, "changes").mockResolvedValue([repo([file("src/a.ts"), file("docs/b.md")])]);
    vi.spyOn(api, "diff").mockResolvedValue("");
    const { findByLabelText, container, findByText } = render(<ChangesView owner="K-1" onEdit={() => {}} />);
    const input = await findByLabelText("Filter files");
    fireEvent.change(input, { target: { value: "docs" } });
    expect(container.querySelectorAll(".frow").length).toBe(1);
    expect(container.querySelector(".changes-summary")?.textContent).toContain("1 file");
    fireEvent.change(input, { target: { value: "zzz" } });
    await findByText("No file matches the filter.");
  });

  it("reloads with the Reload button", async () => {
    const changes = vi.spyOn(api, "changes").mockResolvedValue([repo([])]);
    const { findByText } = render(<ChangesView owner="K-1" onEdit={() => {}} />);
    fireEvent.click(await findByText("Reload"));
    await waitFor(() => expect(changes).toHaveBeenCalledTimes(2));
  });

  it("adds a line comment, keeps it under its line and sends it to the agent", async () => {
    localStorage.clear();
    vi.spyOn(api, "changes").mockResolvedValue([repo([file("src/a.ts")])]);
    vi.spyOn(api, "diff").mockResolvedValue("@@ -1,1 +1,2 @@\n a\n+b\n");
    const send = vi.spyOn(api, "sendReviewComments").mockResolvedValue(null);
    const { findAllByRole, findByRole, getByText, container } = render(<ChangesView owner="K-1" onEdit={() => {}} />);
    await findAllByRole("button", { name: "Comment on line 2 (added)" });
    getByText("No comments");
    fireEvent.click((await findAllByRole("button", { name: "Comment on line 2 (added)" }))[0]);
    fireEvent.change(await findByRole("textbox"), { target: { value: "rename b" } });
    fireEvent.keyDown(await findByRole("textbox"), { key: "Enter", metaKey: true });
    expect(container.querySelector(".dl.add + .rv-card")?.textContent).toContain("rename b");
    getByText("1 unsent comment");
    expect(JSON.parse(localStorage.getItem("delilah.review-drafts.K-1")!)).toHaveLength(1);
    fireEvent.click(await findByRole("button", { name: "Send to the agent" }));
    await waitFor(() => getByText("No comments"));
    expect(send).toHaveBeenCalledWith("K-1", [{ file: "src/a.ts", line: 2, side: "add", text: "rename b" }]);
  });

  it("shows a draft whose line is no longer in the diff as stale", async () => {
    localStorage.clear();
    localStorage.setItem(
      "delilah.review-drafts.K-1",
      JSON.stringify([{ id: "d1", file: "src/a.ts", line: 40, side: "add", text: "old note", created_at: "" }]),
    );
    vi.spyOn(api, "changes").mockResolvedValue([repo([file("src/a.ts")])]);
    vi.spyOn(api, "diff").mockResolvedValue("@@ -1,1 +1,2 @@\n a\n+b\n");
    const { findByText, container } = render(<ChangesView owner="K-1" onEdit={() => {}} />);
    await findByText("no longer in the diff");
    expect(container.querySelector(".rv-card.stale")?.textContent).toContain("old note");
  });
});
