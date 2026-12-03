// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { SidebarShell } from "./SidebarShell";

const KEY = "delilah.sidebar-width";

function shell(rail = false) {
  const { container } = render(
    <SidebarShell rail={rail}>
      <nav>child</nav>
    </SidebarShell>,
  );
  return container.querySelector<HTMLElement>("div.side-shell")!;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("SidebarShell", () => {
  it("wraps its children in div.side-shell#sidebar-panel", () => {
    const el = shell();
    expect(el.id).toBe("sidebar-panel");
    expect(el.querySelector("nav")?.textContent).toBe("child");
    expect(el.classList.contains("rail")).toBe(false);
  });

  it("uses the stored width when valid", () => {
    localStorage.setItem(KEY, "300");
    expect(shell().style.getPropertyValue("--side-w")).toBe("300px");
  });

  it.each([[null], ["abc"], ["100"], ["500"]])("falls back to 248 for %s", (v) => {
    if (v !== null) localStorage.setItem(KEY, v);
    expect(shell().style.getPropertyValue("--side-w")).toBe("248px");
  });

  it("falls back to 248 when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(shell().style.getPropertyValue("--side-w")).toBe("248px");
  });

  it("rail mode adds class rail and has no separator", () => {
    const el = shell(true);
    expect(el.classList.contains("rail")).toBe(true);
    expect(el.querySelector('[role="separator"]')).toBeNull();
  });
});
