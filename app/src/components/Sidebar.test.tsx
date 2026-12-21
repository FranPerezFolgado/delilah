// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { DEFAULT_PROJECT_SETTINGS, type Project, type Session, type Task, type TaskStatus } from "../api";
import { Sidebar } from "./Sidebar";
import { setLanguage } from "../i18n";

const web: Project = {
  name: "web",
  path: "/w/web",
  kind: "repo",
  workflow: "feature",
  settings: DEFAULT_PROJECT_SETTINGS,
};
const task = (key: string, status: TaskStatus): Task => ({
  created_at: "2026-01-01T00:00:00Z", finished_at: null, key,
  title: key,
  project: "web",
  workflow: "feature",
  phase: null,
  saving_mode: false, title_source: "initial", previous_title: null, branch_error: null,
  handoff: null,
  status,
});

type Extra = Partial<React.ComponentProps<typeof Sidebar>>;

function setup(tasks: Task[], sessions: Session[] = [], extra: Extra = {}) {
  const onDelete = vi.fn();
  const onIdea = vi.fn();
  const onOpenIdeas = vi.fn();
  const onView = vi.fn();
  const onToggleRail = vi.fn();
  const onSelect = vi.fn();
  const onDone = vi.fn();
  const view = render(
    <Sidebar
      view="tasks"
      onView={onView}
      tasks={tasks}
      projects={[web]}
      sessions={sessions}
      selected={null}
      onSelect={onSelect}
      onOpenSession={() => {}}
      onAsk={() => {}}
      onIdea={onIdea}
      onOpenIdeas={onOpenIdeas}
      onDelete={onDelete}
      onDone={onDone}
      onToggleRail={onToggleRail}
      waiting={0}
      {...extra}
    />,
  );
  const keys = () => [...view.container.querySelectorAll(".sb-taskrow .sb-key")].map((k) => k.textContent);
  return { ...view, keys, onDelete, onIdea, onOpenIdeas, onView, onToggleRail, onSelect, onDone };
}

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  localStorage.clear();
  setLanguage("en");
});

