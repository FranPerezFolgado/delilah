// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setLanguage } from "../../i18n";
import { Palette, type PaletteEntry } from "./Palette";

const entries: PaletteEntry[] = [
  { id: "a", label: "Alfa" },
  { id: "b", label: "Beta", hint: "⌘B" },
  { id: "c", label: "Gamma" },
];

const setup = (list: PaletteEntry[] = entries) => {
  const onRun = vi.fn();
  const onClose = vi.fn();
  const onQueryChange = vi.fn();
  render(<Palette title="Paleta" placeholder="Buscar" entries={list} onRun={onRun} onClose={onClose} onQueryChange={onQueryChange} />);
  return { onRun, onClose, onQueryChange, input: screen.getByRole("combobox") };
};

const active = (input: HTMLElement) => document.getElementById(input.getAttribute("aria-activedescendant")!)!;

beforeEach(() => {
  setLanguage("es");
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  setLanguage("auto");
});

describe("Palette", () => {
  it("is a combobox over a listbox with aria-activedescendant", () => {
    const { input } = setup();
    const list = screen.getByRole("listbox");
    expect(input.getAttribute("aria-controls")).toBe(list.id);
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(active(input).textContent).toContain("Alfa");
    expect(active(input).getAttribute("aria-selected")).toBe("true");
  });

  it("moves with the arrows and wraps", () => {
    const { input } = setup();
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(active(input).textContent).toContain("Gamma");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(active(input).textContent).toContain("Alfa");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(active(input).textContent).toContain("Beta");
  });

  it("Home and End jump to the ends", () => {
    const { input } = setup();
    fireEvent.keyDown(input, { key: "End" });
    expect(active(input).textContent).toContain("Gamma");
    fireEvent.keyDown(input, { key: "Home" });
    expect(active(input).textContent).toContain("Alfa");
  });

  it("Enter runs the selected entry; Escape closes", () => {
    const { input, onRun, onClose } = setup();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRun).toHaveBeenCalledWith(entries[1]);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("clicking a row runs it", () => {
    const { onRun } = setup();
    fireEvent.click(screen.getAllByRole("option")[2]);
    expect(onRun).toHaveBeenCalledWith(entries[2]);
  });

  it("scrolls the selected row into view", () => {
    const { input } = setup();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("reports the query and goes back to the first entry", () => {
    const { input, onQueryChange } = setup();
    fireEvent.keyDown(input, { key: "End" });
    fireEvent.change(input, { target: { value: "g" } });
    expect(onQueryChange).toHaveBeenCalledWith("g");
    expect(active(input).textContent).toContain("Alfa");
  });

  it("announces the number of results", () => {
    setup();
    expect(screen.getByRole("status").textContent).toBe("3 resultados");
  });

  it("announces when there are none and Enter does nothing", () => {
    const { input, onRun } = setup([]);
    expect(screen.getByRole("status").textContent).toBe("Sin resultados");
    expect(input.getAttribute("aria-activedescendant")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRun).not.toHaveBeenCalled();
  });
});
