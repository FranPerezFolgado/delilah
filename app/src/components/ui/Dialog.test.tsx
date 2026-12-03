// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "./Dialog";
import { ConfirmDialog } from "./ConfirmDialog";

afterEach(cleanup);

describe("Dialog", () => {
  it("is a labelled modal dialog", () => {
    render(<Dialog title="Nueva tarea" onClose={() => {}}><input aria-label="a" /></Dialog>);
    const d = screen.getByRole("dialog");
    expect(d.getAttribute("aria-modal")).toBe("true");
    const id = d.getAttribute("aria-labelledby")!;
    expect(document.getElementById(id)!.textContent).toBe("Nueva tarea");
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<Dialog title="x" onClose={onClose}><button>a</button></Dialog>);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves focus in, traps Tab and returns focus on close", () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>open</button>
          {open && (
            <Dialog title="x" onClose={() => setOpen(false)} footer={<button>last</button>}>
              <button>first</button>
            </Dialog>
          )}
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByText("open");
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    const first = screen.getByText("first");
    const last = screen.getByText("last");
    last.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("renders the footer and applies the size", () => {
    render(<Dialog title="x" onClose={() => {}} footer={<span>pie</span>} size={{ w: 400, h: 300 }} />);
    expect(screen.getByText("pie").closest(".dialog-ft")).not.toBeNull();
    const d = screen.getByRole("dialog");
    expect(d.style.width).toBe("400px");
    expect(d.style.height).toBe("300px");
  });
});

/** Fires Tab and, like a browser, moves focus to the next control unless the handler took over. */
function tab(shift = false) {
  const from = document.activeElement as HTMLElement;
  const notPrevented = fireEvent.keyDown(from, { key: "Tab", shiftKey: shift });
  if (!notPrevented) return;
  const all = [...document.querySelectorAll<HTMLElement>("button, input, [tabindex]:not([tabindex='-1'])")];
  const i = all.indexOf(from);
  all[(i + (shift ? -1 : 1) + all.length) % all.length]?.focus();
}

describe("Dialog focus and nesting", () => {
  it("focuses main when the opener is gone on close", () => {
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <main tabIndex={-1} data-testid="main" />
          {open && <button>gone</button>}
          {open && (
            <Dialog title="x" onClose={() => setOpen(false)}>
              <button>in</button>
            </Dialog>
          )}
        </>
      );
    }
    const gone = document.createElement("button");
    document.body.appendChild(gone);
    gone.focus();
    render(<Host />);
    gone.remove();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("main"));
  });

  it("makes a plain main focusable when the opener is gone", () => {
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <main data-testid="main" />
          {open && (
            <Dialog title="x" onClose={() => setOpen(false)}>
              <button>in</button>
            </Dialog>
          )}
        </>
      );
    }
    const gone = document.createElement("button");
    document.body.appendChild(gone);
    gone.focus();
    render(<Host />);
    gone.remove();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByTestId("main"));
  });

  it("an inner dialog closing with its outer does not steal the restored focus", () => {
    function Host({ show }: { show: boolean }) {
      return (
        <>
          <main />
          <button>open outer</button>
          {show && (
            <Dialog title="outer" onClose={() => {}}>
              <button>open inner</button>
              <ConfirmDialog title="inner" body="b" action="Ok" onConfirm={() => {}} onClose={() => {}} />
            </Dialog>
          )}
        </>
      );
    }
    const { rerender } = render(<Host show={false} />);
    const outerOpener = screen.getByText("open outer");
    outerOpener.focus();
    rerender(<Host show />);
    screen.getByText("open inner").focus();
    rerender(<Host show={false} />);
    expect(document.activeElement).toBe(outerOpener);
  });

  function Nested() {
    const [outer, setOuter] = useState(false);
    const [inner, setInner] = useState(false);
    return (
      <>
        <button onClick={() => setOuter(true)}>open outer</button>
        {outer && (
          <Dialog title="outer" onClose={() => setOuter(false)} footer={<button>outer-last</button>}>
            <button onClick={() => setInner(true)}>open inner</button>
            {inner && (
              <ConfirmDialog title="inner" body="b" action="Ok" onConfirm={() => {}} onClose={() => setInner(false)} />
            )}
          </Dialog>
        )}
      </>
    );
  }

  it("Escape closes only the top dialog, and focus returns step by step", () => {
    render(<Nested />);
    const first = screen.getByText("open outer");
    first.focus();
    fireEvent.click(first);
    const nestedOpener = screen.getByText("open inner");
    nestedOpener.focus();
    fireEvent.click(nestedOpener);
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    fireEvent.keyDown(screen.getByText("Ok"), { key: "Escape" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(document.activeElement).toBe(nestedOpener);
    fireEvent.keyDown(nestedOpener, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it("Tab stays in the top dialog", () => {
    render(<Nested />);
    fireEvent.click(screen.getByText("open outer"));
    fireEvent.click(screen.getByText("open inner"));
    const dialogs = screen.getAllByRole("dialog");
    const top = dialogs[dialogs.length - 1];
    const controls = top.querySelectorAll("button").length;
    for (let i = 0; i < controls + 3; i++) {
      tab();
      expect(top.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < controls + 3; i++) {
      tab(true);
      expect(top.contains(document.activeElement)).toBe(true);
    }
  });

  it("Tab in a single dialog never leaves it", () => {
    render(
      <>
        <button>outside</button>
        <Dialog title="x" onClose={() => {}} footer={<button>last</button>}>
          <button>a</button>
          <input aria-label="i" />
        </Dialog>
      </>,
    );
    const d = screen.getByRole("dialog");
    const n = d.querySelectorAll("button, input").length;
    for (let i = 0; i < n + 3; i++) {
      tab();
      expect(d.contains(document.activeElement)).toBe(true);
    }
  });

  it("stops Tab from reaching ancestors", () => {
    const outerKey = vi.fn();
    render(
      <div onKeyDown={outerKey}>
        <Dialog title="x" onClose={() => {}}><button>a</button></Dialog>
      </div>,
    );
    fireEvent.keyDown(screen.getByText("a"), { key: "Tab" });
    expect(outerKey).not.toHaveBeenCalled();
  });
});

describe("ConfirmDialog", () => {
  it("orders the footer Cancelar then the action", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog title="Fusionar #1" body="¿Seguro?" action="Fusionar" onConfirm={onConfirm} onClose={onClose} />);
    const btns = screen.getAllByRole("button");
    expect(btns.map((b) => b.textContent)).toEqual([expect.stringMatching(/^(Cancelar|Cancel)$/), "Fusionar"]);
    fireEvent.click(btns[1]);
    expect(onConfirm).toHaveBeenCalled();
    fireEvent.click(btns[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("danger styles the action", () => {
    render(<ConfirmDialog title="t" body="b" action="Eliminar" danger onConfirm={() => {}} onClose={() => {}} />);
    expect(screen.getByText("Eliminar").className).toContain("btn-danger");
  });

  it("blocked shows the note and disables the action", () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog title="t" body="b" action="Ir" blocked="No se puede" onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.getByText("No se puede")).toBeTruthy();
    const a = screen.getByText("Ir") as HTMLButtonElement;
    expect(a.disabled).toBe(true);
    fireEvent.click(a);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
