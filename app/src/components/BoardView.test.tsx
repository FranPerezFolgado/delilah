// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setLanguage } from "../i18n";
import { api, type Project, type SpecSummary, type Task } from "../api";
import { BoardView } from "./BoardView";

beforeEach(() => {
  setLanguage("es");
  vi.spyOn(api, "preference").mockResolvedValue(null as never);
  vi.spyOn(api, "jira").mockResolvedValue({ settings: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const task = (key: string, over: Partial<Task> = {}): Task =>
  ({ key, title: `Title ${key}`, project: "alpha", phase: "plan", status: { type: "running" }, workflow: "w", saving_mode: false, ...over }) as Task;
const proj = (name: string) => ({ name }) as Project;
const specs: Record<string, SpecSummary> = {};

const setup = (tasks: Task[], extra: Record<string, unknown> = {}) => {
  const onOpen = vi.fn();
  const onNewTask = vi.fn();
  render(<BoardView tasks={tasks} specs={specs} projects={[proj("alpha"), proj("beta")]} onOpen={onOpen} onNewTask={onNewTask} {...extra} />);
  return { onOpen, onNewTask };
};

it("renders Backlog, four phases and Hecha", () => {
  setup([task("A-1")]);
  for (const n of ["Backlog", "Especificación", "Plan", "Implementación", "Revisión", "Hecha"]) {
    expect(screen.getByRole("region", { name: n })).not.toBeNull();
  }
});

it("folds empty phase columns", () => {
  setup([task("A-1")]);
  expect(screen.getByRole("region", { name: "Plan" }).className).not.toContain("folded");
  expect(screen.getByRole("region", { name: "Revisión" }).className).toContain("folded");
  expect(screen.getByRole("region", { name: "Backlog" }).className).not.toContain("folded");
});

it("a card is an article with key and title, status text and mini bars", () => {
  const { onOpen } = setup([task("A-1")]);
  const card = screen.getByRole("article", { name: "A-1 Title A-1" });
  expect(within(card).getByText("Trabajando")).not.toBeNull();
  expect(card.querySelector(".bars.mini")).not.toBeNull();
  fireEvent.click(within(card).getByRole("button", { name: "A-1 Title A-1" }));
  expect(onOpen).toHaveBeenCalledWith("A-1");
});

it("Backlog and Hecha cards have no phase bars", () => {
  setup([task("A-1", { status: { type: "queued" } }), task("A-2", { status: { type: "done" } })]);
  expect(screen.getByRole("article", { name: "A-1 Title A-1" }).querySelector(".bars")).toBeNull();
  expect(screen.getByRole("article", { name: "A-2 Title A-2" }).querySelector(".bars")).toBeNull();
});

it("filters by project", () => {
  setup([task("A-1"), task("B-1", { project: "beta" })]);
  fireEvent.click(screen.getByRole("radio", { name: "beta" }));
  expect(screen.queryByRole("article", { name: "A-1 Title A-1" })).toBeNull();
  expect(screen.getByRole("article", { name: "B-1 Title B-1" })).not.toBeNull();
});

it("statusFilter keeps only that status and can be cleared", () => {
  const onClear = vi.fn();
  setup([task("A-1"), task("A-2", { status: { type: "waiting-for-user" } })], { statusFilter: "wait", onClearStatusFilter: onClear });
  expect(screen.queryByRole("article", { name: "A-1 Title A-1" })).toBeNull();
  expect(screen.getByRole("article", { name: "A-2 Title A-2" })).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Estado/ }));
  expect(onClear).toHaveBeenCalled();
});

it("Nueva tarea is primary", () => {
  const { onNewTask } = setup([task("A-1")]);
  const b = screen.getByRole("button", { name: "Nueva tarea" });
  expect(b.className).toContain("b-p");
  fireEvent.click(b);
  expect(onNewTask).toHaveBeenCalled();
});

it("a waiting card shows the ask preview and Responder", () => {
  const { onOpen } = setup([task("A-1", { status: { type: "waiting-for-user" } })], { asks: { "A-1": "Which database?" } });
  expect(screen.getByText("Which database?")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Responder" }));
  expect(onOpen).toHaveBeenCalledWith("A-1");
});

it("Hecha shows the merged PR chip and the date", () => {
  setup([task("A-1", { status: { type: "done" } })], {
    prs: [{ task: "A-1", state: "merged", draft: false, ci: "none", review_decision: null, count: 1, number: 7 }],
    finished: { "A-1": new Date().toISOString() },
  });
  const card = screen.getByRole("article", { name: "A-1 Title A-1" });
  expect(within(card).getByText("#7")).not.toBeNull();
  expect(within(card).getByText("Fusionada")).not.toBeNull();
  expect(within(card).getByText("hace un momento")).not.toBeNull();
});

it("autopilot shows a small icon with its state in the tooltip", () => {
  setup([task("A-1", { autopilot: { state: "paused", reason: "límite", since: "2026-01-01T00:00:00Z" } })]);
  expect(screen.getByRole("img", { name: "Autopiloto en pausa: límite" })).not.toBeNull();
});

it("folds long columns behind «N más»", () => {
  setup(Array.from({ length: 15 }, (_, i) => task(`A-${i + 1}`)));
  expect(screen.getAllByRole("article").length).toBe(12);
  fireEvent.click(screen.getByRole("button", { name: "3 más" }));
  expect(screen.getAllByRole("article").length).toBe(15);
});

it("mounts the first-run checklist with no projects", async () => {
  render(<BoardView tasks={[]} specs={specs} projects={[]} onOpen={() => {}} onNewTask={() => {}} />);
  expect(await screen.findByText("Primeros pasos")).not.toBeNull();
});

it("shows a skeleton while loading", () => {
  setup([], { loading: true });
  expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
  expect(screen.queryByRole("region", { name: "Plan" })).toBeNull();
});

it("shows a hint with the number of columns cut off at the right edge and scrolls on click", () => {
  const defs = [
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetLeft"),
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
  ];
  const isBoard = (el: HTMLElement) => el.classList.contains("board");
  const isCol = (el: HTMLElement) => el.classList.contains("col");
  const index = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return isBoard(this) ? 700 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return isCol(this) ? 220 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", { configurable: true, get() { return isCol(this) ? index(this) * 232 : 0; } });
  const scrollBy = vi.fn();
  HTMLElement.prototype.scrollBy = scrollBy;
  try {
    setup([task("A-1")]);
    // 6 columns at 232 px: the 4th ends at 916 > 701, so columns 4, 5 and 6 are cut.
    const hint = screen.getByRole("button", { name: /columnas más/ });
    expect(hint.textContent).toBe("3 columnas más ›");
    fireEvent.click(hint);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: 700 }));
  } finally {
    ["clientWidth", "offsetLeft", "offsetWidth"].forEach((k, i) => {
      if (defs[i]) Object.defineProperty(HTMLElement.prototype, k, defs[i]!);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
    });
  }
});

