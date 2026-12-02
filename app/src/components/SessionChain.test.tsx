// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { api, type Handoff, type Session, type Step, type Task } from "../api";
import { setLanguage } from "../i18n";
import { SessionChain } from "./SessionChain";
import { sessionName } from "../chain";

const task = (handoff: Handoff | null = null): Task => ({
  created_at: "2026-01-01T00:00:00Z", finished_at: null, key: "PROJ-1",
  title: "T",
  project: "web",
  workflow: "feature",
  phase: null,
  saving_mode: true, title_source: "initial", previous_title: null, branch_error: null,
  handoff,
  status: { type: "running" },
});
const sess = (id: string, step: Step, primary: boolean, live = true): Session => ({
  effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id,
  task: "PROJ-1",
  kind: "claude",
  label: id,
  primary,
  closed: false,
  live,
  read_only: false,
  conversation: false,
  state: "working",
  step,
});

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("session tab name", () => {
  const main = (over: Partial<Session>): Session => ({ ...sess("a", "plan", true), step: null, ...over });
  it("names the primary after its agent", () => {
    expect(sessionName(main({}))).toBe("Claude principal");
    expect(sessionName(main({ agent: "claude" }))).toBe("Claude principal");
    expect(sessionName(main({ agent: "antigravity" }))).toBe("Antigravity principal");
    setLanguage("en");
    expect(sessionName(main({ agent: "antigravity" }))).toBe("Main Antigravity");
  });
});

describe("SessionChain", () => {
  it("renders nothing without saving mode", () => {
    const { container } = render(
      <SessionChain task={{ ...task(), saving_mode: false }} sessions={[]} onOpenSession={() => {}} onChanged={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("labels each step with its state", () => {
    const { getByLabelText } = render(
      <SessionChain task={task()} sessions={[sess("a", "plan", false), sess("b", "implement", true)]} onOpenSession={() => {}} onChanged={() => {}} />,
    );
    expect(getByLabelText("Spec y plan, terminada")).toBeTruthy();
    expect(getByLabelText("Implementación, en curso")).toBeTruthy();
    expect(getByLabelText("Revisión, pendiente")).toBeTruthy();
  });

  it("opens a done step's tab and the active one's", () => {
    const open = vi.fn();
    const { getByLabelText } = render(
      <SessionChain task={task()} sessions={[sess("a", "plan", false), sess("b", "implement", true)]} onOpenSession={open} onChanged={() => {}} />,
    );
    fireEvent.click(getByLabelText("Spec y plan, terminada").querySelector("button")!);
    expect(open).toHaveBeenLastCalledWith("a");
    fireEvent.click(getByLabelText("Implementación, en curso").querySelector("button")!);
    expect(open).toHaveBeenLastCalledWith("b");
  });

  it("reopens a stopped done session before showing it", async () => {
    const open = vi.fn();
    const reopen = vi.spyOn(api, "reopenSession").mockResolvedValue(sess("a", "plan", false));
    const { getByText } = render(
      <SessionChain task={task()} sessions={[sess("a", "plan", false, false), sess("b", "implement", true)]} onOpenSession={open} onChanged={() => {}} />,
    );
    fireEvent.click(getByText("Reabrir"));
    await waitFor(() => expect(open).toHaveBeenCalledWith("a"));
    expect(reopen).toHaveBeenCalledWith("a");
  });

  it("offers the handoff in the waiting step", () => {
    const { getByText, getByLabelText } = render(
      <SessionChain task={task({ to: "implement", stage: "offered" })} sessions={[sess("a", "plan", true)]} onOpenSession={() => {}} onChanged={() => {}} />,
    );
    expect(getByLabelText("Implementación, esperando")).toBeTruthy();
    expect(getByText("Implementar en sesión nueva")).toBeTruthy();
    expect(getByText("Seguir aquí")).toBeTruthy();
  });

  it("shows one paused banner, outside the steps, when autopilot pauses during a handoff", () => {
    const paused = { ...task({ to: "review", stage: "saving" }), autopilot: { state: "paused", reason: "1 task unchecked", since: "2026-01-01T00:00:00Z" } } as Task;
    const { container, getAllByText, getByLabelText } = render(
      <SessionChain task={paused} sessions={[sess("a", "plan", false), sess("b", "implement", true)]} onOpenSession={() => {}} onChanged={() => {}} />,
    );
    expect(getAllByText("Autopiloto en pausa")).toHaveLength(1);
    expect(getAllByText("Guardando las notas de la sesión…")).toHaveLength(1);
    expect(getByLabelText("Revisión, esperando")).toBeTruthy();
    expect(container.querySelector(".chain-step .ha-banner")).toBeNull();
    expect(container.querySelector(".chain-actions .ha-banner")).not.toBeNull();
  });

  it("shows the saving state without buttons", () => {
    const { getByText, queryByRole } = render(
      <SessionChain task={task({ to: "implement", stage: "saving" })} sessions={[sess("a", "plan", true)]} onOpenSession={() => {}} onChanged={() => {}} />,
    );
    expect(getByText("Guardando las notas de la sesión…")).toBeTruthy();
    expect(queryByRole("button", { name: "Seguir aquí" })).toBeNull();
  });

  it("does not count a replaced PR as linked, but a live one does", async () => {
    const ap = { ...task(), autopilot: { state: "running", since: "2026-10-21T10:00:00Z" } } as Task;
    const sessions = [sess("a", "plan", false), sess("b", "implement", false), sess("c", "review", true)];
    vi.spyOn(api, "projects").mockResolvedValue([]);
    const taskPrs = vi.spyOn(api, "taskPrs").mockResolvedValue({ account: null, problem: null, prs: [{ id: 1, replaced_by: 2 } as never] });
    const { getByLabelText, unmount } = render(<SessionChain task={ap} sessions={sessions} onOpenSession={() => {}} onChanged={() => {}} />);
    await waitFor(() => expect(taskPrs).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(getByLabelText(/^PR, (pendiente|en curso)/)).toBeTruthy();
    unmount();
    taskPrs.mockResolvedValue({ account: null, problem: null, prs: [{ id: 1, replaced_by: 2 } as never, { id: 2 } as never] });
    const again = render(<SessionChain task={ap} sessions={sessions} onOpenSession={() => {}} onChanged={() => {}} />);
    await waitFor(() => expect(again.getByLabelText(/^PR, terminada/)).toBeTruthy());
  });

  it("shows each session's agent (FR-022)", () => {
    const sessions = [
      { ...sess("a", "plan", false), agent: "claude" as const },
      { ...sess("b", "implement", true), agent: "antigravity" as const },
    ];
    const { container } = render(<SessionChain task={task()} sessions={sessions} onOpenSession={() => {}} onChanged={() => {}} />);
    const names = Array.from(container.querySelectorAll(".chain-agent")).map((n) => n.textContent);
    expect(names).toEqual(["Claude Code", "Antigravity"]);
  });
});