describe("Sidebar nav", () => {
  it("lists Bandeja, Tareas, Jira and Proyectos with shortcuts only in tooltips", () => {
    const { getByRole, container } = setup([task("PROJ-1", { type: "running" })], [], { waiting: 2 });
    for (const name of [/^Bandeja/, /^Tareas/, /^Jira/, /^Proyectos/]) expect(getByRole("button", { name })).toBeTruthy();
    expect(container.querySelector(".kbd")).toBeNull();
    expect(container.querySelector('[title^="Bandeja ("]')).not.toBeNull();
  });

  it("marks the inbox count as hot and the task count as neutral", () => {
    const { getByRole } = setup([task("PROJ-1", { type: "running" })], [], { waiting: 2 });
    expect(getByRole("button", { name: /^Bandeja/ }).querySelector(".cnt.hot")!.textContent).toBe("2");
    const tasks = getByRole("button", { name: /^Tareas/ }).querySelector(".cnt")!;
    expect(tasks.textContent).toBe("1");
    expect(tasks.classList.contains("hot")).toBe(false);
  });

  it("opens the board from Tareas, and is current only on the board", () => {
    const { getByRole, onView, unmount } = setup([]);
    fireEvent.click(getByRole("button", { name: /^Tareas/ }));
    expect(onView).toHaveBeenCalledWith("board");
    expect(getByRole("button", { name: /^Tareas/ }).getAttribute("aria-current")).toBeNull();
    unmount();
    const on = setup([], [], { view: "board" });
    expect(on.getByRole("button", { name: /^Tareas/ }).getAttribute("aria-current")).toBe("true");
  });

  it("has no + Tarea button; adding a project is the + next to Proyectos", () => {
    const onAddProject = vi.fn();
    const { getByRole, queryByRole } = setup([], [], { onAddProject });
    expect(queryByRole("button", { name: /^Tarea\b(?!s)/ })).toBeNull();
    fireEvent.click(getByRole("button", { name: "Añadir proyecto" }));
    expect(onAddProject).toHaveBeenCalled();
  });

  it("falls back to the Proyectos view for Añadir proyecto", () => {
    const { getByRole, onView } = setup([]);
    fireEvent.click(getByRole("button", { name: "Añadir proyecto" }));
    expect(onView).toHaveBeenCalledWith("projects");
  });

  it("collapses with the Plegar barra lateral button, shortcut in its tooltip", () => {
    const { getByRole, onToggleRail, container } = setup([]);
    fireEvent.click(getByRole("button", { name: "Plegar barra lateral" }));
    expect(onToggleRail).toHaveBeenCalled();
    expect(container.querySelector('[title^="Plegar barra lateral ("]')).not.toBeNull();
    expect(getByRole("button", { name: /^Ajustes/ })).toBeTruthy();
  });

  it("puts the fold button first and keeps it out of the foot, wide and rail", () => {
    for (const rail of [false, true]) {
      const { container, getByRole, onToggleRail, unmount } = setup([], [], { rail });
      const label = rail ? "Desplegar barra lateral" : "Plegar barra lateral";
      const first = container.querySelector<HTMLElement>("nav button, nav [tabindex]");
      expect(first?.getAttribute("aria-label")).toBe(label);
      expect(first?.closest(".sb-top")).not.toBeNull();
      expect(first?.getAttribute("title")).toMatch(new RegExp(`^${label} \\(`));
      expect(container.querySelector(".sb-foot")?.textContent).not.toContain("barra lateral");
      expect(container.querySelector(`.sb-foot [aria-label="${label}"]`)).toBeNull();
      expect(within(container.querySelector<HTMLElement>(".sb-foot")!).getByRole("button", { name: /^Ajustes/ })).toBeTruthy();
      fireEvent.click(getByRole("button", { name: label }));
      expect(onToggleRail).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it("keeps the focus on the fold button across the flip", () => {
    const base = {
      view: "tasks" as const, onView: () => {}, tasks: [], projects: [web], sessions: [], selected: null,
      onSelect: () => {}, onOpenSession: () => {}, onAsk: () => {}, onIdea: () => {}, onOpenIdeas: () => {},
      onDelete: () => {}, onDone: () => {}, onToggleRail: () => {}, waiting: 0,
    };
    const { getByRole, rerender } = render(<Sidebar {...base} />);
    getByRole("button", { name: "Plegar barra lateral" }).focus();
    rerender(<Sidebar {...base} rail />);
    expect(document.activeElement).toBe(getByRole("button", { name: "Desplegar barra lateral" }));
  });
});

describe("Sidebar project and task rows", () => {
  it("names the project button by the project, not its path", () => {
    const { getByRole } = setup([]);
    expect(getByRole("button", { name: "web" })).toBeTruthy();
  });

  it("puts the title first and the key in the row, with a tooltip of key, title and status", () => {
    const long = { ...task("PROJ-9", { type: "running" }), title: "A very long title that must end in an ellipsis in the sidebar" };
    const { container } = setup([long]);
    const row = container.querySelector(".sb-taskrow")!;
    expect(row.querySelector(".sb-title")!.textContent).toBe(long.title);
    expect(row.querySelector(".sb-key")!.textContent).toBe("PROJ-9");
    expect(row.querySelector(".sb-title")!.getAttribute("title")).toBe(`PROJ-9 · ${long.title} · Trabajando`);
    expect(row.querySelector(".sb-dot.run")).not.toBeNull();
  });

  it("marks the selected task row as current", () => {
    const { container } = setup([task("PROJ-1", { type: "running" })], [], { selected: "PROJ-1" });
    expect(container.querySelector(".sb-taskrow")!.getAttribute("aria-current")).toBe("true");
  });

  it("selects a task and a project", () => {
    const { container, getByRole, onSelect } = setup([task("PROJ-1", { type: "running" })]);
    fireEvent.click(container.querySelector(".sb-taskrow")!);
    expect(onSelect).toHaveBeenCalledWith("PROJ-1");
    fireEvent.click(getByRole("button", { name: "web" }));
    expect(onSelect).toHaveBeenCalledWith("@web");
  });

  it("counts done tasks as «N hechas»", () => {
    const { container } = setup([task("PROJ-1", { type: "done" }), task("PROJ-2", { type: "done" })]);
    expect(container.querySelector(".sb-done")!.textContent).toBe("2 hechas");
  });

  it("groups tasks without a project under «Sin proyecto»", () => {
    const orphan = { ...task("PROJ-5", { type: "running" }), project: null };
    const { getByRole } = setup([orphan]);
    expect(getByRole("button", { name: "Sin proyecto" })).toBeTruthy();
  });

  it("says the states of the folded «Sin proyecto» group in its name", () => {
    const orphan = { ...task("PROJ-5", { type: "running" }), project: null };
    const { getByRole } = setup([orphan]);
    fireEvent.click(getByRole("button", { name: "Sin proyecto" }));
    expect(getByRole("button", { name: /^Sin proyecto · / })).toBeTruthy();
  });

  it("asks Claude about the project from its hover action", () => {
    const onAsk = vi.fn();
    const { getByLabelText } = setup([], [], { onAsk });
    fireEvent.click(getByLabelText("Preguntar a Claude sobre web"));
    expect(onAsk).toHaveBeenCalledWith("web");
  });
});

describe("Sidebar backlog", () => {
  it("keeps backlog tasks folded apart, oldest first, after the work in progress", () => {
    const { getByRole, keys } = setup([
      task("PROJ-1", { type: "queued" }),
      task("PROJ-2", { type: "running" }),
      task("PROJ-3", { type: "queued" }),
      task("PROJ-4", { type: "waiting-for-user" }),
    ]);
    // Urgent first; the backlog is not pending work.
    expect(keys()).toEqual(["PROJ-4", "PROJ-2"]);
    const head = getByRole("button", { name: "Backlog · 2" });
    expect(head.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(head);
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(keys()).toEqual(["PROJ-4", "PROJ-2", "PROJ-1", "PROJ-3"]);
  });

  it("shows no backlog section without backlog tasks", () => {
    const { queryByRole } = setup([task("PROJ-2", { type: "running" })]);
    expect(queryByRole("button", { name: /^Backlog/ })).toBeNull();
  });
});

describe("Sidebar task menu", () => {
  const open = (tasks: Task[], extra: Extra = {}) => {
    const s = setup(tasks, [], extra);
    fireEvent.contextMenu(s.container.querySelector(".sb-taskrow")!);
    return s;
  };

  it("offers Abrir la tarea, Marcar como hecha and Eliminar tarea…", () => {
    const { getAllByRole } = open([task("PROJ-2", { type: "running" })]);
    expect(getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Abrir la tarea", "Marcar como hecha", "Eliminar tarea…"]);
  });

  it("opens the task and marks it done", () => {
    const tasks = [task("PROJ-2", { type: "running" })];
    const { getByRole, onSelect } = open(tasks);
    fireEvent.click(getByRole("menuitem", { name: "Abrir la tarea" }));
    expect(onSelect).toHaveBeenCalledWith("PROJ-2");
    const second = open(tasks, {});
    fireEvent.click(second.getAllByRole("menuitem", { name: "Marcar como hecha" })[0]);
    expect(second.onDone).toHaveBeenCalledWith(tasks[0]);
  });

  it("deletes only after the confirmation dialog", () => {
    const tasks = [task("PROJ-2", { type: "running" })];
    const { getByRole, onDelete } = open(tasks);
    fireEvent.click(getByRole("menuitem", { name: "Eliminar tarea…" }));
    expect(onDelete).not.toHaveBeenCalled();
    const dialog = getByRole("dialog");
    expect(dialog.textContent).toContain("PROJ-2");
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar tarea" }));
    expect(onDelete).toHaveBeenCalledWith(tasks[0]);
  });

  it("cancels the deletion", () => {
    const { getByRole, onDelete } = open([task("PROJ-2", { type: "running" })]);
    fireEvent.click(getByRole("menuitem", { name: "Eliminar tarea…" }));
    fireEvent.click(within(getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe("Sidebar rail", () => {
  it("renders the 56 px rail with icons named by their label and the project initial", () => {
    const { container, getByRole, onToggleRail, onSelect } = setup([task("PROJ-1", { type: "waiting-for-user" })], [], { rail: true, waiting: 1 });
    expect(container.querySelector("nav.sidebar.rail")).not.toBeNull();
    for (const name of ["Bandeja, 1 pendientes", "Tareas, 1 pendientes", "Jira", "Proyectos", "Ajustes"]) expect(getByRole("button", { name })).toBeTruthy();
    const initial = getByRole("button", { name: "web, 1 tareas, espera respuesta" });
    expect(initial.textContent).toBe("W");
    expect(initial.querySelector(".sb-hot")).not.toBeNull();
    fireEvent.click(initial);
    expect(onSelect).toHaveBeenCalledWith("@web");
    expect(container.querySelector(".sb-taskrow")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Desplegar barra lateral" }));
    expect(onToggleRail).toHaveBeenCalled();
  });
});

describe("Sidebar rail badges", () => {
  const badge = (c: HTMLElement, name: string) => c.querySelector(`[aria-label^="${name}"]`)!.parentElement!.querySelector(".cnt");

  it("shows a hot Inbox badge with the count, 99+ from 100, none at 0", () => {
    const a = setup([], [], { rail: true, waiting: 6 });
    const b = badge(a.container, "Bandeja")!;
    expect(b.textContent).toBe("6");
    expect(b.classList.contains("hot")).toBe(true);
    a.unmount();
    const c = setup([], [], { rail: true, waiting: 100 });
    expect(badge(c.container, "Bandeja")!.textContent).toBe("99+");
    c.unmount();
    const d = setup([], [], { rail: true, waiting: 0 });
    expect(badge(d.container, "Bandeja")).toBeNull();
  });

  it("shows a neutral Tareas badge with the total, none at 0", () => {
    const a = setup(Array.from({ length: 8 }, (_, i) => task(`PROJ-${i + 1}`, { type: "running" })), [], { rail: true });
    const b = badge(a.container, "Tareas")!;
    expect(b.textContent).toBe("8");
    expect(b.classList.contains("hot")).toBe(false);
    a.unmount();
    const c = setup([], [], { rail: true });
    expect(badge(c.container, "Tareas")).toBeNull();
  });

  it("names items with counts in aria-label and title, others keep the plain name", () => {
    const { getByRole } = setup([task("PROJ-1", { type: "waiting-for-user" })], [], { rail: true, waiting: 6 });
    const inbox = getByRole("button", { name: "Bandeja, 6 pendientes" });
    expect(inbox.getAttribute("title")).toContain("Bandeja, 6 pendientes");
    const proj = getByRole("button", { name: "web, 1 tareas, espera respuesta" });
    expect(proj.getAttribute("title")).toBe("web, 1 tareas, espera respuesta");
    expect(proj.getAttribute("data-n")).toBe("1");
    expect(proj.querySelector(".sb-hot")).not.toBeNull();
    expect(getByRole("button", { name: "Jira" })).toBeTruthy();
  });

  it("keeps the project name plain when nothing waits", () => {
    const { getByRole } = setup([task("PROJ-1", { type: "running" })], [], { rail: true });
    expect(getByRole("button", { name: "web" })).toBeTruthy();
  });
});

describe("Sidebar ideas", () => {
  it("starts an idea conversation from the project's «Nueva tarea en este proyecto» button", () => {
    const { getByLabelText, onIdea } = setup([]);
    fireEvent.click(getByLabelText("Nueva tarea en web"));
    expect(onIdea).toHaveBeenCalledWith("web");
  });

  const idea = (id: string, state = "waiting") => ({ id, task: "@web", kind: "claude", label: "Idea " + id, primary: false, closed: false, live: true, read_only: false, state, conversation: true }) as unknown as Session;
  const ro = { id: "r1", task: "@web", kind: "claude", label: "Ask", primary: false, closed: false, live: true, read_only: true, state: "idle", conversation: false } as unknown as Session;
  const rows = (c: HTMLElement) => [...c.querySelectorAll(".sb-row:not(.sb-fold)")];

  it("shows no Ideas row without idea conversations", () => {
    const { container } = setup([], [ro]);
    expect(container.querySelector(".ideas")).toBeNull();
  });

  it("shows one Ideas · N row for the ideas", () => {
    const { container } = setup([], [idea("a")]);
    expect(container.querySelector(".ideas")!.textContent).toContain("Ideas · 1");
  });

  it("collapses many ideas into one first row, leaving other sessions alone", () => {
    const { container } = setup([], [ro, idea("a"), idea("b"), idea("c")]);
    const r = rows(container);
    expect(r[0].classList.contains("ideas")).toBe(true);
    expect(r[0].textContent).toContain("Ideas · 3");
    expect(r.length).toBe(2);
    expect(r[1].textContent).toContain("Ask");
  });

  it("opens the project's ideas, only the ideas and in list order", () => {
    const { getByRole, onOpenIdeas } = setup([], [idea("a"), ro, idea("b"), idea("c")]);
    fireEvent.click(getByRole("button", { name: "Ideas de web (3) · Te espera" }));
    expect(onOpenIdeas).toHaveBeenCalledTimes(1);
    expect(onOpenIdeas).toHaveBeenCalledWith("@web", [idea("a"), idea("b"), idea("c")]);
  });

  it("shows the idea icon on the row", () => {
    const { container } = setup([], [idea("a")]);
    expect(container.querySelector(".ideas svg.idea")).not.toBeNull();
  });

  it("puts a dot on the left of conversation rows", () => {
    const live = { ...ro, read_only: false, state: "waiting" } as unknown as Session;
    const { container } = setup([], [live]);
    expect(container.querySelector(".sb-row .row-lead .sb-dot.wait")).not.toBeNull();
  });

  it("orders the Ideas row, then other sessions, then tasks", () => {
    const { container } = setup([task("PROJ-1", { type: "running" })], [ro, idea("a")]);
    const r = rows(container);
    expect(r.length).toBe(3);
    expect(r[0].classList.contains("ideas")).toBe(true);
    expect(r[1].textContent).toContain("Ask");
    expect(r[2].querySelector(".sb-key")!.textContent).toBe("PROJ-1");
  });

  it("hides the rows with the folded project, whose count still includes ideas and is hot", () => {
    const { container, getByLabelText } = setup([task("PROJ-1", { type: "running" })], [ro, idea("a"), idea("b")]);
    fireEvent.click(getByLabelText("Plegar web"));
    expect(container.querySelector(".ideas")).toBeNull();
    const count = container.querySelector(".sb-head .sb-count")!;
    expect(count.textContent).toBe("4");
    expect(count.classList.contains("hot")).toBe(true);
  });
});

describe("Sidebar at scale", () => {
  const many = Array.from({ length: 8 }, (_, i) => task(`PROJ-${i + 1}`, { type: "running" }));

  it("shows 6 tasks per project and expands the rest", () => {
    const { keys, getByRole } = setup(many);
    expect(keys().length).toBe(6);
    fireEvent.click(getByRole("button", { name: "Mostrar 2 más" }));
    expect(keys().length).toBe(8);
    fireEvent.click(getByRole("button", { name: "Mostrar menos" }));
    expect(keys().length).toBe(6);
  });

  it("keeps the current task visible even past the cap", () => {
    const { keys, getByRole } = setup(many, [], { selected: "PROJ-8" });
    expect(keys()).toEqual(["PROJ-1", "PROJ-2", "PROJ-3", "PROJ-4", "PROJ-5", "PROJ-6", "PROJ-8"]);
    fireEvent.click(getByRole("button", { name: "Mostrar 1 más" }));
    expect(keys().length).toBe(8);
  });

  it("lists tasks that need you first, then running, then the rest, however late they arrive", () => {
    const list = [
      task("PROJ-1", { type: "failed", reason: "x" } as TaskStatus),
      task("PROJ-2", { type: "running" }),
      task("PROJ-3", { type: "waiting-for-user" }),
      task("PROJ-4", { type: "running" }),
      task("PROJ-5", { type: "waiting-for-user" }),
    ];
    const { keys } = setup(list);
    expect(keys()).toEqual(["PROJ-3", "PROJ-5", "PROJ-2", "PROJ-4", "PROJ-1"]);
  });

  it("shows the most urgent ones and a «Ver las N tareas…» row that opens the board", () => {
    const late = [...many, task("PROJ-9", { type: "waiting-for-user" })];
    const { keys, getByRole, onView } = setup(late);
    expect(keys()[0]).toBe("PROJ-9");
    expect(keys().length).toBe(6);
    fireEvent.click(getByRole("button", { name: "Ver las 3 tareas…" }));
    expect(onView).toHaveBeenCalledWith("board");
  });

  it("reads «Ver la tarea…» when a single task is left out", () => {
    const { getByRole } = setup(many.slice(0, 7));
    expect(getByRole("button", { name: "Ver la tarea…" })).toBeTruthy();
  });

  it("has no «Ver las N tareas…» row when every task fits", () => {
    const { queryByRole } = setup(many.slice(0, 3));
    expect(queryByRole("button", { name: /Ver las/ })).toBeNull();
  });

  it("filters tasks by title or key", () => {
    const { keys, getByLabelText } = setup(many);
    fireEvent.change(getByLabelText("Filtrar tareas"), { target: { value: "proj-8" } });
    expect(keys()).toEqual(["PROJ-8"]);
  });

  it("shows a count and status dots on a folded project", () => {
    const { getByRole, container } = setup(many);
    fireEvent.click(getByRole("button", { name: "Plegar web" }));
    expect(container.querySelector(".sb-count")!.textContent).toBe("8");
    expect(container.querySelectorAll(".sb-dots .sb-dot").length).toBe(1);
  });

  it("shows the task count on the rail initial", () => {
    const { container } = setup(many, [], { rail: true });
    expect(container.querySelector(".sb-initial")!.getAttribute("data-n")).toBe("8");
  });
});

describe("Sidebar playground", () => {
  it("opens the playground from its nav button", () => {
    const { getByText, onView } = setup([]);
    fireEvent.click(getByText("Playground"));
    expect(onView).toHaveBeenCalledWith("playground");
  });

  it("has a rail button for the playground", () => {
    const { getByRole, onView } = setup([], [], { rail: true });
    fireEvent.click(getByRole("button", { name: "Playground" }));
    expect(onView).toHaveBeenCalledWith("playground");
  });
});

describe("Sidebar parent tasks and subtasks", () => {
  const parent = (key: string, merged: number, counted: number): Task => ({
    ...task(key, { type: "running" }), kind: "parent_task", subtask_progress: { merged, counted, dropped: 0, ready: false },
  });
  const sub = (key: string, of: string, status: TaskStatus = { type: "running" }): Task => ({
    ...task(key, status), kind: "subtask", parent_task: of,
  });

  it("nests subtasks under their parent task with an N/M badge", () => {
    const { container, keys } = setup([parent("P-1", 1, 3), sub("S-1", "P-1"), sub("S-2", "P-1", { type: "queued" }), task("N-1", { type: "running" })]);
    expect(keys()).toEqual(["P-1", "S-1", "S-2", "N-1"]);
    const nest = container.querySelector(".sb-subtasks")!;
    expect([...nest.querySelectorAll(".sb-key")].map((k) => k.textContent)).toEqual(["S-1", "S-2"]);
    expect(container.querySelector(".sb-taskrow .sb-count")!.textContent).toBe("1/3");
  });

  it("folds and unfolds the subtasks of a parent task", () => {
    const { getByRole, container } = setup([parent("P-1", 0, 1), sub("S-1", "P-1")]);
    fireEvent.click(getByRole("button", { name: "Plegar P-1" }));
    expect(container.querySelector(".sb-subtasks")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Desplegar P-1" }));
    expect(container.querySelector(".sb-subtasks")).not.toBeNull();
  });

  it("shows a subtask whose parent task is not listed at top level", () => {
    const { container, keys } = setup([sub("S-1", "GONE-1")]);
    expect(keys()).toEqual(["S-1"]);
    expect(container.querySelector(".sb-subtasks")).toBeNull();
  });
});

describe("Sidebar task list focus", () => {
  const props = (tasks: Task[]) => ({
    view: "tasks" as const, onView: () => {}, tasks, projects: [web], sessions: [], selected: null,
    onSelect: () => {}, onOpenSession: () => {}, onAsk: () => {}, onIdea: () => {}, onOpenIdeas: () => {},
    onDelete: () => {}, onDone: () => {}, onToggleRail: () => {}, waiting: 0,
  });
  const rowOf = (c: HTMLElement, key: string) =>
    [...c.querySelectorAll<HTMLElement>(".sb-taskrow")].find((r) => r.querySelector(".sb-key")?.textContent === key)!;
  const three = [task("A-1", { type: "running" }), task("A-2", { type: "running" }), task("A-3", { type: "running" })];

  it("keeps focus on the same task when a refresh reorders the rows", () => {
    const { container, rerender } = render(<Sidebar {...props(three)} />);
    rowOf(container, "A-2").focus();
    rerender(<Sidebar {...props([three[2], three[1], three[0]])} />);
    expect(document.activeElement).toBe(rowOf(container, "A-2"));
  });

  it("moves focus to the next row when the focused one disappears", () => {
    const { container, rerender } = render(<Sidebar {...props(three)} />);
    rowOf(container, "A-2").focus();
    rerender(<Sidebar {...props([three[0], three[2]])} />);
    expect(document.activeElement).toBe(rowOf(container, "A-3"));
  });

  it("moves focus to the previous row when the last one disappears", () => {
    const { container, rerender } = render(<Sidebar {...props(three)} />);
    rowOf(container, "A-3").focus();
    rerender(<Sidebar {...props([three[0], three[1]])} />);
    expect(document.activeElement).toBe(rowOf(container, "A-2"));
  });

  it("moves focus to the container when the only row disappears", () => {
    const { container, rerender } = render(<Sidebar {...props([three[0]])} />);
    rowOf(container, "A-1").focus();
    rerender(<Sidebar {...props([])} />);
    expect(document.activeElement).not.toBe(document.body);
    expect(container.contains(document.activeElement)).toBe(true);
  });
});

describe("Sidebar single-line titles", () => {
  const long = "T".repeat(120);
  const titled = (key: string, status: TaskStatus, extra: Partial<Task> = {}): Task => ({ ...task(key, status), title: long, ...extra });
  const withTitle = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(".sb-title[title]")];

  it("gives every nav item a title equal to its label (plus shortcut)", () => {
    const { container } = setup([]);
    for (const name of ["Bandeja", "Tareas", "Jira", "Proyectos", "Ajustes"]) {
      const el = withTitle(container).find((e) => e.textContent === name);
      expect(el, name).toBeTruthy();
      expect(el!.title.startsWith(name)).toBe(true);
    }
  });

  it("titles the project head and «Sin proyecto» with their full text", () => {
    const { container } = setup([task("A-1", { type: "running" }), { ...task("B-1", { type: "running" }), project: null }]);
    const texts = withTitle(container).filter((e) => e.closest(".sb-head"));
    expect(texts.map((e) => e.title)).toEqual(["web", "Sin proyecto"]);
    for (const e of texts) expect(e.title).toBe(e.textContent);
  });

  it("titles session, idea, task and subtask rows with the full text", () => {
    const idea = { id: "i1", task: "@web", kind: "claude", label: long, primary: false, closed: false, live: true, read_only: false, state: "idle", conversation: true } as unknown as Session;
    const ro = { ...idea, id: "r1", conversation: false, read_only: true } as unknown as Session;
    const sess = { ...ro, id: "s1", read_only: false } as unknown as Session;
    const parent = titled("P-1", { type: "running" }, { kind: "parent_task", subtask_progress: { merged: 1, counted: 2, dropped: 0, ready: false } });
    const kid = titled("P-2", { type: "running" }, { kind: "subtask", parent_task: "P-1" });
    const { container } = setup([parent, kid], [idea, sess]);
    const titles = withTitle(container).map((e) => e.title);
    expect(titles.some((x) => x.includes("Ideas"))).toBe(true);
    expect(titles).toContain(long);
    expect(titles.filter((x) => x.includes(long) && x.startsWith("P-")).length).toBe(2);
    for (const e of withTitle(container)) expect(e.title.length).toBeGreaterThan(0);
  });

  it("keeps the trailing lock and count next to a 120-character title", () => {
    const ro = { id: "r1", task: "@web", kind: "claude", label: long, primary: false, closed: false, live: true, read_only: true, state: "idle", conversation: false } as unknown as Session;
    const parent = titled("P-1", { type: "running" }, { kind: "parent_task", subtask_progress: { merged: 1, counted: 2, dropped: 0, ready: false } });
    const { container } = setup([parent], [ro]);
    expect(container.querySelector(".sb-row .sb-lock")).not.toBeNull();
    expect(container.querySelector(".sb-taskrow .sb-count")!.textContent).toBe("1/2");
  });
});

describe("Sidebar status without colour", () => {
  const session = (over: Partial<Session> = {}): Session => ({
    effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id: "s1", task: "@web", kind: "claude", label: "Claude", primary: true, closed: false, live: true, read_only: false,
    state: "waiting", conversation: false, step: null, ...over,
  });
  const pr = { task: "PROJ-1", number: 1, state: "open" as const, draft: false, ci: "failure" as const, review_decision: null, count: 1 };

  it("names a task row with its key, title and status", () => {
    const { getByRole } = setup([task("PROJ-1", { type: "failed", reason: "x" })]);
    const row = getByRole("button", { name: "PROJ-1 · PROJ-1 · Error · Claude" });
    expect(row.querySelector(".sdot.sb-dot.err")).not.toBeNull();
  });

  it("adds the PR badge's label to the row name", () => {
    const { getByRole } = setup([task("PROJ-1", { type: "running" })], [], { prs: [pr] });
    expect(getByRole("button", { name: "PROJ-1 · PROJ-1 · Trabajando · Claude · Abierta · CI fallido" })).toBeTruthy();
  });

  it("names session dots", () => {
    const { getByRole } = setup([], [session()]);
    expect(getByRole("img", { name: "Te espera" }).className).toContain("sb-dot");
  });

  it("names the folded summary dots and says the states in the project header", () => {
    const { getByRole } = setup([task("PROJ-1", { type: "running" }), task("PROJ-2", { type: "failed", reason: "x" })]);
    fireEvent.click(getByRole("button", { name: "Plegar web" }));
    const head = getByRole("button", { name: "web · Trabajando, Error" });
    expect(within(head).getByTitle("Trabajando").className).toContain("sdot");
    expect(within(head).getByTitle("Error").className).toContain("err");
  });

  it("says a waiting session in the folded project header", () => {
    const { getByRole } = setup([], [session()]);
    fireEvent.click(getByRole("button", { name: "Plegar web" }));
    expect(getByRole("button", { name: "web · Te espera" })).toBeTruthy();
  });

  it("says in the ideas row that an idea waits", () => {
    const { getByRole } = setup([], [session({ conversation: true })]);
    expect(getByRole("button", { name: "Ideas de web (1) · Te espera" })).toBeTruthy();
  });
});

describe("Sidebar empty project", () => {
  it("says «Sin tareas» when the project has nothing", () => {
    const { getByText } = setup([]);
    expect(getByText("Sin tareas")).toBeTruthy();
  });

  it.each([
    ["an active task", [task("PROJ-1", { type: "running" })], []],
    ["a backlog task", [task("PROJ-1", { type: "queued" })], []],
    ["a done task", [task("PROJ-1", { type: "done" })], []],
    ["a session", [], [{ id: "s1", task: "@web", label: "Claude", live: true, state: "working", conversation: false } as Session]],
  ])("does not with %s", (_, tasks, sessions) => {
    const { queryByText } = setup(tasks as Task[], sessions as Session[]);
    expect(queryByText("Sin tareas")).toBeNull();
  });
});
