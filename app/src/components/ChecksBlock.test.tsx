// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { ApiError, type PrCheck } from "../api";
import { ChecksBlock } from "./ChecksBlock";

afterEach(cleanup);

const ck = (name: string, outcome: PrCheck["outcome"], over: Partial<PrCheck> = {}): PrCheck => ({ name, outcome, url: null, ...over });

describe("ChecksBlock", () => {
  it("says the checks are green, with the count in the title", () => {
    const { getByText, container } = render(<ChecksBlock checks={[ck("a", "success"), ck("b", "neutral")]} onRerun={vi.fn()} />);
    expect(getByText("Checks green")).toBeTruthy();
    expect(container.querySelector(".pr-checks-title")?.textContent).toContain("2");
  });

  it("counts failing checks first, then running ones", () => {
    const { getByText, rerender } = render(<ChecksBlock checks={[ck("a", "failure"), ck("b", "failure"), ck("c", "pending")]} onRerun={vi.fn()} />);
    expect(getByText("2 checks failing")).toBeTruthy();
    rerender(<ChecksBlock checks={[ck("a", "success"), ck("c", "pending")]} onRerun={vi.fn()} />);
    expect(getByText("1 running")).toBeTruthy();
  });

  it("marks each status with text and a shape, not colour alone", () => {
    const { getAllByRole } = render(<ChecksBlock checks={[ck("a", "failure"), ck("b", "success")]} onRerun={vi.fn()} />);
    const [a, b] = getAllByRole("listitem");
    expect(a.textContent).toContain("failed");
    expect(a.querySelector(".pr-ci-failure.sdot.err")).not.toBeNull();
    expect(b.textContent).toContain("passed");
  });

  it("names each check's dot and shapes it by outcome", () => {
    const { getAllByRole } = render(
      <ChecksBlock checks={[ck("a", "failure"), ck("b", "success"), ck("c", "pending"), ck("d", "neutral")]} onRerun={vi.fn()} />,
    );
    const dots = getAllByRole("img");
    expect(dots.map((d) => d.getAttribute("aria-label"))).toEqual(["failed", "passed", "in progress", "skipped"]);
    expect(["err", "ok", "run", "neutral"].every((tone, i) => dots[i].classList.contains(tone))).toBe(true);
  });

  it("shows the detail and links the name", () => {
    const { getByText } = render(<ChecksBlock checks={[ck("build", "success", { detail: "42s", url: "https://ci/1" })]} onRerun={vi.fn()} />);
    expect(getByText("42s")).toBeTruthy();
    expect((getByText("build") as HTMLAnchorElement).href).toBe("https://ci/1");
  });

  it("offers Retry only on rerunnable failures and calls onRerun", async () => {
    const onRerun = vi.fn().mockResolvedValue(undefined);
    const { getAllByText, getAllByRole } = render(
      <ChecksBlock checks={[ck("a", "failure", { rerunnable: true }), ck("b", "failure"), ck("c", "success", { rerunnable: true })]} onRerun={onRerun} />,
    );
    expect(getAllByText("Retry").length).toBe(1);
    expect(getAllByRole("listitem")[0].textContent).toContain("Retry");
    fireEvent.click(getAllByText("Retry")[0]);
    await waitFor(() => expect(onRerun).toHaveBeenCalledWith("a"));
  });

  it("shows the daemon's error when the retry is refused", async () => {
    const onRerun = vi.fn().mockRejectedValue(new ApiError("No se puede reintentar", 409, false, "not-rerunnable"));
    const { getByText, findByRole } = render(<ChecksBlock checks={[ck("a", "failure", { rerunnable: true })]} onRerun={onRerun} />);
    fireEvent.click(getByText("Retry"));
    expect((await findByRole("alert")).textContent).toContain("No se puede reintentar");
  });

  it("says how many checks are not shown", () => {
    const { getByText, queryByText, rerender } = render(<ChecksBlock checks={[ck("a", "success")]} total={137} shown={100} onRerun={vi.fn()} />);
    expect(getByText("37 more checks are not shown")).toBeTruthy();
    rerender(<ChecksBlock checks={[ck("a", "success")]} total={1} shown={1} onRerun={vi.fn()} />);
    expect(queryByText(/not shown/)).toBeNull();
  });

  it("renders nothing without checks", () => {
    const { container } = render(<ChecksBlock checks={[]} onRerun={vi.fn()} />);
    expect(container.textContent).toBe("");
  });
});
