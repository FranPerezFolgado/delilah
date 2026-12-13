// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { api, type RepoChanges } from "../../api";
import { setLanguage } from "../../i18n";
import { ChangesTab } from "./ChangesTab";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const repos: RepoChanges[] = [
  { repo: ".", base: "main", commits: 1, files: [{ path: "src/a.ts", old_path: null, kind: "modified", additions: 2, deletions: 1 }] },
];
const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n keep\n-old\n+new <b>x</b>\n+more\n";

describe("ChangesTab", () => {
  it("lists the changed files; tapping one shows its diff as read-only text", async () => {
    vi.spyOn(api, "changes").mockResolvedValue(repos);
    const diff = vi.spyOn(api, "diff").mockResolvedValue(DIFF);
    const { container } = render(<ChangesTab taskKey="P-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /src\/a\.ts/ }));
    await screen.findByText("new <b>x</b>");
    expect(diff).toHaveBeenCalledWith("P-1", ".", "src/a.ts");
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelectorAll(".dl.add").length).toBe(2);
    expect(container.querySelectorAll(".dl.del").length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Back to the files" }));
    expect(screen.getByRole("button", { name: /src\/a\.ts/ })).toBeTruthy();
  });

  it("no changes, and a failing diff", async () => {
    vi.spyOn(api, "changes").mockResolvedValue([{ ...repos[0], files: [] }]);
    const { unmount } = render(<ChangesTab taskKey="P-1" />);
    await screen.findByText("No changes yet.");
    unmount();
    vi.spyOn(api, "changes").mockResolvedValue(repos);
    vi.spyOn(api, "diff").mockRejectedValue(new Error("no diff"));
    render(<ChangesTab taskKey="P-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /src\/a\.ts/ }));
    await screen.findByText("no diff");
  });
});
