// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { FileIcon } from "./FileIcon";

afterEach(cleanup);

const badge = (name: string) => render(<FileIcon name={name} />).container.firstElementChild as HTMLElement;

describe("FileIcon", () => {
  it.each([
    ["main.rs", "RS"],
    ["App.tsx", "TS"],
    ["index.ts", "TS"],
    ["README.md", "MD"],
    ["package.json", "{}"],
    ["style.css", "CS"],
  ])("shows the letters of %s", (name, letters) => {
    expect(badge(name).textContent).toBe(letters);
  });

  it("is case-insensitive on the extension", () => {
    expect(badge("MAIN.RS").textContent).toBe("RS");
  });

  it("falls back to a neutral badge", () => {
    const el = badge("LICENSE");
    expect(el.classList.contains("fi-neutral")).toBe(true);
    expect(el.textContent).toBe("");
    const unknown = badge("data.zzz");
    expect(unknown.classList.contains("fi-neutral")).toBe(true);
  });

  it("is hidden from assistive tech and never colour-only", () => {
    const el = badge("main.rs");
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.textContent).not.toBe("");
  });
});
