// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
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

/** Renders inside a `.body` of the given width (jsdom has no layout). */
function inBody(bodyWidth: number, rail = false) {
  const body = document.createElement("div");
  body.className = "body";
  Object.defineProperty(body, "clientWidth", { value: bodyWidth });
  document.body.appendChild(body);
  const ui = (r: boolean) => (
    <SidebarShell rail={r}>
      <div className="sb-top">
        <button>fold</button>
      </div>
    </SidebarShell>
  );
  const view = render(ui(rail), { container: body });
  return {
    body,
    rerender: (r: boolean) => view.rerender(ui(r)),
    el: () => body.querySelector<HTMLElement>("div.side-shell")!,
    sep: () => body.querySelector<HTMLElement>('[role="separator"]'),
  };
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

  describe("resizer", () => {
    it("exposes a vertical separator with the limits and the current width", () => {
      const sep = inBody(1400).sep()!;
      expect(sep.getAttribute("aria-orientation")).toBe("vertical");
      expect(sep.getAttribute("aria-valuemin")).toBe("180");
      expect(sep.getAttribute("aria-valuemax")).toBe("380");
      expect(sep.getAttribute("aria-valuenow")).toBe("248");
      expect(sep.getAttribute("aria-controls")).toBe("sidebar-panel");
    });

    it("arrows move 16, shift 48, Home/End reach the limits, and each is stored", () => {
      const v = inBody(1400);
      const press = (key: string, shiftKey = false) => fireEvent.keyDown(v.sep()!, { key, shiftKey });
      press("ArrowRight");
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("264");
      expect(localStorage.getItem(KEY)).toBe("264");
      expect(v.el().style.getPropertyValue("--side-w")).toBe("264px");
      press("ArrowLeft");
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("248");
      press("ArrowRight", true);
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("296");
      press("ArrowLeft", true);
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("248");
      press("Home");
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("180");
      expect(localStorage.getItem(KEY)).toBe("180");
      press("End");
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("380");
      expect(localStorage.getItem(KEY)).toBe("380");
    });

    it("double click resets to 248 and stores it", () => {
      localStorage.setItem(KEY, "320");
      const v = inBody(1400);
      fireEvent.doubleClick(v.sep()!);
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("248");
      expect(localStorage.getItem(KEY)).toBe("248");
      expect(v.el().style.getPropertyValue("--side-w")).toBe("248px");
    });

    it("has no separator in rail mode, and unfolding restores the custom width", () => {
      const v = inBody(1400);
      fireEvent.keyDown(v.sep()!, { key: "End" });
      v.rerender(true);
      expect(v.sep()).toBeNull();
      v.rerender(false);
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("380");
      expect(v.el().style.getPropertyValue("--side-w")).toBe("380px");
    });

    it("the room keeps main at 640: a narrow body clamps, the minimum wins when it is tiny", () => {
      const v = inBody(900);
      fireEvent.keyDown(v.sep()!, { key: "End" });
      expect(v.sep()!.getAttribute("aria-valuenow")).toBe("260");
      cleanup();
      const tiny = inBody(700);
      fireEvent.keyDown(tiny.sep()!, { key: "End" });
      expect(tiny.sep()!.getAttribute("aria-valuenow")).toBe("180");
    });

    it("a pointer drag moves --side-w on the shell live, and commits once on release", () => {
      const v = inBody(1400);
      const sep = v.sep()!;
      sep.setPointerCapture = vi.fn();
      const setItem = vi.spyOn(Storage.prototype, "setItem");
      fireEvent.pointerDown(sep, { button: 0, clientX: 100, pointerId: 1 });
      const move = (x: number) => sep.dispatchEvent(new MouseEvent("pointermove", { clientX: x }));
      move(140);
      expect(v.el().style.getPropertyValue("--side-w")).toBe("288px");
      v.rerender(false); // a re-render mid-drag must not reset it
      expect(v.el().style.getPropertyValue("--side-w")).toBe("288px");
      move(160);
      expect(v.el().style.getPropertyValue("--side-w")).toBe("308px");
      expect(setItem).not.toHaveBeenCalled();
      sep.dispatchEvent(new Event("lostpointercapture"));
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(KEY)).toBe("308");
      expect(v.el().style.getPropertyValue("--side-w")).toBe("308px");
    });

    it("folding with the separator focused hands focus to the top button", () => {
      const v = inBody(1400);
      v.sep()!.focus();
      expect(document.activeElement).toBe(v.sep());
      v.rerender(true);
      expect(document.activeElement).toBe(v.body.querySelector(".sb-top button"));
    });
  });
});
