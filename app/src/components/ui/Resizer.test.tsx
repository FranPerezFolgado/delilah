// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { Resizer, type ResizerProps } from "./Resizer";

const base: ResizerProps = {
  width: 260,
  min: 180,
  max: 640,
  defaultWidth: 260,
  grows: "left",
  controls: "panel",
  label: "Cambiar el ancho",
  scope: ".screen",
  cssVar: "--panel-w",
  onChange: () => {},
};

/** The resizer inside a `.screen` of `screenWidth` pixels (jsdom lays nothing out). */
function setup(props: Partial<ResizerProps> = {}, screenWidth = 1200) {
  const onChange = vi.fn();
  const view = render(
    <main>
      <button aria-controls="panel">toggle</button>
      <div className="screen">
        <Resizer {...base} onChange={onChange} {...props} />
      </div>
    </main>,
  );
  const screen = view.container.querySelector<HTMLElement>(".screen")!;
  Object.defineProperty(screen, "clientWidth", { value: screenWidth });
  const handle = view.container.querySelector<HTMLElement>("[role=separator]")!;
  handle.setPointerCapture = vi.fn();
  return { onChange, screen, handle, ...view };
}

afterEach(() => {
  cleanup();
  document.body.classList.remove("resizing");
});

describe("Resizer semantics", () => {
  it("is a focusable vertical separator with its values", () => {
    const { handle } = setup();
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
    expect(handle.getAttribute("aria-valuemin")).toBe("180");
    expect(handle.getAttribute("aria-valuemax")).toBe("640");
    expect(handle.getAttribute("aria-valuenow")).toBe("260");
    expect(handle.getAttribute("aria-controls")).toBe("panel");
    expect(handle.getAttribute("aria-label")).toBe("Cambiar el ancho");
    expect(handle.tabIndex).toBe(0);
  });
});

describe("Resizer keys", () => {
  it.each([
    ["left", "ArrowLeft", false, 276],
    ["left", "ArrowLeft", true, 308],
    ["left", "ArrowRight", false, 244],
    ["right", "ArrowRight", false, 276],
    ["right", "ArrowRight", true, 308],
    ["right", "ArrowLeft", false, 244],
    ["left", "Home", false, 180],
    ["right", "End", false, 640],
  ] as const)("grows %s: %s (shift %s) gives %i", (grows, key, shiftKey, expected) => {
    const { onChange, handle } = setup({ grows });
    fireEvent.keyDown(handle, { key, shiftKey });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(expected);
  });

  it("stops at the room the screen allows", () => {
    const { onChange, handle } = setup({ room: (s) => s.clientWidth - 320 }, 800);
    fireEvent.keyDown(handle, { key: "End" });
    expect(onChange).toHaveBeenCalledWith(480);
  });

  it("does not call onChange when nothing changes", () => {
    const { onChange, handle } = setup({ width: 180 });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "Home" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("leaves other keys alone", () => {
    const { onChange, handle } = setup();
    fireEvent.keyDown(handle, { key: "a" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("double-click goes to the default", () => {
    const { onChange, handle } = setup({ width: 400 });
    fireEvent.doubleClick(handle);
    expect(onChange).toHaveBeenCalledWith(260);
  });
});

describe("Resizer drag", () => {
  it("moves only the CSS variable and commits once on release", () => {
    const { onChange, screen, handle } = setup();
    fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 });
    expect(document.body.classList.contains("resizing")).toBe(true);
    fireEvent.pointerMove(handle, { clientX: 470 });
    fireEvent.pointerMove(handle, { clientX: 450 });
    expect(screen.style.getPropertyValue("--panel-w")).toBe("310px");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent(handle, new Event("lostpointercapture"));
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(310);
    expect(document.body.classList.contains("resizing")).toBe(false);
  });

  it("grows right: dragging right widens", () => {
    const { onChange, screen, handle } = setup({ grows: "right", cssVar: "--other-w" });
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 150 });
    expect(screen.style.getPropertyValue("--other-w")).toBe("310px");
    fireEvent(handle, new Event("lostpointercapture"));
    expect(onChange).toHaveBeenCalledWith(310);
  });

  it("clamps the drag to the limits and the room", () => {
    const { onChange, handle } = setup({ room: (s) => s.clientWidth - 320 }, 700);
    fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0 });
    fireEvent(handle, new Event("lostpointercapture"));
    expect(onChange).toHaveBeenCalledWith(380);
  });

  it("does not commit a click that moved nothing", () => {
    const { onChange, handle } = setup();
    fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 });
    fireEvent(handle, new Event("lostpointercapture"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores buttons other than the main one", () => {
    const { handle } = setup();
    fireEvent.pointerDown(handle, { button: 2, clientX: 500, pointerId: 1 });
    expect(document.body.classList.contains("resizing")).toBe(false);
  });

  it("commits once when unmounted mid-drag", () => {
    const { onChange, handle, unmount } = setup();
    fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 400 });
    unmount();
    expect(document.body.classList.contains("resizing")).toBe(false);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(360);
  });
});

describe("Resizer focus when it goes away", () => {
  const Host = ({ show, fallbackFocus }: { show: boolean; fallbackFocus?: string }) => (
    <main>
      <button aria-controls="panel">toggle</button>
      <div className="screen">{show && <Resizer {...base} fallbackFocus={fallbackFocus} />}</div>
    </main>
  );

  it("moves to the toggle that controls the panel", () => {
    const { container, rerender } = render(<Host show />);
    container.querySelector<HTMLElement>("[role=separator]")!.focus();
    rerender(<Host show={false} />);
    expect(document.activeElement).toBe(container.querySelector("button"));
  });

  it("falls back to main when there is no toggle", () => {
    const { container, rerender } = render(
      <main>
        <div className="screen">
          <Resizer {...base} />
        </div>
      </main>,
    );
    container.querySelector<HTMLElement>("[role=separator]")!.focus();
    rerender(
      <main>
        <div className="screen" />
      </main>,
    );
    expect(document.activeElement).toBe(container.querySelector("main"));
  });

  it("uses fallbackFocus when given", () => {
    const { container, rerender } = render(
      <div>
        <section id="alt" />
        <div className="screen">
          <Resizer {...base} fallbackFocus="#alt" />
        </div>
      </div>,
    );
    container.querySelector<HTMLElement>("[role=separator]")!.focus();
    rerender(
      <div>
        <section id="alt" />
        <div className="screen" />
      </div>,
    );
    expect(document.activeElement).toBe(container.querySelector("#alt"));
  });

  it("does not steal focus when it was not focused", () => {
    const { container, rerender } = render(<Host show />);
    rerender(<Host show={false} />);
    expect(document.activeElement).toBe(document.body);
    expect(container.querySelector("button")).not.toBe(document.activeElement);
  });
});
