// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { api, type Task } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext, type Live } from "../live";
import { Tasks } from "./Tasks";

beforeEach(() => {
  setLanguage("en");
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const mk = (key: string, over: Partial<Task> = {}) =>
  ({ key, title: `Title ${key}`, project: "p", phase: "plan", status: { type: "running" }, kind: "normal", ...over }) as Task;
const tasks = [
  mk("A-1", { phase: "specify" }),
  mk("A-2", { phase: "implement", kind: "parent_task" }),
  mk("A-3", { phase: "implement", kind: "subtask", parent_task: "A-2", status: { type: "waiting-for-user" } }),
  mk("A-4", { status: { type: "done" } }),
];

function fakeLive() {
  const cbs = new Set<(t: string) => void>();
  const live = { onEvent: (cb: (t: string) => void) => (cbs.add(cb), () => cbs.delete(cb)) } as unknown as Live;
  return { live, emit: (t: string) => cbs.forEach((cb) => cb(t)) };
}

const setup = (list: Task[] = tasks, opts: { stale?: boolean; live?: Live } = {}) => {
  vi.spyOn(api, "tasks").mockResolvedValue(list);
  return render(
    <LiveContext.Provider value={opts.stale ? { kind: "stale", lastSeen: null } : { kind: "connected" }}>
      <Tasks live={opts.live ?? null} />
    </LiveContext.Provider>,
  );
};

describe("Tasks", () => {
  it("lists top-level tasks with their status; subtasks hide under their parent", async () => {
    setup();
    await screen.findByText("Title A-1");
    expect(screen.getAllByText("Running").length).toBeGreaterThan(0);
    expect(screen.queryByText("Title A-3")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Subtasks/ }));
    expect(screen.getByText("Title A-3")).toBeTruthy();
    expect(screen.getByText("Waiting for you")).toBeTruthy();
  });

  it("the phase filter keeps only that phase", async () => {
    setup();
    await screen.findByText("Title A-1");
    fireEvent.click(screen.getByRole("button", { name: "Specify" }));
    expect(screen.getByText("Title A-1")).toBeTruthy();
    expect(screen.queryByText("Title A-2")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Title A-4")).toBeTruthy();
  });

  it("a task opens its screen", async () => {
    setup();
    fireEvent.click(await screen.findByText("Title A-1"));
    expect(window.location.hash).toBe("#/task/A-1");
  });

  it("changing the phase asks first, then calls the API", async () => {
    const spy = vi.spyOn(api, "setPhase").mockResolvedValue(mk("A-1", { phase: "plan" }));
    setup();
    await screen.findByText("Title A-1");
    fireEvent.click(screen.getAllByRole("button", { name: "Change phase" })[0]);
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByLabelText("Plan"));
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith("A-1", "plan"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a refused phase change shows the reason and keeps the sheet", async () => {
    vi.spyOn(api, "setPhase").mockRejectedValue(new Error("nope"));
    setup();
    await screen.findByText("Title A-1");
    fireEvent.click(screen.getAllByRole("button", { name: "Change phase" })[0]);
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByLabelText("Plan"));
    fireEvent.click(within(sheet).getByRole("button", { name: "Move" }));
    await within(sheet).findByText("nope");
  });

  it("follows the live feed", async () => {
    const { live, emit } = fakeLive();
    setup(tasks, { live });
    await screen.findByText("Title A-1");
    vi.mocked(api.tasks).mockResolvedValue([mk("A-1", { phase: "specify", status: { type: "failed", reason: "x" } })]);
    act(() => emit("tasks"));
    await screen.findByText("Failed");
  });

  it("stale feed: phase change is disabled", async () => {
    setup(tasks, { stale: true });
    await screen.findByText("Title A-1");
    expect((screen.getAllByRole("button", { name: "Change phase" })[0] as HTMLButtonElement).disabled).toBe(true);
  });
});
