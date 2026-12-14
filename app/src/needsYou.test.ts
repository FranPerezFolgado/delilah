import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NEEDS_YOU, type InboxItem, type InboxKind, type Task, type TaskStatus } from "./api";
import { setLanguage } from "./i18n";
import { itemsUnit, needsYou, tasksUnit, waitingTasks } from "./needsYou";

const item = (kind: InboxKind, extra: Partial<InboxItem> = {}): InboxItem => ({
  id: `${kind}:D-1`,
  kind,
  task: "D-1",
  title: "t",
  session: null,
  text: null,
  since: null,
  ...extra,
});
const task = (key: string, status: TaskStatus): Task => ({ key, title: key, status, phase: null }) as unknown as Task;

beforeEach(() => setLanguage("es"));
afterEach(() => setLanguage("es"));

describe("needsYou", () => {
  it("counts every kind of the NEEDS_YOU list and no other", () => {
    expect(needsYou(NEEDS_YOU.map((k) => item(k)))).toBe(NEEDS_YOU.length);
    expect(needsYou([item("turn-done"), item("review"), item("paused")])).toBe(0);
  });

  it("counts failed, branch and handoff items, not only the blocking ones", () => {
    expect(needsYou([item("failed"), item("branch"), item("handoff"), item("permission")])).toBe(4);
  });

  it("leaves out the items that already expired", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    const items = [
      item("base-stale", { expires_at: "2026-12-03T11:00:00Z" }),
      item("base-stale", { expires_at: "2026-12-03T13:00:00Z" }),
      item("error"),
    ];
    expect(needsYou(items, now)).toBe(2);
  });
});

describe("waitingTasks", () => {
  it("counts the tasks that show «Te espera», nothing else", () => {
    const tasks = [
      task("A", { type: "waiting-for-user" } as TaskStatus),
      task("B", { type: "running" }),
      task("C", { type: "failed", reason: "x" } as TaskStatus),
      task("D", { type: "waiting-for-user" } as TaskStatus),
    ];
    expect(waitingTasks(tasks)).toBe(2);
  });
});

describe("units", () => {
  it("items say «por resolver»; tasks say «esperan»", () => {
    expect(itemsUnit(1)).toBe("1 elemento por resolver");
    expect(itemsUnit(3)).toBe("3 elementos por resolver");
    expect(tasksUnit(1)).toBe("1 tarea espera");
    expect(tasksUnit(2)).toBe("2 tareas esperan");
  });

  it("speaks English", () => {
    setLanguage("en");
    expect(itemsUnit(2)).toBe("2 items to resolve");
    expect(tasksUnit(2)).toBe("2 tasks waiting");
  });
});
