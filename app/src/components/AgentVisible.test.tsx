// @vitest-environment jsdom
// Spec H: the agent shows in the sidebar row, the Inbox row and detail, and the task header.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { DEFAULT_PROJECT_SETTINGS, type InboxItem, type Project, type Task } from "../api";
import { setLanguage } from "../i18n";
import { InboxView } from "./InboxView";
import { Sidebar } from "./Sidebar";
import { TaskHeader } from "./TaskHeader";

beforeEach(() => setLanguage("en"));
afterEach(cleanup);

const web: Project = { name: "web", path: "/w/web", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS };
const task = (key: string, over: Partial<Task> = {}): Task =>
  ({
    created_at: "2026-01-01T00:00:00Z", finished_at: null, key, title: key, project: "web", workflow: "feature", phase: null,
    saving_mode: false, title_source: "initial", previous_title: null, branch_error: null, handoff: null, status: { type: "running" }, ...over,
  }) as Task;

function sidebar(tasks: Task[]) {
  return render(
    <Sidebar view="tasks" onView={vi.fn()} tasks={tasks} projects={[web]} sessions={[]} selected={null} onSelect={vi.fn()} onOpenSession={() => {}}
      onAsk={() => {}} onIdea={vi.fn()} onOpenIdeas={vi.fn()} onDelete={vi.fn()} onDone={vi.fn()} onToggleRail={vi.fn()} waiting={0} />,
  );
}

it("sidebar: each task row has the fixed glyph of its agent before the key; absent is Claude; a parent has none", () => {
  const { container } = sidebar([task("A-1"), task("A-2", { agent: "agy" }), task("P-1", { kind: "parent_task" })]);
  const glyph = (key: string) => container.querySelector(`[data-key="${key}"] .agent-glyph`)?.textContent;
  expect(glyph("A-1")).toBe("✳");
  expect(glyph("A-2")).toBe("A");
  expect(glyph("P-1")).toBeUndefined();
  const row = container.querySelector('[data-key="A-1"]')!;
  expect(row.getAttribute("aria-label")).toContain("Claude");
});

const item: InboxItem = { id: "i1", kind: "pr-failed", task: "A-2", title: "Retries", session: null, text: "CI failed", since: null };
it("inbox: the row and the detail head show the agent of the item's task", () => {
  const { container } = render(
    <InboxView items={[item]} tasks={[task("A-2", { agent: "agy" })]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />,
  );
  expect(container.querySelector('[data-key="i1"] .agent-glyph')?.textContent).toBe("A");
  expect(container.querySelector(".ib-head .agent-name")?.textContent).toBe("Agy");
});
it("inbox: with no task known the agent is Claude", () => {
  const { container } = render(<InboxView items={[item]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
  expect(container.querySelector(".ib-head .agent-name")?.textContent).toBe("Claude");
});

const header = (t: Task) =>
  render(
    <TaskHeader task={t} sessions={[]} owner={t.key} hasWorkspace showTree={false} onToggleTree={vi.fn()} onSavingMode={vi.fn()} onChanged={vi.fn()} onError={vi.fn()} />,
  );
it("task header: shows the agent's glyph and name; a parent task shows none", () => {
  const { container, unmount } = header(task("A-2", { agent: "agy" }));
  expect(container.querySelector(".th-agent .agent-name")?.textContent).toBe("Agy");
  unmount();
  const parent = header(task("P-1", { kind: "parent_task" }));
  expect(parent.container.querySelector(".th-agent")).toBeNull();
});

it("sidebar: a backlog (queued) row shows no agent", () => {
  const { container } = sidebar([task("B-1", { status: { type: "queued" } as never })]);
  fireEvent.click(container.querySelector<HTMLElement>(".sb-fold[aria-expanded='false']")!);
  expect(container.querySelector('[data-key="B-1"]')).not.toBeNull();
  expect(container.querySelector('[data-key="B-1"] .agent-glyph')).toBeNull();
});
