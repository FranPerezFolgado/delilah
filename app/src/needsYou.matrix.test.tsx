// @vitest-environment jsdom
// SC-003: every counter of Inbox items (Inbox pill, sidebar badge, menu-bar popover/tray,
// status bar, Dock badge) derives the same number from the same items, and none of them
// uses the task counter's noun.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { DEFAULT_PROJECT_SETTINGS, NEEDS_YOU, type InboxItem, type Task, type TaskStatus } from "./api";
import { setLanguage } from "./i18n";
import { itemsUnit, needsYou, tasksUnit } from "./needsYou";
import { trayModel } from "./trayModel";

const platform = vi.hoisted(() => ({
  setBadge: vi.fn(async () => {}),
  setTray: vi.fn(async () => {}),
  notify: vi.fn(async () => {}),
  onTrayPick: vi.fn(async () => () => {}),
  popUpTrayPanel: vi.fn(async () => {}),
}));
vi.mock("./platform", () => platform);

import { useDesktopAlerts } from "./alerts";
import { InboxView } from "./components/InboxView";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";

const at = (kind: InboxItem["kind"], n: number, extra: Partial<InboxItem> = {}): InboxItem => ({
  id: `${kind}-${n}`, kind, task: `T-${n}`, title: `Task ${n}`, session: null, text: `Text ${n}`, since: null, ...extra,
});
const task = (key: string, status: TaskStatus): Task =>
  ({ created_at: "2026-01-01T00:00:00Z", finished_at: null, key, title: key, project: "web", workflow: "feature", phase: null, saving_mode: false, title_source: "initial", previous_title: null, branch_error: null, handoff: null, status }) as Task;

const gone = new Date(Date.now() - 3_600_000).toISOString();
// Mixed on purpose: blocking, needs-you-but-not-blocking, a quiet notice, and one lapsed.
const MIXED: InboxItem[] = [
  at("permission", 1, { permission: { id: "p", tool: "Bash", summary: "x", suggestion: null, rule: "r" } }),
  at("question", 2),
  at("failed", 3),
  at("turn-done", 4),
  at("pr-opened", 5),
  at("turn-done", 6, { expires_at: gone }),
];
const SETS: Record<string, InboxItem[]> = {
  empty: [],
  "only notices": [at("turn-done", 1), at("pr-opened", 2)],
  mixed: MIXED,
  "every needs-you kind once": NEEDS_YOU.map((k, i) => at(k, i + 10)),
};
const TASKS = [task("A-1", { type: "running" }), task("A-2", { type: "waiting-for-user" } as TaskStatus), task("A-3", { type: "waiting-for-user" } as TaskStatus)];

beforeEach(() => {
  setLanguage("es");
  vi.clearAllMocks();
});
afterEach(cleanup);

const noop = () => {};

describe("the Inbox counters agree", () => {
  for (const [name, items] of Object.entries(SETS)) {
    it(`${name}: pill, sidebar, tray, status bar and Dock badge show the same number`, () => {
      const n = needsYou(items);

      // Menu-bar icon and popover model.
      const tray = trayModel(items, TASKS);
      expect(tray.count).toBe(n);
      // The section title carries the full count; the entries are capped at MAX_ENTRIES.
      const sec = tray.sections.find((s) => s.title.startsWith("Por resolver"));
      expect(sec ? Number(/\((\d+)\)$/.exec(sec.title)![1]) : 0).toBe(n);
      if (sec) expect(sec.entries.length + sec.more).toBe(n);

      // Dock badge, through the hook that sets it.
      renderHook(() => useDesktopAlerts(items, TASKS, [], noop, noop));
      expect(platform.setBadge).toHaveBeenLastCalledWith(n);
      cleanup();

      // Inbox pill.
      const view = render(<InboxView items={items} onOpenTask={noop} onOpenChanges={noop} onChanged={noop} />);
      const pill = view.container.querySelector(".ib-pill");
      expect(pill?.textContent ?? null).toBe(n > 0 ? itemsUnit(n) : null);
      cleanup();

      // Status bar.
      render(<StatusBar status="up" tasks={TASKS} inbox={items} usage={null} onFilter={noop} onLogs={noop} onOpenInbox={noop} />);
      if (n > 0) expect(screen.getByRole("button", { name: itemsUnit(n) })).toBeTruthy();
      else expect(screen.queryByRole("button", { name: /por resolver/ })).toBeNull();
      // The task counter keeps its own noun and its own number (2 tasks wait).
      expect(screen.getByRole("button", { name: tasksUnit(2) })).toBeTruthy();
      cleanup();

      // Sidebar badge: App passes `waiting={needsYou(inbox)}`.
      const sb = render(
        <Sidebar view="tasks" onView={noop} tasks={TASKS} projects={[{ name: "web", path: "/w", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS }]}
          sessions={[]} selected={null} onSelect={noop} onOpenSession={noop} onAsk={noop} onIdea={noop} onOpenIdeas={noop} onDelete={noop} onDone={noop}
          onToggleRail={noop} waiting={needsYou(items)} />,
      );
      const badge = sb.getByRole("button", { name: /^Bandeja/ }).querySelector(".cnt")?.textContent ?? null;
      expect(badge === null ? 0 : Number(badge)).toBe(n);
    });
  }

  it("the item unit and the task unit never share a noun", () => {
    for (const n of [1, 2, 5]) {
      const items = itemsUnit(n);
      const tasks = tasksUnit(n);
      expect(items).toMatch(/elemento/);
      expect(tasks).toMatch(/tarea/);
      expect(items).not.toMatch(/tarea/);
      expect(tasks).not.toMatch(/elemento/);
    }
  });

  it("a lapsed notice and a quiet one do not count; needs-you ones always do", () => {
    expect(needsYou(MIXED)).toBe(3);
    expect(needsYou(MIXED, Date.parse(gone) - 1)).toBe(3);
  });
});