it("has no hint when every column fits", () => {
  setup([task("A-1")]);
  expect(screen.queryByRole("button", { name: /columnas más/ })).toBeNull();
});

it("each card shows its own task's PR, never another task's", () => {
  setup([task("A-1", { status: { type: "done" } }), task("A-2", { status: { type: "running" } })], {
    prs: [
      { task: "A-2", state: "open", draft: false, ci: "failure", review_decision: null, count: 1, number: 14 },
      { task: "A-1", state: "merged", draft: false, ci: "success", review_decision: null, count: 1, number: 12 },
    ],
  });
  const done = screen.getByRole("article", { name: "A-1 Title A-1" });
  expect(within(done).getByText("#12")).not.toBeNull();
  expect(within(done).queryByText("#14")).toBeNull();
  expect(within(screen.getByRole("article", { name: "A-2 Title A-2" })).getByText("#14")).not.toBeNull();
});

it("one hidden column reads in the singular", () => {
  const defs = ["clientWidth", "offsetLeft", "offsetWidth"].map((k) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, k));
  const isBoard = (el: HTMLElement) => el.classList.contains("board");
  const isCol = (el: HTMLElement) => el.classList.contains("col");
  const index = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return isBoard(this) ? 1160 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return isCol(this) ? 220 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", { configurable: true, get() { return isCol(this) ? index(this) * 232 : 0; } });
  try {
    setup([task("A-1")]);
    // only the 6th column (ends at 1380 > 1161) is cut
    expect(screen.getByRole("button", { name: /columna más/ }).textContent).toBe("1 columna más ›");
  } finally {
    ["clientWidth", "offsetLeft", "offsetWidth"].forEach((k, i) => {
      if (defs[i]) Object.defineProperty(HTMLElement.prototype, k, defs[i]!);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
    });
  }
});

