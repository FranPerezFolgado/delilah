// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { api, type Session, type Task } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext } from "../live";
import { Details } from "./Details";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const task = (over: Partial<Task> = {}) =>
  ({ key: "PROJ-7", title: "Card retries", project: "p", status: { type: "running" }, saving_mode: false, autopilot: null, notes: "keep it small", ...over }) as Task;
const session = { id: "s1", task: "PROJ-7", kind: "claude", primary: true, live: true } as Session;
const prs = {
  account: "me",
  problem: null,
  prs: [{ id: 1, repo: ".", number: 12, url: "https://github.com/o/r/pull/12", snapshot: { state: "open", draft: false, ci: "success", title: "Retries" } }],
};

const setup = (t: Task = task(), opts: { stale?: boolean; session?: Session | null } = {}) => {
  vi.spyOn(api, "taskPrs").mockResolvedValue(prs as never);
  const onChanged = vi.fn();
  render(
    <LiveContext.Provider value={opts.stale ? { kind: "stale", lastSeen: null } : { kind: "connected" }}>
      <Details task={t} session={opts.session === undefined ? session : opts.session} onChanged={onChanged} />
    </LiveContext.Provider>,
  );
  return onChanged;
};

describe("Details", () => {
  it("shows the PR with its CI and the Jira ticket as read-only text", async () => {
    setup();
    const link = (await screen.findByText(/#12/)).closest("a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("https://github.com/o/r/pull/12");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.getByText(/Passing/)).toBeTruthy();
    expect(screen.getByText("PROJ-7")).toBeTruthy();
    expect(screen.getByText("keep it small")).toBeTruthy();
  });

  it("saving mode and autopilot call their routes", async () => {
    const sm = vi.spyOn(api, "setSavingMode").mockResolvedValue(task({ saving_mode: true }));
    const ap = vi.spyOn(api, "setAutopilot").mockResolvedValue(task());
    const onChanged = setup();
    fireEvent.click(await screen.findByLabelText("Saving mode"));
    await waitFor(() => expect(sm).toHaveBeenCalledWith("PROJ-7", true));
    fireEvent.click(screen.getByLabelText("Autopilot"));
    await waitFor(() => expect(ap).toHaveBeenCalledWith("PROJ-7", "on"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("a paused autopilot can be resumed", async () => {
    const ap = vi.spyOn(api, "setAutopilot").mockResolvedValue(task());
    setup(task({ autopilot: { state: "paused", reason: "ci", since: "x" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Resume autopilot" }));
    await waitFor(() => expect(ap).toHaveBeenCalledWith("PROJ-7", "resume"));
  });

  it("mark done, then Undo reopens it", async () => {
    const done = vi.spyOn(api, "done").mockResolvedValue(task({ status: { type: "done" } }));
    const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as done" }));
    await waitFor(() => expect(done).toHaveBeenCalledWith("PROJ-7"));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(reopen).toHaveBeenCalledWith("PROJ-7"));
  });

  it("a done task offers Reopen, and Undo marks it done again", async () => {
    const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
    const done = vi.spyOn(api, "done").mockResolvedValue(task({ status: { type: "done" } }));
    setup(task({ status: { type: "done" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(reopen).toHaveBeenCalledWith("PROJ-7"));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(done).toHaveBeenCalledWith("PROJ-7"));
  });

  it("stopping the agent asks first", async () => {
    const stop = vi.spyOn(api, "stopSession").mockResolvedValue(null);
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Stop the agent" }));
    expect(stop).not.toHaveBeenCalled();
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(stop).toHaveBeenCalledWith("s1"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cancelling the sheet stops nothing; no session: no stop button", async () => {
    const stop = vi.spyOn(api, "stopSession").mockResolvedValue(null);
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Stop the agent" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(stop).not.toHaveBeenCalled();
    cleanup();
    setup(task(), { session: null });
    await screen.findByText(/#12/);
    expect(screen.queryByRole("button", { name: "Stop the agent" })).toBeNull();
  });

  it("stale feed disables every change", async () => {
    setup(task(), { stale: true });
    await screen.findByText(/#12/);
    for (const name of ["Mark as done", "Stop the agent"]) expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Saving mode") as HTMLInputElement).disabled).toBe(true);
  });

  it("an error from the daemon is shown", async () => {
    vi.spyOn(api, "done").mockRejectedValue(new Error("not now"));
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as done" }));
    await screen.findByText("not now");
  });
});
