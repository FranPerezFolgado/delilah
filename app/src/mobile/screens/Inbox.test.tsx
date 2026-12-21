// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, type InboxItem, type Project, type Session } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext, type Live } from "../live";
import { Inbox } from "./Inbox";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const base = { task: "P-1", text: null, since: null, session: { id: "s1", label: "main", primary: true, live: true } };
const perm = { ...base, id: "p", kind: "permission", title: "Permission", permission: { id: "a1", tool: "Bash", summary: "ls", suggestion: null, rule: null } } as InboxItem;
const q = { ...base, id: "q", kind: "question", title: "Question", ask: { id: "q1", questions: [{ question: "Which?", options: [{ label: "A" }] }] } } as InboxItem;
const plan = { ...base, id: "h", kind: "handoff", title: "Plan" } as InboxItem;
const done = { ...base, id: "d", kind: "turn-done", title: "Turn finished" } as InboxItem;
const sess = (id: string, state: Session["state"]) => ({ id, task: "P-1", kind: "claude", live: true, state }) as Session;

function fakeLive() {
  const cbs = new Set<(t: string) => void>();
  const live = { onEvent: (cb: (t: string) => void) => (cbs.add(cb), () => cbs.delete(cb)) } as unknown as Live;
  return { live, emit: (t: string) => cbs.forEach((cb) => cb(t)) };
}

const setup = (inbox: InboxItem[], sessions: Session[] = [], opts: { stale?: boolean; live?: Live } = {}) => {
  vi.spyOn(api, "inbox").mockResolvedValue(inbox);
  vi.spyOn(api, "sessions").mockResolvedValue(sessions);
  return render(
    <LiveContext.Provider value={opts.stale ? { kind: "stale", lastSeen: null } : { kind: "connected" }}>
      <Inbox live={opts.live ?? null} />
    </LiveContext.Provider>,
  );
};

