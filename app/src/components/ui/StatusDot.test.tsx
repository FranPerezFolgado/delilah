// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatusDot } from "./StatusDot";

afterEach(cleanup);

describe("StatusDot", () => {
  it("names the state when it is the only thing that says it", () => {
    render(<StatusDot tone="err" label="Error" className="sb-dot" />);
    const dot = screen.getByRole("img", { name: "Error" });
    expect(dot.className).toBe("sdot sb-dot err");
    expect(dot.getAttribute("title")).toBe("Error");
    expect(dot.hasAttribute("aria-hidden")).toBe(false);
  });

  it("is hidden from assistive tech without a label", () => {
    const { container } = render(<StatusDot tone="ok" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.firstElementChild!.getAttribute("aria-hidden")).toBe("true");
  });
});
