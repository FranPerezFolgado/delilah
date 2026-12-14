import { afterEach, describe, expect, it } from "vitest";
import type { InboxItem, InboxKind, Task, TaskStatus } from "./api";
import { setLanguage } from "./i18n";
import { MAX_ENTRIES, trayModel } from "./trayModel";

const item = (kind: InboxKind, task: string, since = "2026-12-01T10:00:00Z"): InboxItem => ({
  id: `${kind}:${task}::${since}`,
  kind,
  task,
  title: `${task} title`,
  session: null,
  text: null,
  since,
});

const task = (key: string, status: TaskStatus, extra: Partial<Task> = {}): Task =>
  ({
    key,
    created_at: "2026-12-01T09:00:00Z",
    finished_at: null,
    title: `Título de ${key}`,
    project: "delilah",
    workflow: "project",
    phase: null,
    status,
    saving_mode: false,
    handoff: null,
    title_source: "initial",
    previous_title: null,
    branch_error: null,
    ...extra,
  }) as Task;

afterEach(() => setLanguage("es"));

describe("trayModel", () => {
  it("is idle with nothing going on", () => {
    const m = trayModel([], [task("D-1", { type: "done" })]);
    expect(m.state).toBe("idle");
    expect(m.count).toBe(0);
    expect(m.sections).toEqual([]);
  });

  it("counts what needs you, the same as the Dock badge", () => {
    const inbox = [item("permission", "D-1"), item("pr-failed", "D-2"), item("turn-done", "D-3"), item("review", "D-4"), item("failed", "D-5")];
    const m = trayModel(inbox, []);
    expect(m.state).toBe("attention");
    expect(m.count).toBe(3);
    expect(m.sections[0].title).toBe("Por resolver (3)");
    expect(m.sections[0].entries.map((e) => e.label)).toEqual(["D-1 · necesita un permiso", "D-2 · CI falló", "D-5 · ha fallado"]);
    expect(m.sections[0].entries[0].target).toEqual({ item: inbox[0] });
  });

  it("lists running and preparing tasks as working, with their phase", () => {
    const tasks = [
      task("D-1", { type: "running" }, { phase: "implement" }),
      task("D-2", { type: "preparing-workspace" }),
      task("D-3", { type: "queued" }),
      task("D-4", { type: "waiting-for-user" }),
    ];
    const m = trayModel([], tasks);
    expect(m.state).toBe("working");
    expect(m.count).toBe(0);
    expect(m.sections).toHaveLength(1);
    expect(m.sections[0].title).toBe("Trabajando (2)");
    expect(m.sections[0].entries.map((e) => e.label)).toEqual(["D-1 · Título de D-1 · Implementación", "D-2 · Título de D-2"]);
    expect(m.sections[0].entries[0].target).toEqual({ task: "D-1" });
  });

  it("attention wins over working", () => {
    const m = trayModel([item("question", "D-1")], [task("D-2", { type: "running" })]);
    expect(m.state).toBe("attention");
    expect(m.sections.map((s) => s.title)).toEqual(["Por resolver (1)", "Trabajando (1)"]);
  });

  it("shows paused tasks with the time they resume", () => {
    const resume = new Date(2026, 11, 1, 17, 40).toISOString();
    const m = trayModel([], [task("D-7", { type: "paused-by-limit", resume_at: resume })]);
    expect(m.state).toBe("idle");
    expect(m.sections[0].title).toBe("En pausa por límite (1)");
    expect(m.sections[0].entries[0].label).toBe("D-7 · vuelve a las 17:40");
  });

  it("caps each section and says how many more there are", () => {
    const inbox = Array.from({ length: MAX_ENTRIES + 3 }, (_, i) => item("waiting", `D-${i}`));
    const m = trayModel(inbox, []);
    expect(m.count).toBe(MAX_ENTRIES + 3);
    expect(m.sections[0].entries).toHaveLength(MAX_ENTRIES);
    expect(m.sections[0].more).toBe(3);
  });

  it("shortens long titles", () => {
    const m = trayModel([], [task("D-1", { type: "running" }, { title: "x".repeat(80) })]);
    const label = m.sections[0].entries[0].label;
    expect(label.length).toBeLessThan(60);
    expect(label.endsWith("…")).toBe(true);
  });

  it("speaks English when the app does", () => {
    setLanguage("en");
    const m = trayModel([item("permission", "D-1")], [task("D-2", { type: "running" }, { phase: "review" })]);
    expect(m.sections[0].title).toBe("To resolve (1)");
    expect(m.sections[0].entries[0].label).toBe("D-1 · needs a permission");
    expect(m.sections[1].title).toBe("Working (1)");
    expect(m.tooltip).toBe("Delilah · 1 item to resolve");
  });

  it("the tooltip sums up the state", () => {
    expect(trayModel([], []).tooltip).toBe("Delilah");
    expect(trayModel([], [task("D-1", { type: "running" })]).tooltip).toBe("Delilah · 1 trabajando");
    expect(trayModel([item("error", "D-1"), item("error", "D-2")], []).tooltip).toBe("Delilah · 2 elementos por resolver");
  });
});