it("the card has no nested interactive controls: the title button and Responder are siblings", () => {
  setup([task("A-1", { status: { type: "waiting-for-user" } })]);
  const card = screen.getByRole("article", { name: "A-1 Title A-1" });
  expect(card.getAttribute("role")).toBeNull();
  expect(card.getAttribute("tabindex")).toBeNull();
  const buttons = within(card).getAllByRole("button");
  expect(buttons.map((b) => b.textContent)).toEqual(["Title A-1", "Responder"]);
  for (const b of buttons) expect(b.querySelector("button, a, [role=button], [role=link]")).toBeNull();
  expect(within(card).queryByRole("link")).toBeNull();
});

it("the title button opens the task with Enter and Space (native button) and carries the full title on hover", () => {
  const { onOpen } = setup([task("A-1", { title: "A very long title that must be cut" })]);
  const b = screen.getByRole("button", { name: "A-1 A very long title that must be cut" });
  expect(b.getAttribute("title")).toBe("A very long title that must be cut");
  expect(b.tagName).toBe("BUTTON");
  fireEvent.click(b);
  expect(onOpen).toHaveBeenCalledWith("A-1");
});

it("shows «N esperan» in the header and filters to the waiting tasks", () => {
  setup([task("A-1"), task("A-2", { status: { type: "waiting-for-user" } }), task("A-3", { status: { type: "waiting-for-user" } })]);
  const head = document.querySelector(".board-head") as HTMLElement;
  const ctl = within(head).getByRole("button", { name: /2 esperan/ });
  expect(ctl.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(ctl);
  expect(ctl.getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("article", { name: "A-1 Title A-1" })).toBeNull();
  expect(screen.getByRole("article", { name: "A-2 Title A-2" })).not.toBeNull();
  fireEvent.click(ctl);
  expect(screen.getByRole("article", { name: "A-1 Title A-1" })).not.toBeNull();
});

it("no «N esperan» control and no banner when nothing waits", () => {
  setup([task("A-1")], { onOpenInbox: () => {} });
  expect(screen.queryByRole("button", { name: /esperan/ })).toBeNull();
  expect(document.querySelector(".board-banner")).toBeNull();
});

it("one attention banner counts waiting tasks and goes to the Inbox", () => {
  const onOpenInbox = vi.fn();
  setup([task("A-1", { status: { type: "waiting-for-user" } }), task("A-2", { status: { type: "waiting-for-user" } })], { onOpenInbox });
  const banners = document.querySelectorAll(".board-banner");
  expect(banners.length).toBe(1);
  expect(banners[0].textContent).toContain("2 tareas esperan");
  fireEvent.click(within(banners[0] as HTMLElement).getByRole("button", { name: "Ir a la Bandeja" }));
  expect(onOpenInbox).toHaveBeenCalled();
});

it("a left edge indicator appears once the board is scrolled, with the hidden columns", () => {
  const defs = ["clientWidth", "offsetLeft", "offsetWidth", "scrollLeft"].map((k) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, k));
  const isBoard = (el: HTMLElement) => el.classList.contains("board");
  const isCol = (el: HTMLElement) => el.classList.contains("col");
  const index = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return isBoard(this) ? 700 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return isCol(this) ? 220 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", { configurable: true, get() { return isCol(this) ? index(this) * 232 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "scrollLeft", { configurable: true, get() { return isBoard(this) ? 464 : 0; }, set() {} });
  try {
    setup([task("A-1")]);
    // scrolled 464 px: columns 1 and 2 (ending at 220 and 452) are out of sight on the left.
    const left = screen.getByRole("button", { name: /^‹/ });
    expect(left.textContent).toBe("‹ 2 columnas más");
    expect(left.closest(".board-head")).not.toBeNull();
    expect(screen.getByRole("button", { name: /^1 columna más/ }).textContent).toBe("1 columna más ›");
  } finally {
    ["clientWidth", "offsetLeft", "offsetWidth", "scrollLeft"].forEach((k, i) => {
      if (defs[i]) Object.defineProperty(HTMLElement.prototype, k, defs[i]!);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
    });
  }
});

