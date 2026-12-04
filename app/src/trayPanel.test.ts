import { beforeEach, describe, expect, it } from "vitest";
import type { InboxItem, InboxKind, Task, TaskStatus } from "./api";
import { setLanguage } from "./i18n";
import { MAX_CARDS, trayPanel } from "./trayPanel";

beforeEach(() => setLanguage("es"));

const item = (kind: InboxKind, task: string, extra: Partial<InboxItem> = {}): InboxItem => ({
  id: `${kind}:${task}`,
  kind,
  task,
  title: `${task} title`,
  session: null,
  text: null,
  since: "2026-12-01T10:00:00Z",
  ...extra,
});

const live = { id: "s1", label: "main", primary: true, live: true };
const permission = (task: string, sessionLive = true) =>
  item("permission", task, {
    session: { ...live, live: sessionLive },
    permission: { id: `p-${task}`, tool: "Bash", input: { command: "npm test" } } as unknown as InboxItem["permission"],
  });
const question = (task: string) =>
  item("question", task, { ask: { id: `a-${task}`, questions: [] } });

const task = (key: string, status: TaskStatus): Task => ({ key, title: key, status, phase: null }) as unknown as Task;

describe("trayPanel", () => {
  it("says nothing is going on when nothing is", () => {
    const p = trayPanel([], [task("D-1", { type: "done" })]);
    expect(p).toMatchObject({ cards: [], waiting: [], working: [], paused: [], headline: "Nada en marcha" });
  });

  it("makes cards of the permissions of live sessions and of questions with options", () => {
    const p = trayPanel([permission("D-1"), question("D-2"), item("question", "D-3"), permission("D-4", false)], []);
    expect(p.cards.map((i) => i.task)).toEqual(["D-1", "D-2"]);
    // A plain question needs a reply in the terminal, a stopped session needs reopening: lines.
    expect(p.waiting.map((i) => i.task)).toEqual(["D-3", "D-4"]);
  });

  it("keeps at most MAX_CARDS cards; the others become lines", () => {
    const asks = Array.from({ length: MAX_CARDS + 2 }, (_, n) => question(`D-${n}`));
    const p = trayPanel(asks, []);
    expect(p.cards).toHaveLength(MAX_CARDS);
    expect(p.waiting.map((i) => i.task)).toEqual([`D-${MAX_CARDS}`, `D-${MAX_CARDS + 1}`]);
  });

  it("leaves out what does not block (a finished turn, an opened PR)", () => {
    const p = trayPanel([item("turn-done", "D-1"), item("pr-opened", "D-2")], []);
    expect(p.cards).toEqual([]);
    expect(p.waiting).toEqual([]);
  });

  it("lists working and paused tasks, and sums everything up in the headline", () => {
    const p = trayPanel(
      [question("D-1"), item("error", "D-2")],
      [task("D-3", { type: "running" }), task("D-4", { type: "paused-by-limit", resume_at: "2026-12-01T17:11:00Z" }), task("D-5", { type: "queued" })],
    );
    expect(p.working.map((x) => x.key)).toEqual(["D-3"]);
    expect(p.paused.map((x) => x.key)).toEqual(["D-4"]);
    expect(p.headline).toBe("2 elementos por resolver · 1 trabajando · 1 en pausa");
  });
});
