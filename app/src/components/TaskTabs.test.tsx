// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { TaskTabs, hiddenTabs, type TaskTabItem } from "./TaskTabs";

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tabs: TaskTabItem[] = [
  { id: "task", kind: "task", label: "Tarea" },
  { id: "office", kind: "office", label: "Oficina", attention: true },
  { id: "project", kind: "project", label: "Proyecto" },
  { id: "s1", kind: "session", label: "Claude", dot: "run" },
  { id: "a.rs", kind: "file", label: "a.rs", closable: true },
  { id: "changes", kind: "changes", label: "Cambios", count: 3, closable: true },
  { id: "pr", kind: "pr", label: "PR" },
];
const setup = (active = "task") => {
  const f = { onSelect: vi.fn(), onClose: vi.fn(), onNewSession: vi.fn() };
  render(<TaskTabs tabs={tabs} active={active} {...f} />);
  return f;
};

it("is a tablist with the open tab selected", () => {
  setup("s1");
  const list = screen.getByRole("tablist");
  expect(within(list).getAllByRole("tab")).toHaveLength(7);
  expect(screen.getByRole("tab", { name: /Claude/ }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tab", { name: "Tarea" }).getAttribute("aria-selected")).toBe("false");
});

it("selects on click and shows the Cambios count", () => {
  const f = setup();
  fireEvent.click(screen.getByRole("tab", { name: /Cambios/ }));
  expect(f.onSelect).toHaveBeenCalledWith("changes");
  expect(screen.getByRole("tab", { name: /Cambios/ }).textContent).toContain("3");
});

it("only files and Cambios close", () => {
  const f = setup();
  expect(screen.queryByRole("button", { name: "Cerrar PR" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar a.rs" }));
  expect(f.onClose).toHaveBeenCalledWith("a.rs");
  fireEvent.click(screen.getByRole("button", { name: "Cerrar Cambios" }));
  expect(f.onClose).toHaveBeenCalledWith("changes");
});

it("+ Sesión offers Claude and Terminal with their shortcuts", () => {
  const f = setup();
  fireEvent.click(screen.getByRole("button", { name: "+ Sesión" }));
  const items = screen.getAllByRole("menuitem");
  expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining("Claude"), expect.stringContaining("Terminal")]);
  expect(items[0].textContent).toMatch(/T/);
  fireEvent.click(items[1]);
  expect(f.onNewSession).toHaveBeenCalledWith("terminal");
});

it("+ Sesión offers only Terminal when there is no agent", () => {
  render(<TaskTabs tabs={tabs} active="task" claude={false} onSelect={vi.fn()} onClose={vi.fn()} onNewSession={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "+ Sesión" }));
  expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([expect.stringContaining("Terminal")]);
});

it("hiddenTabs lists the tabs outside the scroll box", () => {
  const box = document.createElement("div");
  Object.defineProperty(box, "clientWidth", { value: 100 });
  const mk = (id: string, left: number) => {
    const el = document.createElement("div");
    el.dataset.tab = id;
    Object.defineProperty(el, "offsetLeft", { value: left });
    Object.defineProperty(el, "offsetWidth", { value: 40 });
    box.appendChild(el);
  };
  mk("a", 0);
  mk("b", 50);
  mk("c", 90);
  expect(hiddenTabs(box)).toEqual(["c"]);
});

it("no layout means no overflow menu", () => {
  setup();
  expect(screen.queryByRole("button", { name: /más/ })).toBeNull();
});

it("shows the Oficina tab with an attention dot only when an agent waits, and no close button", () => {
  setup();
  const tab = document.querySelector('[data-tab="office"]')!;
  expect(tab.querySelector(".ttab-attn")).not.toBeNull();
  expect(tab.querySelector(".ttab-x")).toBeNull();
});

it("marks an ended session tab as read-only and keeps it a normal tab", () => {
  const f = { onSelect: vi.fn(), onClose: vi.fn(), onNewSession: vi.fn() };
  render(
    <TaskTabs
      tabs={[{ id: "task", kind: "task", label: "Tarea" }, { id: "e1", kind: "session", label: "Plan", ended: true, closable: true }]}
      active="e1"
      {...f}
    />,
  );
  const tab = screen.getByRole("tab", { name: /Plan/ });
  expect(tab.closest(".ttab")!.className).toContain("ended");
  expect(within(tab).getByLabelText("solo lectura")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Tarea" }).closest(".ttab")!.className).not.toContain("ended");
  fireEvent.click(screen.getByRole("button", { name: "Cerrar Plan" }));
  expect(f.onClose).toHaveBeenCalledWith("e1");
});

it("keeps the new-session group out of the tab strip", () => {
  setup();
  const list = screen.getByRole("tablist");
  expect(within(list).queryByText("+ Sesión")).toBeNull();
  expect(list.contains(screen.getByRole("button", { name: "+ Sesión" }))).toBe(false);
});

it("names each session dot from its state", () => {
  const session = (id: string, over: Partial<TaskTabItem>): TaskTabItem => ({ id, kind: "session", label: id, ...over });
  render(
    <TaskTabs
      tabs={[
        session("w", { dot: "wait" }),
        session("r", { dot: "run" }),
        session("p", { dot: "pause" }),
        session("i", { dot: "neutral" }),
        session("e", { dot: "neutral", ended: true }),
        session("s", {}),
      ]}
      active="w"
      onSelect={() => {}}
      onClose={() => {}}
      onNewSession={() => {}}
    />,
  );
  const dot = (id: string) => document.querySelector(`[data-tab="${id}"] .ttab-dot`)!;
  expect(["w", "r", "p", "i", "e", "s"].map((id) => dot(id).getAttribute("aria-label"))).toEqual([
    "Te espera", "Trabajando", "En pausa", "Inactiva", "Terminada", null,
  ]);
  expect(dot("p").className).toContain("sdot");
  expect(dot("s").getAttribute("aria-hidden")).toBe("true");
});
