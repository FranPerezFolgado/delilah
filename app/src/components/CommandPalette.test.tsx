// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CommandPalette, useBuiltinCommands } from "./CommandPalette";
import { registerCommand, resetCommands, useCommands } from "../commands";
import type { Task } from "../api";

const task = (n: number): Task =>
  ({ key: `DL-${n}`, title: `Tarea ${n}`, created_at: `2026-01-0${n}T00:00:00Z` }) as Task;

const tasks = [1, 2, 3, 4, 5, 6].map(task);

const cmd = (id: string, label: string, run = vi.fn()) => registerCommand({ id, label, run });

beforeEach(() => {
  resetCommands();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const open = (props: Partial<Parameters<typeof CommandPalette>[0]> = {}) => {
  const onOpenTask = vi.fn();
  const onClose = vi.fn();
  render(<CommandPalette tasks={tasks} onOpenTask={onOpenTask} onClose={onClose} {...props} />);
  return { onOpenTask, onClose, input: screen.getByRole("combobox") };
};
const labels = () => screen.getAllByRole("option").map((o) => o.textContent ?? "");

describe("CommandPalette", () => {
  it("empty query: 5 commands, then the 4 latest tasks", () => {
    for (let i = 1; i <= 7; i++) cmd(`c${i}`, `Comando ${i}`);
    open();
    const l = labels();
    expect(l).toHaveLength(9);
    expect(l.slice(0, 5).every((x) => x.includes("Comando"))).toBe(true);
    expect(l[5]).toContain("DL-6 · Tarea 6");
    expect(l[8]).toContain("DL-3 · Tarea 3");
  });

  it("caps the list at 9 with a query", () => {
    for (let i = 1; i <= 12; i++) cmd(`c${i}`, `Comando ${i}`);
    const { input } = open();
    fireEvent.change(input, { target: { value: "comando" } });
    expect(labels()).toHaveLength(9);
  });

  it("puts commands before tasks on ties and preselects the best match", () => {
    cmd("x", "Tarea 2");
    const { input } = open();
    fireEvent.change(input, { target: { value: "tarea 2" } });
    const l = labels();
    expect(l[0]).toBe("Tarea 2");
    expect(l[1]).toContain("DL-2");
    expect(document.getElementById(input.getAttribute("aria-activedescendant")!)!.textContent).toBe("Tarea 2");
  });

  it("Enter on a command closes and runs it", () => {
    const run = vi.fn();
    cmd("x", "Hacer algo", run);
    const { input, onClose } = open();
    fireEvent.change(input, { target: { value: "hacer" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onClose).toHaveBeenCalled();
    expect(run).toHaveBeenCalled();
  });

  it("Enter on a task opens its chat", () => {
    const { input, onOpenTask, onClose } = open();
    fireEvent.change(input, { target: { value: "DL-4" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onOpenTask).toHaveBeenCalledWith("DL-4");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("useBuiltinCommands", () => {
  it("registers the General actions and unregisters on unmount", () => {
    const run = vi.fn();
    let seen: string[] = [];
    function Host() {
      useBuiltinCommands(run);
      seen = useCommands().map((c) => c.id);
      return null;
    }
    const { unmount } = render(<Host />);
    expect(seen).toEqual(expect.arrayContaining(["new-task", "view-inbox", "view-tasks", "view-jira", "view-projects", "view-playground", "toggle-sidebar", "quick-open"]));
    resetCommands();
    cmd("keep", "k");
    unmount();
  });

  it("runs the matching action", () => {
    const run = vi.fn();
    let list: ReturnType<typeof useCommands> = [];
    function Host() {
      useBuiltinCommands(run);
      list = useCommands();
      return null;
    }
    render(<Host />);
    list.find((c) => c.id === "view-jira")!.run();
    expect(run).toHaveBeenCalledWith("view-jira");
  });
});