it("no left indicator at the start of the board", () => {
  setup([task("A-1")]);
  expect(document.querySelector(".board-edge.left")).toBeNull();
  expect(screen.queryByRole("button", { name: /‹/ })).toBeNull();
});

it("the card puts the title first and the status badge with the phase bars on its bottom row", () => {
  setup([task("A-1", { status: { type: "waiting-for-user" } })]);
  const card = screen.getByRole("article", { name: "A-1 Title A-1" });
  const top = card.querySelector(".kcard-top")!;
  const foot = card.querySelector(".kcard-foot")!;
  expect(foot).not.toBeNull();
  expect(top.querySelector(".badge")).toBeNull();
  expect(within(foot as HTMLElement).getByText("Te espera")).not.toBeNull();
  expect(foot.querySelector(".bars.mini")).not.toBeNull();
  // Document order: key row, title, then the bottom row.
  const title = card.querySelector(".kcard-title")!;
  expect(top.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(title.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("the title is clamped to two lines", () => {
  setup([task("A-1")]);
  expect(screen.getByRole("article", { name: "A-1 Title A-1" }).querySelector(".kcard-title")).not.toBeNull();
  const css = readFileSync(resolve(__dirname, "BoardView.css"), "utf8");
  expect(/\.kcard-title\s*\{[^}]*-webkit-line-clamp:\s*2/.test(css)).toBe(true);
});

it("the edge counts of «N esperan» ignore the project filter, like the banner and the chip", () => {
  const defs = ["clientWidth", "offsetLeft", "offsetWidth"].map((k) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, k));
  const isBoard = (el: HTMLElement) => el.classList.contains("board");
  const isCol = (el: HTMLElement) => el.classList.contains("col");
  const index = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return isBoard(this) ? 700 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return isCol(this) ? 220 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", { configurable: true, get() { return isCol(this) ? index(this) * 232 : 0; } });
  try {
    const waitingIn = (key: string, phase: string) => task(key, { phase, status: { type: "waiting-for-user" } } as Partial<Task>);
    setup([waitingIn("A-1", "review"), waitingIn("A-2", "review"), task("B-1", { project: "beta" })]);
    fireEvent.click(screen.getByRole("radio", { name: "beta" }));
    // The filter hides A-1 and A-2, yet the right edge still tells that 2 wait out of sight.
    const right = screen.getByRole("button", { name: /columnas más/ });
    expect(right.textContent).toContain("2 esperan");
    expect(document.querySelector(".board-edge.right")).not.toBeNull();
  } finally {
    ["clientWidth", "offsetLeft", "offsetWidth"].forEach((k, i) => {
      if (defs[i]) Object.defineProperty(HTMLElement.prototype, k, defs[i]!);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
    });
  }
});

it("with projects but no tasks says so, with «Nueva tarea» and «Traer de Jira» instead of columns", () => {
  const onConnectJira = vi.fn();
  const { onNewTask } = setup([], { onConnectJira });
  const empty = screen.getByText("Aún no hay tareas").closest(".empty") as HTMLElement;
  expect(screen.queryByRole("region", { name: "Backlog" })).toBeNull();
  fireEvent.click(within(empty).getByRole("button", { name: "Nueva tarea" }));
  expect(onNewTask).toHaveBeenCalled();
  fireEvent.click(within(empty).getByRole("button", { name: "Traer de Jira" }));
  expect(onConnectJira).toHaveBeenCalled();
});

it("loading shows the skeleton, never the empty state", () => {
  setup([], { loading: true });
  expect(screen.queryByText("Aún no hay tareas")).toBeNull();
});

it("a board filtered to nothing keeps its columns", () => {
  setup([task("A-1")]);
  fireEvent.click(screen.getByRole("radio", { name: "beta" }));
  expect(screen.getByRole("region", { name: "Backlog" })).not.toBeNull();
  expect(screen.queryByText("Aún no hay tareas")).toBeNull();
});

const progress = (merged: number, counted: number) => ({ merged, counted, dropped: 0, ready: counted > 0 && merged === counted });
const cardOf = (key: string) => screen.getByRole("article", { name: `${key} Title ${key}` });

it("a subtask card names its parent, without the LIBRE- prefix, and still opens", () => {
  const { onOpen } = setup([
    task("A-2", { kind: "subtask", parent_task: "LIBRE-12" }),
    task("A-3", { kind: "subtask", parent_task: "PROJ-7" }),
  ]);
  const crumb = within(cardOf("A-2")).getByRole("img", { name: "Subtarea de LIBRE-12" });
  expect(crumb.textContent).toBe("↳ 12");
  expect(crumb.getAttribute("title")).toBe("Subtarea de LIBRE-12");
  expect(within(cardOf("A-3")).getByRole("img", { name: "Subtarea de PROJ-7" }).textContent).toBe("↳ PROJ-7");
  fireEvent.click(crumb);
  expect(onOpen).toHaveBeenCalledWith("A-2");
});

it("a parent card shows merged/counted instead of the plain status", () => {
  setup([
    task("A-1", { kind: "parent_task", subtask_progress: progress(1, 3) }),
    task("A-2", { kind: "parent_task", subtask_progress: progress(1, 1) }),
    task("A-3", { kind: "parent_task", subtask_progress: progress(0, 0) }),
  ]);
  expect(within(cardOf("A-1")).getByText("Tarea padre · 1/3 integradas")).not.toBeNull();
  expect(within(cardOf("A-1")).queryByText("Trabajando")).toBeNull();
  expect(within(cardOf("A-2")).getByText("Tarea padre · 1/1 integrada")).not.toBeNull();
  expect(within(cardOf("A-3")).getByText("Tarea padre · 0 subtareas")).not.toBeNull();
});

it("a failed parent card keeps its status next to the pill", () => {
  setup([
    task("A-1", { kind: "parent_task", subtask_progress: progress(0, 2), status: { type: "failed", reason: "x" } as Task["status"] }),
    task("A-2", { kind: "parent_task", subtask_progress: progress(0, 2), status: { type: "setup-failed", reason: "x" } as Task["status"] }),
  ]);
  for (const key of ["A-1", "A-2"]) {
    expect(within(cardOf(key)).getByText("Tarea padre · 0/2 integradas")).not.toBeNull();
    expect(cardOf(key).querySelector(".kcard-foot")!.children.length).toBeGreaterThan(1);
    expect(cardOf(key).querySelector(".kcard-foot")!.textContent).not.toBe("Tarea padre · 0/2 integradas");
  }
});

it("a normal card has no hierarchy marks", () => {
  setup([task("A-1")]);
  expect(cardOf("A-1").textContent).not.toContain("↳");
  expect(cardOf("A-1").textContent).not.toContain("Tarea padre");
  expect(within(cardOf("A-1")).getByText("Trabajando")).not.toBeNull();
});

it("a parent card has no phase bars", () => {
  setup([task("A-1", { kind: "parent_task", subtask_progress: progress(1, 3) }), task("A-2", { kind: "parent_task" }), task("A-3", { kind: "subtask", parent_task: "A-1" })]);
  expect(cardOf("A-1").querySelector(".bars")).toBeNull();
  expect(cardOf("A-2").querySelector(".bars")).toBeNull();
  expect(cardOf("A-3").querySelector(".bars.mini")).not.toBeNull();
});
