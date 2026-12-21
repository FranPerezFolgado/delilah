// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AgentUsage, InboxItem, Task, TaskStatus } from "../api";
import { setLanguage } from "../i18n";
import { readFileSync } from "node:fs";
import { StatusBar } from "./StatusBar";

beforeEach(() => setLanguage("es"));
afterEach(cleanup);

const task = (key: string, status: TaskStatus): Task => ({ key, title: key, project: null, workflow: "w", phase: null, status }) as Task;
const tasks = [
  task("A-1", { type: "running" }),
  task("A-2", { type: "running" }),
  task("A-3", { type: "waiting-for-user" } as TaskStatus),
  task("A-4", { type: "failed", reason: "x" } as TaskStatus),
  task("A-5", { type: "done" } as TaskStatus),
];
const noop = () => {};
const claude = (windows: AgentUsage["windows"]): AgentUsage => ({ agent: "claude", label: "Claude", windows });
const other = (agent: string, label: string, windows: AgentUsage["windows"]): AgentUsage => ({ agent, label, windows });
const bar = (usage: AgentUsage[] | null) =>
  render(<StatusBar status="up" tasks={[]} usage={usage} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);

it("counts tasks per group as buttons and drops «Agentes trabajando»", () => {
  render(<StatusBar status="up" tasks={tasks} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  expect(screen.getByText("Conectado")).toBeTruthy();
  expect(screen.getByRole("button", { name: "2 trabajando" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "1 tarea espera" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "1 con error" }).className).toContain("sb-err");
  expect(screen.queryByRole("button", { name: /en pausa/ })).toBeNull();
  expect(document.body.textContent).not.toContain("Agentes trabajando");
});
it("clicking a count filters, the Logs button opens logs", () => {
  const onFilter = vi.fn();
  const onLogs = vi.fn();
  render(<StatusBar status="up" tasks={tasks} usage={null} onFilter={onFilter} onLogs={onLogs} onOpenInbox={noop} />);
  fireEvent.click(screen.getByRole("button", { name: "1 con error" }));
  expect(onFilter).toHaveBeenCalledWith("err");
  fireEvent.click(screen.getByRole("button", { name: "Logs" }));
  expect(onLogs).toHaveBeenCalled();
});
it("shows usage windows", () => {
  const usage = [claude({ five_hour: { used_percentage: 82 }, seven_day: { used_percentage: 35 } })];
  render(<StatusBar status="up" tasks={[]} usage={usage} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  expect(document.body.textContent).toContain("Claude 5 h 82 %");
  expect(document.body.textContent).toContain("Claude Semana 35 %");
});
it("disconnected: says so and hides counts", () => {
  render(<StatusBar status="down" tasks={tasks} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  expect(screen.getByText("Sin conexión con delilahd · reintentando…")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /trabajando/ })).toBeNull();
});

it("counts autopilot pauses as a button that opens the inbox", () => {
  const onOpenInbox = vi.fn();
  const ap = { state: "paused" as const, reason: "tests fallan", since: "" };
  const paused = [{ ...task("A-1", { type: "running" }), autopilot: ap }, { ...task("A-2", { type: "running" }), autopilot: ap }] as Task[];
  render(<StatusBar status="up" tasks={paused} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={onOpenInbox} />);
  fireEvent.click(screen.getByRole("button", { name: "2 con el autopiloto en pausa" }));
  expect(onOpenInbox).toHaveBeenCalled();
});

it("a full window says when it resumes and is marked full", () => {
  const at = Math.floor(new Date(2026, 0, 1, 14, 30).getTime() / 1000);
  const usage = [claude({ five_hour: { used_percentage: 100, resets_at: at } })];
  render(<StatusBar status="up" tasks={[]} usage={usage} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  const win = screen.getByText(/Claude 5 h/);
  expect(win.textContent).toMatch(/100 % · vuelve a las \d{1,2}[:.]30/);
  expect(win.className).toContain("sb-full");
});

it("shows what it is given (the update pill) next to Logs", () => {
  render(
    <StatusBar status="up" tasks={[]} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop}>
      <span>pill</span>
    </StatusBar>,
  );
  expect(screen.getByText("pill")).toBeTruthy();
});
it("counts the items that need you with the Inbox unit, apart from the tasks", () => {
  const item = (kind: InboxItem["kind"], n: number): InboxItem => ({ id: `${kind}${n}`, kind, task: `A-${n}`, title: "t", session: null, text: null, since: null });
  const onOpenInbox = vi.fn();
  render(<StatusBar status="up" tasks={tasks} inbox={[item("error", 1), item("failed", 2), item("turn-done", 3)]} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={onOpenInbox} />);
  fireEvent.click(screen.getByRole("button", { name: "2 elementos por resolver" }));
  expect(onOpenInbox).toHaveBeenCalled();
});
it("shows no items pill when nothing needs you", () => {
  render(<StatusBar status="up" tasks={tasks} inbox={[]} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  expect(screen.queryByText(/por resolver/)).toBeNull();
});

it("keeps Logs and Settings in a pinned group that the counters and usage do not share", () => {
  const onSettings = vi.fn();
  render(<StatusBar status="up" tasks={tasks} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} onSettings={onSettings} />);
  const pinned = document.querySelector(".sb-pinned") as HTMLElement;
  expect(pinned.contains(screen.getByRole("button", { name: "Logs" }))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
  expect(onSettings).toHaveBeenCalled();
  expect(pinned.contains(document.querySelector(".sb-counts"))).toBe(false);
  expect(pinned.contains(document.querySelector(".sb-usage"))).toBe(false);
});
it("without onSettings there is no Settings button", () => {
  render(<StatusBar status="up" tasks={tasks} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  expect(screen.queryByRole("button", { name: "Ajustes" })).toBeNull();
});
it("keeps the counts and the items pill when folded (fold, not remove)", () => {
  const inbox = [{ id: "1" }] as unknown as InboxItem[];
  render(<StatusBar status="up" tasks={tasks} inbox={inbox} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
  expect(screen.getByRole("button", { name: "2 trabajando" })).toBeTruthy();
});
// jsdom does not evaluate media queries: assert the stylesheet's contract instead.
it("the CSS folds the counters and usage at <= 860 px and never shrinks the pinned group", () => {
  const css = readFileSync(`${process.cwd()}/src/components/StatusBar.css`, "utf8");
  const media = css.slice(css.indexOf("@media (max-width: 860px)"));
  expect(css).toContain("@media (max-width: 860px)");
  expect(media).toContain(".sb-counts");
  expect(media).toContain(".sb-usage");
  expect(css).toMatch(/\.sb-pinned\s*{[^}]*flex:\s*none/);
  expect(media).not.toMatch(/\.sb-pinned[^{]*{[^}]*display:\s*none/);
});

it("says «Conectando…», not «Conectado», before the first answer", () => {
  render(<StatusBar status="up" connecting tasks={[]} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} onRetry={noop} />);
  expect(screen.getByRole("status").textContent).toBe("Conectando…");
  expect(screen.queryByText("Conectado")).toBeNull();
  expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
});
it("offers «Reintentar» while disconnected, outside the live region", () => {
  const onRetry = vi.fn();
  render(<StatusBar status="down" tasks={[]} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} onRetry={onRetry} />);
  const retry = screen.getByRole("button", { name: "Reintentar" });
  expect(screen.getByRole("status").contains(retry)).toBe(false);
  fireEvent.click(retry);
  expect(onRetry).toHaveBeenCalled();
  expect(document.querySelector(".sb-down")!.classList.contains("err")).toBe(true);
});
it("the connected dot is a ring and has no retry", () => {
  render(<StatusBar status="up" tasks={[]} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} onRetry={noop} />);
  expect(document.querySelector(".sb-ok")!.classList.contains("ok")).toBe(true);
  expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
});

it("two agents with data: one segment per window of each, in order, no fold", () => {
  bar([claude({ five_hour: { used_percentage: 10 } }), other("agy", "Antigravity", { five_hour: { used_percentage: 40 } })]);
  const text = document.querySelector(".sb-usage")!.textContent!;
  expect(text.indexOf("Claude 5 h 10 %")).toBeGreaterThanOrEqual(0);
  expect(text.indexOf("Antigravity 5 h 40 %")).toBeGreaterThan(text.indexOf("Claude 5 h 10 %"));
  expect(screen.queryByRole("button", { name: /Uso de/ })).toBeNull();
});
it("an agent without data has no segment", () => {
  bar([claude({ five_hour: { used_percentage: 10 } }), other("agy", "Antigravity", null)]);
  expect(document.querySelector(".sb-usage")!.textContent).not.toContain("Antigravity");
});
it("no agent with data keeps the placeholder", () => {
  bar([claude(null)]);
  expect(document.querySelector(".sb-usage")!.textContent).toContain("llega con el primer turno");
});
it("more than two agents fold into «Uso de N agentes» with the list in a popover", () => {
  bar([
    claude({ five_hour: { used_percentage: 10 } }),
    other("agy", "Antigravity", { five_hour: { used_percentage: 40 } }),
    other("zed", "Zed", { five_hour: { used_percentage: 85 } }),
  ]);
  const btn = screen.getByRole("button", { name: "Uso de 3 agentes" });
  expect(btn.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector(".sb-usage")!.textContent).not.toContain("Antigravity 5 h");
  fireEvent.click(btn);
  expect(btn.getAttribute("aria-expanded")).toBe("true");
  const list = screen.getByRole("list", { name: "Uso por agente" });
  expect(list.textContent).toContain("Antigravity 5 h 40 %");
  expect(list.textContent).toContain("Zed 5 h 85 %");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("list", { name: "Uso por agente" })).toBeNull();
});
it("the fold button takes the colour of its worst window", () => {
  bar([
    claude({ five_hour: { used_percentage: 10 } }),
    other("a", "A", { five_hour: { used_percentage: 100 } }),
    other("b", "B", { five_hour: { used_percentage: 85 } }),
  ]);
  expect(screen.getByRole("button", { name: "Uso de 3 agentes" }).className).toContain("sb-full");
});
