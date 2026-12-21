// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DEFAULT_PROJECT_SETTINGS, api, type Task } from "../api";
import { setLanguage } from "../i18n";
import { TaskHeader, type TaskHeaderProps } from "./TaskHeader";

vi.mock("../live", () => ({ on: () => () => {} }));

let width = 1200;
beforeEach(() => {
  setLanguage("es");
  width = 1200;
  vi.spyOn(api, "projects").mockResolvedValue([
    { name: "app", path: "/x", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS, preview_command: "npm run dev" },
  ]);
  vi.spyOn(api, "getPreview").mockResolvedValue(null);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
      }
      observe() {
        this.cb([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const task = (over: Partial<Task> = {}): Task =>
  ({
    key: "DEL-12",
    title: "Un título muy largo que no cabe",
    project: "app",
    workflow: "feature",
    phase: "plan",
    status: { type: "running" },
    saving_mode: false,
    autopilot: null,
    handoff: null,
    title_source: "initial",
    previous_title: null,
    branch_error: null,
    ...over,
  }) as Task;

function setup(over: Partial<TaskHeaderProps> = {}, t: Partial<Task> = {}) {
  const props: TaskHeaderProps = {
    task: task(t),
    sessions: [],
    owner: "DEL-12",
    hasWorkspace: true,
    showTree: false,
    onToggleTree: vi.fn(),
    onSavingMode: vi.fn(),
    onChanged: vi.fn(),
    onError: vi.fn(),
    ...over,
  };
  return { props, ...render(<TaskHeader {...props} />) };
}

it("shows the key (nowrap, mono) and the full title in its tooltip", () => {
  const { container } = setup();
  const key = container.querySelector(".th-key")!;
  expect(key.textContent).toBe("DEL-12");
  expect(key.className).toContain("mono");
  const h1 = container.querySelector("h1")!;
  expect(h1.textContent).toBe("Un título muy largo que no cabe");
  expect(h1.getAttribute("title")).toContain("Un título muy largo que no cabe");
});

it("renames on click + Enter, and refuses an empty title", async () => {
  const update = vi.spyOn(api, "updateTask").mockResolvedValue(task());
  const { container, props } = setup();
  fireEvent.click(container.querySelector("h1")!);
  const input = screen.getByLabelText("Título de la tarea");
  fireEvent.change(input, { target: { value: "  Nuevo  " } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(update).toHaveBeenCalledWith("DEL-12", { title: "Nuevo" });
  await waitFor(() => expect(props.onChanged).toHaveBeenCalled());

  fireEvent.click(container.querySelector("h1")!);
  fireEvent.change(screen.getByLabelText("Título de la tarea"), { target: { value: "   " } });
  fireEvent.keyDown(screen.getByLabelText("Título de la tarea"), { key: "Enter" });
  expect(update).toHaveBeenCalledTimes(1);
});

it("offers Antes: <old> · Restaurar after a rename", () => {
  const update = vi.spyOn(api, "updateTask").mockResolvedValue(task());
  const { container } = setup({}, { previous_title: "Viejo" });
  expect(container.querySelector(".th-before")!.textContent).toContain("Antes: Viejo");
  fireEvent.click(screen.getByText("Restaurar"));
  expect(update).toHaveBeenCalledWith("DEL-12", { title: "Viejo" });
});

it("row 1 has the key, the title, the status, the agent, the Fase n/5 indicator and the ⋯ menu", () => {
  const { container } = setup({ spec: { phase: "plan", dir: "specs/001-x", done: 0, total: 3, current: null } });
  const r1 = container.querySelector(".th-r1")!;
  expect(r1.querySelector(".badge")!.textContent).toBe("Trabajando");
  expect(r1.querySelector(".th-agent")!.textContent).toContain("Claude");
  expect(r1.querySelector(".phase-btn")!.textContent).toContain("Fase · 2/5");
  expect(r1.querySelector('[aria-label="Más acciones"]')).not.toBeNull();
  expect(r1.querySelector(".apchip")).toBeNull();
});

it("shows the Autopilot chip only when autopilot is on, and no Autopilot/Ahorro toggles", () => {
  const { container } = setup({}, { autopilot: { state: "running", since: "2026-10-21T10:00:00Z" } });
  expect(container.querySelector(".th-r1 .apchip")!.textContent).toBe("Autopiloto · 2/4");
  expect(screen.queryByRole("button", { name: "Autopiloto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Ahorro" })).toBeNull();
});

it("row 2 holds the tabs and, on the right, the session switch slot and the tree toggle", () => {
  const { container, props } = setup({ sessionSwitch: <span>SWITCH</span>, tabs: <div role="tablist">TABS</div> });
  const r2 = container.querySelector(".th-r2")!;
  expect(r2.querySelector(".th-tabs")!.textContent).toBe("TABS");
  expect(r2.querySelector(".th-end")!.textContent).toContain("SWITCH");
  const tree = screen.getByRole("button", { name: "Árbol de archivos" });
  expect(tree.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(tree);
  expect(props.onToggleTree).toHaveBeenCalled();
});

it("summarises a technical failure: the reason sits behind a Detalles disclosure", () => {
  const { container } = setup({}, { status: { type: "failed", reason: "fatal: /Users/x/.git/index.lock exists" } });
  const d = container.querySelector("details.th-reason")!;
  expect(d.querySelector("summary")!.textContent).toBe("Detalles");
  expect(d.querySelector("pre")!.textContent).toContain("index.lock");
  expect(container.querySelector(".th-r1 .badge")!.textContent).not.toContain("index.lock");
});

it("hides the tree toggle without a workspace", () => {
  setup({ hasWorkspace: false });
  expect(screen.queryByRole("button", { name: "Árbol de archivos" })).toBeNull();
});

it("has no Preview control in the header (it lives in the context panel)", async () => {
  setup();
  await Promise.resolve();
  expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
});

it("a done task shows Hecha, the PR chip and the date, and the Tarea hecha banner with both reopen actions", () => {
  const { container } = setup({ pr: { number: 7 }, doneAt: "2020-01-01T00:00:00Z" }, { status: { type: "done" } });
  expect(container.querySelector(".badge")!.textContent).toBe("Hecha");
  expect(container.querySelector(".prchip")!.textContent).toContain("#7");
  expect(container.querySelector(".th-when")!.textContent).not.toBe("");
  expect(screen.getByText("Tarea hecha")).not.toBeNull();
  screen.getByRole("button", { name: "Reabrir en Implementar" });
  screen.getByRole("button", { name: "Reabrir en Revisión" });
});

it("is compact at 960 or less, and full above", () => {
  width = 960;
  const narrow = setup();
  expect(narrow.container.querySelector(".th.compact")).not.toBeNull();
  narrow.unmount();
  width = 961;
  const wide = setup();
  expect(wide.container.querySelector(".th.compact")).toBeNull();
});

it("a parent task has the two-row header with its progress badge and no agent controls", () => {
  const { container } = setup(
    { sessionSwitch: <span>SWITCH</span>, tabs: <div role="tablist">TABS</div> },
    { kind: "parent_task", subtask_progress: { merged: 2, counted: 3, dropped: 0, ready: false }, autopilot: { state: "running", since: "2026-10-21T10:00:00Z" } },
  );
  expect(container.querySelector(".th-progress")!.textContent).toBe("Tarea padre · 2/3");
  expect(container.textContent).not.toContain("Trabajando");
  expect(container.querySelector(".th-r2 .th-tabs")!.textContent).toBe("TABS");
  expect(container.textContent).not.toContain("SWITCH");
  expect(container.querySelector(".th-agent")).toBeNull();
  expect(container.querySelector(".phase-btn")).toBeNull();
  expect(container.querySelector(".apchip")).toBeNull();
  expect(container.querySelector('[aria-label="Más acciones"]')).not.toBeNull();
});

it("a parent task with no counted subtask says so", () => {
  const { container } = setup({}, { kind: "parent_task" });
  expect(container.querySelector(".th-progress")!.textContent).toBe("Tarea padre · 0 subtareas");
});

it("a done parent task reopens from the banner with no phase", async () => {
  const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
  const setPhase = vi.spyOn(api, "setPhase").mockResolvedValue(task());
  const { props } = setup({}, { kind: "parent_task", status: { type: "done" } });
  fireEvent.click(screen.getByRole("button", { name: "Reabrir tarea" }));
  await waitFor(() => expect(props.onChanged).toHaveBeenCalled());
  expect(reopen).toHaveBeenCalledWith("DEL-12");
  expect(setPhase).not.toHaveBeenCalled();
});

it("a subtask has the normal header with «↳ PARENT» before the key", () => {
  const { container, props } = setup({ onOpenTask: vi.fn() }, { kind: "subtask", parent_task: "DEL-1" });
  const crumb = container.querySelector<HTMLButtonElement>(".th-parent button")!;
  expect(crumb.textContent).toBe("↳ DEL-1");
  expect(crumb.getAttribute("aria-label")).toBe("Subtarea de DEL-1");
  expect(crumb.compareDocumentPosition(container.querySelector(".th-key")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(crumb);
  expect(props.onOpenTask).toHaveBeenCalledWith("DEL-1");
  expect(container.textContent).toContain("Trabajando");
  expect(container.querySelector(".th-r2")).not.toBeNull();
  expect(container.querySelector(".th-agent")).not.toBeNull();
  expect(container.querySelector(".phase-btn")).not.toBeNull();
});

it("offers to push the parent task's branch again only when it is missing", async () => {
  const push = vi.spyOn(api, "pushBranch").mockResolvedValue(null);
  const none = setup({}, { kind: "parent_task" });
  expect(none.queryByText("Volver a subir la rama")).toBeNull();
  none.unmount();
  const { getByText, props } = setup({ branchMissing: true }, { kind: "subtask", parent_task: "DEL-1" });
  fireEvent.click(getByText("Volver a subir la rama"));
  expect(push).toHaveBeenCalledWith("DEL-1");
  await waitFor(() => expect(props.onChanged).toHaveBeenCalled());
});

it("has no ⑂ button: making a parent task lives in the ⋯ menu", () => {
  setup({}, { kind: "normal" });
  expect(screen.queryByRole("button", { name: "Tarea padre" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
  screen.getByRole("menuitem", { name: "Convertir en tarea padre" });
});
