// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiffRows, type DiffRowData } from "./DiffRows";

const ROWS: DiffRowData[] = [
  { kind: "hunk", old: null, new: null, text: "@@ -1,2 +1,2 @@" },
  { kind: "ctx", old: 1, new: 1, text: "a" },
  { kind: "del", old: 2, new: null, text: "b" },
  { kind: "add", old: null, new: 2, text: "c" },
];

describe("DiffRows", () => {
  it("renders the same markup as before without the comment props", () => {
    const { container } = render(<DiffRows rows={ROWS} />);
    expect(container.innerHTML).toBe(
      '<div class="dl hunk"><span class="ln"></span><span class="ln"></span><span class="code">@@ -1,2 +1,2 @@</span></div>' +
        '<div class="dl ctx"><span class="ln">1</span><span class="ln">1</span><span class="code"><span class="sign"> </span>a</span></div>' +
        '<div class="dl del"><span class="ln">2</span><span class="ln"></span><span class="code"><span class="sign">−</span>b</span></div>' +
        '<div class="dl add"><span class="ln"></span><span class="ln">2</span><span class="code"><span class="sign">+</span>c</span></div>',
    );
  });

  it("offers a comment button on add, del and ctx lines only, and reports the click", () => {
    const calls: unknown[] = [];
    const { getAllByRole, queryByLabelText } = render(
      <DiffRows rows={ROWS} onComment={(row, side, line) => calls.push([row.text, side, line])} />,
    );
    expect(getAllByRole("button")).toHaveLength(3);
    expect(queryByLabelText("Comment on line 1")).not.toBeNull();
    fireEvent.click(queryByLabelText("Comment on line 2 (removed)", { selector: ".dl.del button" })!);
    fireEvent.click(queryByLabelText("Comment on line 2 (added)", { selector: ".dl.add button" })!);
    expect(calls).toEqual([["b", "del", 2], ["c", "add", 2]]);
    expect(queryByLabelText("Comment on line 2")).toBeNull();
  });

  it("draws what commentsAt returns under its row", () => {
    const { container } = render(
      <DiffRows rows={ROWS} commentsAt={(r) => (r.kind === "add" ? <div className="mine">hi</div> : null)} />,
    );
    expect(container.querySelector(".dl.add + .mine")?.textContent).toBe("hi");
    expect(container.querySelectorAll(".mine")).toHaveLength(1);
  });

  it("draws each row with its kind, line numbers and sign", () => {
    const { container } = render(
      <div>
        <DiffRows
          rows={[
            { kind: "hunk", old: null, new: null, text: "@@ -1,2 +1,2 @@" },
            { kind: "ctx", old: 1, new: 1, text: "a" },
            { kind: "del", old: 2, new: null, text: "b" },
            { kind: "add", old: null, new: 2, text: "c" },
            { kind: "note", old: 9, new: 9, text: "… cut" },
          ]}
        />
      </div>,
    );
    const rows = [...container.querySelectorAll(".dl")].map((r) => ({
      cls: r.className,
      lns: [...r.querySelectorAll(".ln")].map((l) => l.textContent),
      code: r.querySelector(".code")!.textContent,
    }));
    expect(rows).toEqual([
      { cls: "dl hunk", lns: ["", ""], code: "@@ -1,2 +1,2 @@" },
      { cls: "dl ctx", lns: ["1", "1"], code: " a" },
      { cls: "dl del", lns: ["2", ""], code: "−b" },
      { cls: "dl add", lns: ["", "2"], code: "+c" },
      { cls: "dl note", lns: ["", ""], code: "… cut" },
    ]);
  });
});
