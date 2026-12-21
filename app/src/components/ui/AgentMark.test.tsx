// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AgentMark } from "./AgentMark";

afterEach(cleanup);

it("shows the glyph alone with an accessible name", () => {
  render(<AgentMark agent="claude" />);
  const el = screen.getByRole("img", { name: "Claude" });
  expect(el.textContent).toBe("✳");
  expect(el.getAttribute("title")).toBe("Claude");
});
it("with a name, the text carries it and the glyph is decorative", () => {
  const { container } = render(<AgentMark agent="agy" name />);
  expect(container.textContent).toContain("Agy");
  expect(screen.queryByRole("img")).toBeNull();
});
it("absent agent is Claude", () => {
  render(<AgentMark />);
  expect(screen.getByRole("img", { name: "Claude" })).toBeTruthy();
});
