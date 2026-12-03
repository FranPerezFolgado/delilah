// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { api, type Session, type Task as TaskT } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext } from "../live";
import { Task } from "./Task";

vi.mock("../components/TerminalTab", () => ({ default: ({ sessionId }: { sessionId: string }) => <div>terminal of {sessionId}</div> }));
vi.mock("../components/ChangesTab", () => ({ ChangesTab: ({ taskKey }: { taskKey: string }) => <div>changes of {taskKey}</div> }));
vi.mock("../components/Conversation", () => ({ Conversation: ({ session }: { session: Session }) => <div>conversation of {session.id}</div> }));
vi.mock("../components/HistoryTab", () => ({ HistoryTab: ({ taskKey }: { taskKey: string }) => <div>history of {taskKey}</div> }));
vi.mock("../components/Details", () => ({ Details: ({ task }: { task: TaskT }) => <div>details of {task.key}</div> }));

beforeEach(() => {
  setLanguage("en");
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const task = { key: "P-1", title: "Card retries", status: { type: "running" }, phase: "plan" } as TaskT;
const sess = (over: Partial<Session> = {}) =>
  ({ id: "s1", task: "P-1", kind: "claude", primary: true, closed: false, live: true, runtime: "pty", effective_runtime: "pty", ...over }) as Session;

const setup = (sessions: Session[], tasks: TaskT[] = [task]) => {
  vi.spyOn(api, "tasks").mockResolvedValue(tasks);
  vi.spyOn(api, "sessions").mockResolvedValue(sessions);
  return render(
    <LiveContext.Provider value={{ kind: "connected" }}>
      <Task taskKey="P-1" live={null} />
    </LiveContext.Provider>,
  );
};

describe("Task", () => {
  it("opens on Conversation, with the title and the other tabs", async () => {
    setup([sess()]);
    await screen.findByText("conversation of s1");
    expect(screen.getByText("Card retries")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Conversation" }).getAttribute("aria-selected")).toBe("true");
    for (const n of ["Terminal", "Changes", "History", "Details"]) expect(screen.getByRole("tab", { name: n })).toBeTruthy();
  });

  it("lazy tabs load when chosen", async () => {
    setup([sess()]);
    await screen.findByText("conversation of s1");
    fireEvent.click(screen.getByRole("tab", { name: "Terminal" }));
    await screen.findByText("terminal of s1");
    fireEvent.click(screen.getByRole("tab", { name: "Changes" }));
    await screen.findByText("changes of P-1");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    await screen.findByText("history of P-1");
    fireEvent.click(screen.getByRole("tab", { name: "Details" }));
    await screen.findByText("details of P-1");
  });

  it("no Terminal tab when the session has none (chat runtime) or there is no session", async () => {
    setup([sess({ runtime: "stream", effective_runtime: "stream" })]);
    await screen.findByText("conversation of s1");
    expect(screen.queryByRole("tab", { name: "Terminal" })).toBeNull();
    cleanup();
    setup([]);
    await screen.findByText("Card retries");
    expect(screen.queryByRole("tab", { name: "Terminal" })).toBeNull();
    expect(screen.queryByText(/conversation of/)).toBeNull();
    expect(screen.getByRole("tab", { name: "History" })).toBeTruthy();
  });

  it("an unknown task says so; back goes to Tasks", async () => {
    setup([], []);
    await screen.findByText("This task no longer exists.");
    fireEvent.click(screen.getByRole("button", { name: "Back to Tasks" }));
    expect(window.location.hash).toBe("#/tasks");
  });
});
