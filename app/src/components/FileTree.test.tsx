// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { api, type TreeEntry } from "../api";
import { FileTree } from "./FileTree";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const entries: TreeEntry[] = [
  { name: "src", dir: true },
  { name: "main.rs", dir: false },
  { name: "LICENSE", dir: false },
] as TreeEntry[];

describe("FileTree", () => {
  it("renders an aria-hidden badge on file rows and keeps them as titled buttons", async () => {
    vi.spyOn(api, "tree").mockResolvedValue(entries);
    const onOpen = vi.fn();
    render(<FileTree taskKey="T-1" changed={new Map()} active={null} expanded={new Set()} refresh={0} onOpen={onOpen} />);
    const row = await screen.findByTitle("main.rs");
    expect(row.tagName).toBe("BUTTON");
    const badge = row.querySelector(".fi");
    expect(badge?.textContent).toBe("RS");
    expect(badge?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByTitle("LICENSE").querySelector(".fi-neutral")).not.toBeNull();
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith("main.rs");
  });
});
