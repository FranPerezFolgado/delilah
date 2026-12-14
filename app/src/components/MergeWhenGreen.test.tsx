// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { ArmedBanner, MergeWhenGreenButton, droppedText } from "./MergeWhenGreen";

afterEach(cleanup);

describe("MergeWhenGreenButton", () => {
  it("confirms naming the PR, the method and that Delilah must be open", () => {
    const onArm = vi.fn();
    const { getByText, getByRole } = render(<MergeWhenGreenButton number={42} base="main" method="squash" disabled={false} onArm={onArm} />);
    fireEvent.click(getByText("Merge when green"));
    const dlg = getByRole("dialog");
    expect(dlg.textContent).toContain("#42");
    expect(dlg.textContent).toContain("squash");
    expect(dlg.textContent).toContain("only while Delilah is open");
    fireEvent.click(within(dlg).getByText("Arm"));
    expect(onArm).toHaveBeenCalledWith("squash");
  });

  it("is disabled while busy", () => {
    const { getByText } = render(<MergeWhenGreenButton number={1} base="main" method="merge" disabled onArm={vi.fn()} />);
    expect((getByText("Merge when green") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("ArmedBanner", () => {
  it("states the method and cancels", () => {
    const onCancel = vi.fn();
    const { getByText, getByRole } = render(<ArmedBanner method="squash" merging={false} disabled={false} onCancel={onCancel} />);
    expect(getByRole("status").textContent).toContain("Will merge when everything is green · squash");
    fireEvent.click(getByText("Cancel"));
    expect(onCancel).toHaveBeenCalled();
  });

  it("shows the waiting state while checks are running or failing", () => {
    for (const ci of ["pending", "failure"] as const) {
      const { getByRole } = render(<ArmedBanner method="squash" merging={false} disabled={false} ci={ci} onCancel={vi.fn()} />);
      expect(getByRole("status").textContent).toContain("Waiting for checks · squash");
      expect(getByRole("status").textContent).not.toContain("Will merge when everything is green");
      cleanup();
    }
    const { getByRole } = render(<ArmedBanner method="squash" merging={false} disabled={false} ci="success" onCancel={vi.fn()} />);
    expect(getByRole("status").textContent).toContain("Will merge when everything is green");
  });

  it("says it is merging", () => {
    const { getByRole, queryByText } = render(<ArmedBanner method="merge" merging disabled={false} onCancel={vi.fn()} />);
    expect(getByRole("status").textContent).toContain("Merging now");
    expect(queryByText("Cancel")).not.toBeNull();
  });
});

describe("droppedText", () => {
  it("explains each reason and ignores a cancel", () => {
    for (const r of ["closed", "merged", "draft", "changes-requested", "account-changed", "head-changed", "method-not-allowed", "merge-failed"]) {
      expect(droppedText(r)).toBeTruthy();
    }
    expect(droppedText("cancelled")).toBeNull();
    expect(droppedText("something-new")).toBeTruthy();
    expect(droppedText("head-changed")).not.toBe(droppedText("something-new"));
  });
});
