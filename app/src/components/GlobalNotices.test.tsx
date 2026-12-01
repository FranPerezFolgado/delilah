// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Task, TaskStatus } from "../api";
import { setLanguage } from "../i18n";
import { GlobalNotices } from "./GlobalNotices";
import { ToastHost, clearToasts } from "./ui";
import { inToasts, toastsText } from "../test/toasts";

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  clearToasts();
});

const task = (key: string, status: TaskStatus, autopilot?: Task["autopilot"]): Task =>
  ({ key, title: key, project: null, workflow: "w", phase: null, status, autopilot }) as Task;
const noop = () => {};

it("draws no bars: quota and autopilot pauses live in the status bar", () => {
  const ap = { state: "paused" as const, reason: "tests fallan", since: "" };
  const { container } = render(
    <GlobalNotices tasks={[task("A-1", { type: "running" }, ap)]} current={null} onOpenTask={noop} onOpenInbox={noop} />,
  );
  expect(container.textContent).toBe("");
});

const wait = (k: string) => task(k, { type: "waiting-for-user" } as TaskStatus);
const idle = (k: string) => task(k, { type: "running" });
function setup() {
  const onOpen = vi.fn();
  const onInbox = vi.fn();
  const ui = (tasks: Task[], current: string | null = null) => (
    <>
      <GlobalNotices tasks={tasks} current={current} onOpenTask={onOpen} onOpenInbox={onInbox} />
      <ToastHost />
    </>
  );
  const view = render(ui([idle("A-0"), idle("A-1")]));
  const to = (tasks: Task[], current: string | null = null) => act(() => view.rerender(ui(tasks, current)));
  return { onOpen, onInbox, to, ...view, ui };
}

it("groups «te espera» toasts: one task replies, two go to the inbox, none removes it", () => {
  const { onOpen, onInbox, to } = setup();
  to([wait("A-0"), idle("A-1")]);
  expect(inToasts().getByText("A-0 te espera")).toBeTruthy();
  fireEvent.click(inToasts().getByText("Responder"));
  expect(onOpen).toHaveBeenCalledWith("A-0");
  to([wait("A-0"), wait("A-1")]);
  expect(inToasts().queryByText("A-0 te espera")).toBeNull();
  expect(inToasts().getByText("2 tareas te esperan")).toBeTruthy();
  expect(inToasts().getAllByText("Ver")).toHaveLength(1);
  fireEvent.click(inToasts().getByText("Ver"));
  expect(onInbox).toHaveBeenCalled();
  to([idle("A-0"), wait("A-1")]);
  expect(inToasts().getByText("A-1 te espera")).toBeTruthy();
  to([idle("A-0"), idle("A-1")]);
  expect(toastsText()).not.toMatch(/te espera|te esperan/);
});

it("removes a task that leaves the list or becomes current", () => {
  const { to } = setup();
  to([wait("A-0"), wait("A-1")]);
  expect(inToasts().getByText("2 tareas te esperan")).toBeTruthy();
  to([wait("A-0")]);
  expect(inToasts().getByText("A-0 te espera")).toBeTruthy();
  to([wait("A-0"), wait("A-1")]);
  to([wait("A-0"), wait("A-1")], "A-1");
  expect(inToasts().getByText("A-0 te espera")).toBeTruthy();
});

it("never adds the current task", () => {
  const { to } = setup();
  to([idle("A-0"), wait("A-1")], "A-1");
  expect(toastsText()).not.toMatch(/te espera/);
});

it("closing the group keeps it closed until a new task waits, then only that one shows", () => {
  const { to } = setup();
  to([wait("A-0"), idle("A-1")]);
  fireEvent.click(screen.getByLabelText("Cerrar"));
  expect(toastsText()).not.toMatch(/te espera/);
  to([wait("A-0"), idle("A-1")]);
  expect(toastsText()).not.toMatch(/te espera/);
  to([wait("A-0"), wait("A-1")]);
  expect(inToasts().getByText("A-1 te espera")).toBeTruthy();
});

it("removes the toast on unmount", () => {
  const { to, unmount } = setup();
  to([wait("A-0"), idle("A-1")]);
  unmount();
  // Remount only the host: the toast must be gone.
  render(<ToastHost />);
  expect(inToasts().queryByText("A-0 te espera")).toBeNull();
});

it("does not toast tasks already waiting when the list arrives after an empty first render", () => {
  const wait = (k: string) => task(k, { type: "waiting-for-user" } as TaskStatus);
  const ui = (tasks: Task[]) => (
    <>
      <GlobalNotices tasks={tasks} current={null} onOpenTask={vi.fn()} onOpenInbox={noop} />
      <ToastHost />
    </>
  );
  const { rerender } = render(ui([]));
  act(() => rerender(ui([wait("A-0"), wait("A-1")])));
  expect(inToasts().queryByText("A-0 te espera")).toBeNull();
  expect(inToasts().queryByText("A-1 te espera")).toBeNull();
});

it("announces the waiting toast once per change, not on every refresh", () => {
  const { to } = setup();
  to([wait("A-0"), idle("A-1")]);
  const status = () => screen.getByRole("status");
  const first = status().firstElementChild;
  expect(status().textContent).toBe("A-0 te espera");
  // A refresh hands a new array with the same tasks: nothing new to announce.
  to([wait("A-0"), idle("A-1")]);
  expect(status().firstElementChild).toBe(first);
  to([wait("A-0"), wait("A-1")]);
  expect(status().textContent).toBe("2 tareas te esperan");
});

it("the waiting toast goes away by itself and only a newly waiting task brings it back", () => {
  vi.useFakeTimers();
  try {
    const { to } = setup();
    to([wait("A-0"), idle("A-1")]);
    expect(inToasts().getByText("A-0 te espera")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(4000));
    // A refresh with the same tasks does not restart it.
    to([wait("A-0"), idle("A-1")]);
    act(() => void vi.advanceTimersByTime(4100));
    expect(toastsText()).not.toMatch(/te espera/);
    to([wait("A-0"), idle("A-1")]);
    expect(toastsText()).not.toMatch(/te espera/);
    to([wait("A-0"), wait("A-1")]);
    expect(inToasts().getByText("A-1 te espera")).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});