describe("Inbox states", () => {
  it("empty: says nothing waits and when the agents last did something", async () => {
    setup([], [{ ...sess("a", "paused"), live: false, last_activity_at: new Date(Date.now() - 5 * 60_000).toISOString(), last_message: "Tests pass" } as Session]);
    await screen.findByText("Nothing is waiting for you.");
    expect(await screen.findByText(/Last activity: P-1 · Tests pass/)).toBeTruthy();
  });

  it("empty without any activity has no last-activity line", async () => {
    setup([]);
    await screen.findByText("Nothing is waiting for you.");
    expect(screen.queryByText(/Last activity/)).toBeNull();
  });

  it("an error shows the reason with Retry, not the empty state, and Retry loads again", async () => {
    vi.spyOn(api, "inbox").mockRejectedValueOnce(new Error("boom")).mockResolvedValue([perm]);
    vi.spyOn(api, "sessions").mockResolvedValue([]);
    render(
      <LiveContext.Provider value={{ kind: "connected" }}>
        <Inbox live={null} />
      </LiveContext.Provider>,
    );
    expect((await screen.findByRole("alert")).textContent).toContain("boom");
    expect(screen.queryByText("Nothing is waiting for you.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Permission");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Inbox", () => {
  it("Waiting shows the permission, question and plan; All adds the rest", async () => {
    setup([perm, q, plan, done]);
    await screen.findByText("Permission");
    expect(screen.getByText("Question")).toBeTruthy();
    expect(screen.getByText("Plan")).toBeTruthy();
    expect(screen.queryByText("Turn finished")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Turn finished")).toBeTruthy();
  });

  it("empty: says nothing waits", async () => {
    setup([]);
    await screen.findByText("Nothing is waiting for you.");
  });

  it("an ask answered elsewhere disappears on the next inbox event", async () => {
    const { live, emit } = fakeLive();
    setup([perm, q], [], { live });
    await screen.findByText("Question");
    vi.mocked(api.inbox).mockResolvedValue([perm]);
    act(() => emit("inbox"));
    await waitFor(() => expect(screen.queryByText("Question")).toBeNull());
    expect(screen.getByText("Permission")).toBeTruthy();
  });

  it("an answered card shows its result, leaves Waiting and stays as a result line in All", async () => {
    setup([perm]);
    vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    await screen.findByText("Permission");
    vi.mocked(api.inbox).mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(screen.queryByText("Permission")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText(/Permission · Approved/)).toBeTruthy();
  });

  it("dismisses a done item", async () => {
    setup([done]);
    const spy = vi.spyOn(api, "dismissInbox").mockResolvedValue(null);
    fireEvent.click(await screen.findByRole("button", { name: "All" }));
    vi.mocked(api.inbox).mockResolvedValue([]);
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(spy).toHaveBeenCalledWith("d");
    await waitFor(() => expect(screen.queryByText("Turn finished")).toBeNull());
  });

  it("stale: every action is disabled", async () => {
    setup([perm], [sess("a", "working")], { stale: true });
    await screen.findByText("Permission");
    for (const name of ["Approve", "Deny", "Confirm", "+ Idea", /Stop all/]) {
      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("+ Idea creates a backlog task from a title, with no agent", async () => {
    setup([]);
    vi.spyOn(api, "projects").mockResolvedValue([{ name: "web" } as Project]);
    const create = vi.spyOn(api, "createTask").mockResolvedValue({} as never);
    fireEvent.click(await screen.findByRole("button", { name: "+ Idea" }));
    const save = screen.getByRole("button", { name: "Save to backlog" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: " Try dark mode " } });
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    await screen.findByText("Idea saved to web");
    expect(create).toHaveBeenCalledWith({ title: "Try dark mode", project: "web", free: true });
  });

  it("Stop all names the count, asks first and stops after confirming", async () => {
    setup([], [sess("a", "working"), sess("b", "working"), sess("c", "waiting")]);
    const stop = vi.spyOn(api, "stopAll").mockResolvedValue({ stopped: 2 });
    fireEvent.click(await screen.findByRole("button", { name: /Stop all/ }));
    expect(stop).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Stop 2 agents" });
    fireEvent.click(dialog.querySelectorAll("button")[0]);
    await screen.findByText("2 agents stopped");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("Stop all is absent with nothing working", async () => {
    setup([], [sess("c", "waiting")]);
    await screen.findByText("Nothing is waiting for you.");
    expect(screen.queryByRole("button", { name: /Stop all/ })).toBeNull();
  });

  it("Stop all shows why it failed", async () => {
    setup([], [sess("a", "working")]);
    vi.spyOn(api, "stopAll").mockRejectedValue(new Error("Mac asleep"));
    fireEvent.click(await screen.findByRole("button", { name: /Stop all/ }));
    fireEvent.click(screen.getByRole("dialog").querySelectorAll("button")[0]);
    await screen.findByText("Mac asleep");
  });
});

describe("Inbox digest", () => {
  const digest = { since: "2026-12-01T00:00:00Z", items: [{ task: "P-1", title: "Fix login", kind: "pr-merged", outcome: "done", at: "2026-12-02T10:00:00Z" }] };

  it("shows 'While you were away' and dismisses it as seen", async () => {
    vi.spyOn(api, "digest").mockResolvedValue(digest);
    const seen = vi.spyOn(api, "digestSeen").mockResolvedValue(null);
    setup([]);
    expect(await screen.findByText("While you were away")).toBeTruthy();
    expect(screen.getByText(/Fix login/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(screen.queryByText("While you were away")).toBeNull());
    expect(seen).toHaveBeenCalled();
  });

  it("shows nothing when nothing happened or the digest fails", async () => {
    const d = vi.spyOn(api, "digest").mockResolvedValue({ since: "x", items: [] });
    setup([]);
    await screen.findByText("Nothing is waiting for you.");
    expect(screen.queryByText("While you were away")).toBeNull();
    cleanup();
    d.mockRejectedValue(new Error("down"));
    setup([]);
    await screen.findByText("Nothing is waiting for you.");
    expect(screen.queryByText("While you were away")).toBeNull();
  });
});
