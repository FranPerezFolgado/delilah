// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { api, type Session, type SpecSummary, type Step, type Task } from "../api";
import { setLanguage } from "../i18n";
import { PhaseIndicator } from "./PhaseIndicator";

beforeEach(() => {
  setLanguage("es");
  vi.spyOn(api, "projects").mockResolvedValue([]);
  vi.spyOn(api, "taskPrs").mockResolvedValue({ prs: [] } as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const task = (over: Partial<Task> = {}): Task => ({
  created_at: "2026-01-01T00:00:00Z", finished_at: null, key: "T-1", title: "T", project: "web", workflow: "feature",
  phase: "plan", saving_mode: false, title_source: "initial", previous_title: null, branch_error: null, handoff: null,
  status: { type: "running" },
  ...over,
} as Task);
const sess = (id: string, step: Step | null, live: boolean, primary = false): Session => ({
  effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id, task: "T-1",
  kind: "claude", label: id, primary, closed: false, live, read_only: false, conversation: false, state: "working", step,
});
const spec: SpecSummary = { phase: "plan", dir: "specs/1", done: 0, total: 0, current: null };

const setup = (t: Task, sessions: Session[]) => {
  const f = { onOpenSession: vi.fn(), onViewSession: vi.fn(), onChanged: vi.fn() };
  render(<PhaseIndicator task={t} spec={spec} sessions={sessions} {...f} />);
  return f;
};

it("shows 'Fase · n/5' and a collapsed button", () => {
  setup(task(), []);
  const b = screen.getByRole("button", { name: /Fase · 2\/5/ });
  expect(b.getAttribute("aria-expanded")).toBe("false");
});

it("opens a popover listing the 5 phases with their state", () => {
  setup(task(), []);
  const b = screen.getByRole("button", { name: /Fase/ });
  fireEvent.click(b);
  expect(b.getAttribute("aria-expanded")).toBe("true");
  const rows = screen.getAllByRole("listitem");
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining("Especificación"),
    expect.stringContaining("Plan"),
    expect.stringContaining("Implementación"),
    expect.stringContaining("Revisión"),
    expect.stringContaining("Hecha"),
  ]);
  expect(rows[0].getAttribute("aria-label")).toMatch(/terminada/);
  expect(rows[1].getAttribute("aria-label")).toMatch(/en curso/);
  expect(rows[2].getAttribute("aria-label")).toMatch(/pendiente/);
});

it("offers Abrir for a live session and Ver sesión for an ended one", () => {
  const f = setup(task({ phase: "review" }), [sess("a", "implement", false), sess("b", "review", true)]);
  fireEvent.click(screen.getByRole("button", { name: /Fase/ }));
  const impl = screen.getByRole("listitem", { name: /Implementación/ });
  fireEvent.click(within(impl).getByRole("button", { name: "Ver sesión" }));
  expect(f.onViewSession).toHaveBeenCalledWith("a");
  fireEvent.click(screen.getByRole("button", { name: /Fase/ }));
  const rev = screen.getByRole("listitem", { name: /Revisión/ });
  fireEvent.click(within(rev).getByRole("button", { name: "Abrir" }));
  expect(f.onOpenSession).toHaveBeenCalledWith("b");
});

it("Escape closes the popover and returns focus to the button", () => {
  setup(task(), []);
  const b = screen.getByRole("button", { name: /Fase/ });
  fireEvent.click(b);
  fireEvent.keyDown(screen.getByRole("group", { name: "Fases de la tarea" }), { key: "Escape" });
  expect(screen.queryByRole("group", { name: "Fases de la tarea" })).toBeNull();
  expect(document.activeElement).toBe(b);
});

it("in saving mode the popover includes the SessionChain rows with Abrir/Reabrir", () => {
  const reopen = vi.spyOn(api, "reopenSession").mockResolvedValue(sess("p", "plan", true));
  const f = setup(task({ saving_mode: true }), [sess("p", "plan", false), sess("i", "implement", true, true)]);
  fireEvent.click(screen.getByRole("button", { name: /Fase/ }));
  const chain = screen.getByRole("list", { name: "Modo ahorro" });
  fireEvent.click(within(chain).getByRole("button", { name: "Abrir" }));
  expect(f.onOpenSession).toHaveBeenCalledWith("i");
  fireEvent.click(screen.getByRole("button", { name: /Fase/ }));
  fireEvent.click(within(screen.getByRole("list", { name: "Modo ahorro" })).getByRole("button", { name: "Reabrir" }));
  expect(reopen).toHaveBeenCalledWith("p");
});

it("counts the phase of a task without a spec: specify is 1/5, queued has none", () => {
  const { unmount } = render(<PhaseIndicator task={task({ phase: "specify" })} sessions={[]} onOpenSession={vi.fn()} onViewSession={vi.fn()} onChanged={vi.fn()} />);
  expect(screen.getByRole("button", { name: /Fase · 1\/5/ })).not.toBeNull();
  unmount();
  render(<PhaseIndicator task={task({ status: { type: "queued" } as Task["status"] })} sessions={[]} onOpenSession={vi.fn()} onViewSession={vi.fn()} onChanged={vi.fn()} />);
  expect(screen.getByRole("button", { name: /Fase · –\/5/ })).not.toBeNull();
});
