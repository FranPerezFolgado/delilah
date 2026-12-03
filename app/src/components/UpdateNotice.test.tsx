// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../i18n";
import { UpdateNotice } from "./UpdateNotice";
import type { UpdateState } from "../updates";

function setup(state: UpdateState, installed?: string) {
  const dispatch = vi.fn();
  const view = render(<UpdateNotice state={state} dispatch={dispatch} installed={installed} />);
  return { dispatch, view };
}
/** The status-bar pill; clicking it opens (or closes) the panel. */
const open = () => {
  const p = document.querySelector<HTMLElement>(".un-pill")!;
  if (p.getAttribute("aria-expanded") !== "true") fireEvent.click(p);
};

beforeEach(() => setLanguage("es"));
afterEach(cleanup);

describe("UpdateNotice", () => {
  it("renders nothing when idle", () => {
    const { view } = setup({ kind: "idle" });
    expect(view.container.firstChild).toBeNull();
  });

  it("is a closed pill in the status bar, not a bar over the views", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    const p = document.querySelector(".un-pill")!;
    expect(p.textContent).toBe("Delilah 1.2.0 disponible");
    expect(p.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Actualizar")).toBeNull();
    expect(document.querySelector(".gn-bar")).toBeNull();
  });

  it("opens the panel with the notes and dispatches its buttons", () => {
    const { dispatch } = setup({ kind: "available", version: "1.2.0", notes: "**Nuevo** algo" });
    open();
    fireEvent.click(screen.getByText("Abrir novedades"));
    expect(screen.getByText("Nuevo").tagName).toBe("STRONG");
    fireEvent.click(screen.getByText("Actualizar"));
    expect(dispatch).toHaveBeenCalledWith({ type: "requestUpdate" });
    fireEvent.click(screen.getByText("Más tarde"));
    expect(dispatch).toHaveBeenCalledWith({ type: "later" });
  });

  it("Escape and a click outside close the panel", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Actualizar")).toBeNull();
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText("Actualizar")).toBeNull();
  });

  it("shows download progress in the pill, or an indeterminate one", () => {
    const { view } = setup({ kind: "downloading", version: "1.2.0", received: 50, total: 200 });
    expect(document.querySelector(".un-pill")!.textContent).toBe("Descargando… 25%");
    view.unmount();
    setup({ kind: "downloading", version: "1.2.0", received: 50, total: null });
    expect(document.querySelector(".un-pill")!.textContent).toBe("Descargando…");
  });

  it("shows installing", () => {
    setup({ kind: "installing", version: "1.2.0" });
    expect(screen.getByText("Instalando y reiniciando…")).toBeTruthy();
  });

  it("a failed update opens with the reason, Reintentar and Cerrar", () => {
    const { dispatch } = setup({ kind: "error", reason: "sin red", manual: true, version: "1.2.0" });
    expect(document.querySelector(".un-pill")!.className).toContain("un-err");
    expect(screen.getByText("No se pudo actualizar: sin red")).toBeTruthy();
    fireEvent.click(screen.getByText("Reintentar"));
    expect(dispatch).toHaveBeenCalledWith({ type: "retry" });
    fireEvent.click(screen.getByText("Cerrar"));
    expect(dispatch).toHaveBeenCalledWith({ type: "close" });
  });

  it("asks before stopping sessions with the panel already open", () => {
    const { dispatch } = setup({ kind: "confirmSessions", version: "1.2.0", notes: "", running: 2 });
    expect(screen.getByText("Hay 2 sesiones en marcha; se detendrán al actualizar")).toBeTruthy();
    fireEvent.click(screen.getByText("Actualizar ahora"));
    expect(dispatch).toHaveBeenCalledWith({ type: "now" });
    fireEvent.click(screen.getByText("Cuando terminen"));
    expect(dispatch).toHaveBeenCalledWith({ type: "whenIdle" });
    fireEvent.click(screen.getByText("Cancelar"));
    expect(dispatch).toHaveBeenCalledWith({ type: "cancel" });
  });

  it("uses the singular for one session", () => {
    setup({ kind: "confirmSessions", version: "1.2.0", notes: "", running: 1 });
    expect(screen.getByText("Hay 1 sesión en marcha; se detendrá al actualizar")).toBeTruthy();
  });

  it("waits for sessions to finish, with the details on click", () => {
    const { dispatch } = setup({ kind: "waiting", version: "1.2.0", notes: "", running: 3 });
    open();
    expect(screen.getByText("Se actualizará cuando terminen 3 sesiones")).toBeTruthy();
    fireEvent.click(screen.getByText("Actualizar ahora"));
    expect(dispatch).toHaveBeenCalledWith({ type: "now" });
    fireEvent.click(screen.getByText("Cancelar"));
    expect(dispatch).toHaveBeenCalledWith({ type: "cancel" });
  });

  it("shows the reason of a failed check, and a verification failure apart", () => {
    const { view } = setup({ kind: "error", reason: "sin red", manual: true });
    expect(screen.getByText("No se pudo buscar actualizaciones: sin red")).toBeTruthy();
    view.unmount();
    setup({ kind: "error", reason: "x", manual: true, version: "1.2.0" });
    expect(screen.queryByText("No se pudo buscar actualizaciones: x")).toBeNull();
  });

  it("says up to date with the installed version", () => {
    setup({ kind: "upToDate", manual: true }, "1.2.0");
    expect(screen.getByText("Delilah está al día (1.2.0)")).toBeTruthy();
  });

  it("offers Reintentar on a failed manual check too", () => {
    const { dispatch } = setup({ kind: "error", reason: "sin red", manual: true });
    fireEvent.click(screen.getByText("Reintentar"));
    expect(dispatch).toHaveBeenCalledWith({ type: "retry" });
  });

  it("has an accessible pill", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    const pill = screen.getByRole("button", { name: "Delilah 1.2.0 disponible" });
    expect(pill.getAttribute("aria-haspopup")).toBeNull();
    expect(pill.getAttribute("aria-expanded")).toBe("false");
  });

  it("the panel is a labelled group, not a dialog", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    open();
    const g = screen.getByRole("group", { name: "Delilah 1.2.0 disponible" });
    expect(g.className).toContain("un-panel");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape closes the panel and returns focus to the pill", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    open();
    screen.getByText("Actualizar").focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByText("Actualizar")).toBeNull();
    expect(document.activeElement).toBe(document.querySelector(".un-pill"));
  });

  it("Escape leaves the panel alone while a modal dialog is open", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    open();
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    fireEvent.keyDown(document, { key: "Escape" });
    modal.remove();
    expect(screen.queryByText("Actualizar")).not.toBeNull();
  });

  it("an outside mousedown still closes the panel", () => {
    setup({ kind: "available", version: "1.2.0", notes: "" });
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("group")).toBeNull();
  });
});
