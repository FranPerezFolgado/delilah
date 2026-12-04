// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, ApiError, DEFAULT_PROJECT_SETTINGS, NEEDS_YOU, type Handoff, type InboxItem, type Task } from "../api";
import { setLanguage } from "../i18n";
import { statusOf } from "../vocab";
import * as platform from "../platform";
import { InboxView } from "./InboxView";
import { ToastHost, clearToasts } from "./ui";

const item: InboxItem = {
  id: "item-1", kind: "pr-failed",
  task: "PROJ-1",
  title: "Reintentos",
  session: null,
  text: "CI falló: test",
  since: null,
  pr: { notice: 7, url: "https://github.com/o/r/pull/3", repo: "r" },
};

const view = (onChanged = () => {}) =>
  render(<InboxView items={[item]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);

/** Fake matchMedia: a query `(max-width: N px)` matches when the window is at most N wide. */
const setWidth = (w: number) => {
  window.matchMedia = ((q: string) => {
    const max = Number(/max-width:\s*(\d+)px/.exec(q)?.[1] ?? Infinity);
    return { matches: w <= max, media: q, addEventListener: () => {}, removeEventListener: () => {} };
  }) as unknown as typeof window.matchMedia;
};

beforeEach(() => setLanguage("en"));
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("InboxView pill", () => {
  it("shows the one count with its unit, leaving out what does not need you", () => {
    const mk = (kind: InboxItem["kind"], n: number): InboxItem => ({ ...item, id: `${kind}-${n}`, kind, pr: undefined, task: `T-${n}` });
    render(<InboxView items={[mk("error", 1), mk("failed", 2), mk("turn-done", 3)]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
    expect(screen.getByText("2 items to resolve")).toBeTruthy();
  });
});

describe("InboxView PR items", () => {
  it("forwards the notice to the agent", async () => {
    const fwd = vi.spyOn(api, "forwardNotice").mockResolvedValue(null);
    const onChanged = vi.fn();
    view(onChanged);
    fireEvent.click(screen.getByText("Ask the agent to fix it"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(fwd).toHaveBeenCalledWith(7);
  });

  it("shows the daemon's message and disables the button on 409", async () => {
    vi.spyOn(api, "forwardNotice").mockRejectedValue(
      new ApiError("paused until 14:30", 409, false, undefined, "2026-10-21T14:30:00Z"),
    );
    view();
    fireEvent.click(screen.getByText("Ask the agent to fix it"));
    await waitFor(() => expect(screen.getByText("paused until 14:30")).toBeTruthy());
    expect((screen.getByText("Ask the agent to fix it") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the button enabled on a 409 that is not a pause", async () => {
    vi.spyOn(api, "forwardNotice").mockRejectedValue(new ApiError("no agent session", 409));
    view();
    fireEvent.click(screen.getByText("Ask the agent to fix it"));
    await waitFor(() => expect(screen.getByText("no agent session")).toBeTruthy());
    expect((screen.getByText("Ask the agent to fix it") as HTMLButtonElement).disabled).toBe(false);
  });

  it("dismisses the notice", async () => {
    const dis = vi.spyOn(api, "dismissNotice").mockResolvedValue(null);
    view();
    fireEvent.click(screen.getByText("Discard"));
    await waitFor(() => expect(dis).toHaveBeenCalledWith(7));
  });

  it("opens the PR externally", () => {
    const open = vi.spyOn(platform, "openExternal").mockResolvedValue();
    view();
    fireEvent.click(screen.getByText("Open PR"));
    expect(open).toHaveBeenCalledWith("https://github.com/o/r/pull/3");
  });
});

describe("InboxView pr-blocked", () => {
  const blocked: InboxItem = { ...item, kind: "pr-blocked", text: "Hay cambios sin subir" };
  const viewBlocked = (onChanged = () => {}) =>
    render(<InboxView items={[blocked]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);

  it("archives anyway after confirming, then dismisses the notice", async () => {
    const arch = vi.spyOn(api, "archive").mockResolvedValue({} as never);
    const dis = vi.spyOn(api, "dismissNotice").mockResolvedValue(null);
    viewBlocked();
    fireEvent.click(screen.getByText("Archive anyway"));
    expect(arch).not.toHaveBeenCalled();
    expect(screen.getByText(/workspace and any remaining local branches will be removed/)).toBeTruthy();
    fireEvent.click(screen.getByText("Yes, archive"));
    await waitFor(() => expect(dis).toHaveBeenCalledWith(7));
    expect(arch).toHaveBeenCalledWith("PROJ-1", true);
  });

  it("shows the error and keeps the notice when archiving fails", async () => {
    vi.spyOn(api, "archive").mockRejectedValue(new ApiError("boom", 500));
    const dis = vi.spyOn(api, "dismissNotice").mockResolvedValue(null);
    viewBlocked();
    fireEvent.click(screen.getByText("Archive anyway"));
    fireEvent.click(screen.getByText("Yes, archive"));
    await waitFor(() => expect(screen.getByText("boom")).toBeTruthy());
    expect(dis).not.toHaveBeenCalled();
  });

  it("dismisses the notice", async () => {
    const dis = vi.spyOn(api, "dismissNotice").mockResolvedValue(null);
    viewBlocked();
    fireEvent.click(screen.getByText("Discard"));
    await waitFor(() => expect(dis).toHaveBeenCalledWith(7));
  });
});

const handoffItem: InboxItem = {
  id: "item-1", kind: "handoff",
  task: "PROJ-1",
  title: "Reintentos",
  session: { id: "s-1", label: "Claude", primary: true, live: true },
  text: "Las tareas están listas. ¿Implementar en una sesión nueva?",
  since: null,
};

const taskWith = (handoff: Handoff | null): Task => ({
  created_at: "2026-01-01T00:00:00Z", finished_at: null, key: "PROJ-1",
  title: "Reintentos",
  project: "web",
  workflow: "feature",
  phase: null,
  status: { type: "waiting-for-user" },
  saving_mode: true, title_source: "initial", previous_title: null, branch_error: null,
  handoff,
});

const show = (handoff: Handoff | null, onChanged = vi.fn()) => {
  vi.spyOn(api, "tasks").mockResolvedValue([taskWith(handoff)]);
  return render(<InboxView items={[handoffItem]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);
};

describe("InboxView handoff item", () => {
  beforeEach(() => setLanguage("es"));

  it("offers to implement in a new session or to stay", async () => {
    const call = vi.spyOn(api, "handoff").mockResolvedValue(taskWith(null));
    const onChanged = vi.fn();
    const { findByText, getByText } = show({ to: "implement", stage: "offered" }, onChanged);
    fireEvent.click(await findByText("Implementar en sesión nueva"));
    await waitFor(() => expect(call).toHaveBeenCalledWith("PROJ-1", "confirm"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    fireEvent.click(getByText("Seguir aquí"));
    await waitFor(() => expect(call).toHaveBeenLastCalledWith("PROJ-1", "decline"));
  });

  it("disables the buttons while the request runs", async () => {
    let finish: (t: Task) => void = () => {};
    vi.spyOn(api, "handoff").mockReturnValue(new Promise((r) => (finish = r)));
    const { findByText, getByText } = show({ to: "implement", stage: "offered" });
    fireEvent.click(await findByText("Implementar en sesión nueva"));
    await waitFor(() => expect((getByText("Seguir aquí") as HTMLButtonElement).disabled).toBe(true));
    expect((getByText("Implementar en sesión nueva") as HTMLButtonElement).disabled).toBe(true);
    finish(taskWith(null));
  });

  it("shows the failure with a retry", async () => {
    const call = vi.spyOn(api, "handoff").mockResolvedValue(taskWith(null));
    const { findByText, queryByText } = show({ to: "implement", stage: "failed", error: "sin red" });
    expect(await findByText(/sin red/)).toBeTruthy();
    expect(queryByText("Seguir aquí")).toBeNull();
    fireEvent.click(await findByText("Reintentar"));
    await waitFor(() => expect(call).toHaveBeenCalledWith("PROJ-1", "retry"));
  });

  it("shows no buttons while saving", async () => {
    const { queryByText } = show({ to: "implement", stage: "saving" });
    await waitFor(() => expect(document.querySelector(".ac-text")?.textContent).toMatch(/sesión nueva/));
    await Promise.resolve();
    expect(queryByText("Seguir aquí")).toBeNull();
    expect(queryByText("Reintentar")).toBeNull();
  });

  it("shows a 409 instead of crashing", async () => {
    vi.spyOn(api, "handoff").mockRejectedValue(new ApiError("ya empezó", 409));
    const { findByText } = show({ to: "implement", stage: "offered" });
    fireEvent.click(await findByText("Implementar en sesión nueva"));
    expect(await findByText("ya empezó")).toBeTruthy();
  });
});

describe("InboxView proposal item", () => {
  it("links the created task and opens it", async () => {
    vi.spyOn(api, "answerAsk").mockResolvedValue({ task: "LIBRE-9" });
    const onOpenTask = vi.fn();
    const proposal: InboxItem = {
      ...item,
      kind: "question",
      ask: { id: "a9", questions: [{ question: "¿Creo la tarea?", options: [] }], proposal: { title: "Idea", brief: "brief" } },
    };
    render(<InboxView items={[proposal]} onOpenTask={onOpenTask} onOpenChanges={() => {}} onChanged={() => {}} />);
    fireEvent.click(screen.getByText("Create"));
    const link = await screen.findByText("LIBRE-9");
    fireEvent.click(link);
    expect(onOpenTask).toHaveBeenCalledWith("LIBRE-9");
  });
});

describe("InboxView proposal autopilot", () => {
  const proposal: InboxItem = {
    ...item,
    kind: "question",
    task: "@web",
    ask: { id: "a9", questions: [{ question: "¿Creo la tarea?", options: [] }], proposal: { title: "Idea", brief: "brief" } },
  };
  const project = (settings: typeof DEFAULT_PROJECT_SETTINGS) => ({ name: "web", path: "/w", kind: "repo" as const, workflow: "project", settings });
  const mount = (projects: ReturnType<typeof project>[]) => render(<InboxView items={[proposal]} projects={projects} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);

  it("offers Create with autopilot when the idea's project is phased", async () => {
    mount([project({ ...DEFAULT_PROJECT_SETTINGS, workflow: { kind: "phased", plan: "/p", implement: "/i", review: "/r" } })]);
    expect(await screen.findByText("Create with autopilot")).toBeTruthy();
  });

  it("does not when the project is not phased", async () => {
    mount([project(DEFAULT_PROJECT_SETTINGS)]);
    expect(screen.queryByText("Create with autopilot")).toBeNull();
  });
});

describe("InboxView permission items", () => {
  const perm: InboxItem = {
    ...item,
    kind: "permission",
    session: { id: "s1", label: "main", primary: true, live: true },
    text: "Bash: npm test",
    pr: undefined,
    permission: { id: "p1", tool: "Bash", summary: "npm test", suggestion: null, rule: null },
  };

  it("renders the card, with allow-always disabled and explained when there is no rule", () => {
    render(<InboxView items={[perm]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
    expect((screen.getByText("Always allow in this task").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("No bounded rule to save")).toBeTruthy();
  });

  it("offers no terminal button for a chat-mode ask, but does for a terminal one", () => {
    const { unmount } = render(
      <InboxView items={[perm]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />,
    );
    expect(screen.queryByText("Answer in its terminal")).toBeNull();
    unmount();
    render(
      <InboxView items={[{ ...perm, permission: undefined }]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />,
    );
    expect(screen.getByText("Answer in its terminal")).toBeTruthy();
  });

  it("shows the rule next to allow always", () => {
    const withRule = { ...perm, permission: { ...perm.permission!, rule: "Bash(npm test)" } };
    render(<InboxView items={[withRule]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
    expect(screen.getByText("Always allow in this task")).toBeTruthy();
    expect(screen.getByText("Bash(npm test)")).toBeTruthy();
  });
});

describe("InboxView base-stale", () => {
  const stale: InboxItem = {
    id: "item-1", kind: "base-stale",
    task: "PROJ-1",
    title: "Reintentos",
    session: null,
    text: "No se pudo actualizar r (sin red); se usó main",
    since: null,
    notice: 9,
  };
  const viewStale = (onChanged = () => {}) =>
    render(<InboxView items={[stale]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);

  it("shows the label and the text, with no PR actions", () => {
    viewStale();
    expect(screen.getByText("Branch may be behind")).toBeTruthy();
    expect(document.querySelector(".ac-text")?.textContent).toBe("No se pudo actualizar r (sin red); se usó main");
    expect(screen.queryByText("Open PR")).toBeNull();
    expect(screen.queryByText("Ask the agent to fix it")).toBeNull();
  });

  it("dismisses the notice by its id", async () => {
    const dis = vi.spyOn(api, "dismissNotice").mockResolvedValue(null);
    const onChanged = vi.fn();
    viewStale(onChanged);
    fireEvent.click(screen.getByText("Discard"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(dis).toHaveBeenCalledWith(9);
  });
});

describe("InboxView branch item", () => {
  const branch: InboxItem = { ...item, kind: "branch", text: "no remote", pr: undefined };

  it("shows the error and retries the branch", async () => {
    const retry = vi.spyOn(api, "retryBranch").mockResolvedValue({} as Task);
    const onChanged = vi.fn();
    render(<InboxView items={[branch]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);
    expect(screen.getByText("The branch could not be created: no remote")).toBeTruthy();
    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(retry).toHaveBeenCalledWith("PROJ-1");
  });

  it.each([404, 409])("refreshes the list when the retry gets a %i, and keeps the error", async (status) => {
    vi.spyOn(api, "retryBranch").mockRejectedValue(new ApiError("the task is on its branch already", status));
    const onChanged = vi.fn();
    render(<InboxView items={[branch]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);
    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByText("the task is on its branch already")).toBeTruthy();
  });

  it("does not refresh on other failures of the retry", async () => {
    vi.spyOn(api, "retryBranch").mockRejectedValue(new ApiError("boom", 500));
    const onChanged = vi.fn();
    render(<InboxView items={[branch]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);
    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() => expect(screen.getByText("boom")).toBeTruthy());
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe("InboxView autopilot items", () => {
  const ap: InboxItem = { ...item, kind: "autopilot", text: "The review keeps failing", pr: undefined };
  const viewAp = (onChanged = () => {}) =>
    render(<InboxView items={[ap]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);

  it("shows the reason and resumes autopilot", async () => {
    const set = vi.spyOn(api, "setAutopilot").mockResolvedValue({} as Task);
    const onChanged = vi.fn();
    viewAp(onChanged);
    expect(document.querySelector(".ac-text")?.textContent).toBe("The review keeps failing");
    fireEvent.click(screen.getByText("Resume autopilot"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(set).toHaveBeenCalledWith("PROJ-1", "resume");
  });

  it("turns autopilot off to carry on by hand", async () => {
    const set = vi.spyOn(api, "setAutopilot").mockResolvedValue({} as Task);
    viewAp();
    fireEvent.click(screen.getByText("Carry on by hand"));
    await waitFor(() => expect(set).toHaveBeenCalledWith("PROJ-1", "off"));
  });
});

describe("InboxView list and detail", () => {
  const notice = (n: number, extra: Partial<InboxItem> = {}): InboxItem => ({
    kind: "turn-done",
    task: "PROJ-1",
    title: "Reintentos",
    session: null,
    text: `Done ${n}`,
    since: null,
    id: `turn-done:PROJ-1:s${n}:${n}`,
    ...extra,
  });
  const renderView = (items: InboxItem[], onChanged = () => {}) =>
    render(<InboxView items={items} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);

  it("lists by task in a listbox and shows the count and the selected detail", () => {
    renderView([notice(1), notice(2), notice(3, { task: "PROJ-2", title: "Otra" })]);
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(screen.getAllByRole("option").length).toBe(3);
    expect(screen.getByText("1 of 2")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("option")[2]);
    expect(screen.queryByText("1 of 2")).toBeNull();
    expect(screen.getAllByText("Done 3").length).toBeGreaterThan(1);
  });

  it("moves the selection with the arrow keys", () => {
    renderView([notice(1), notice(2)]);
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
  });

  it("dismisses a notice with Quitar", async () => {
    const dis = vi.spyOn(api, "dismissInbox").mockResolvedValue(null);
    const onChanged = vi.fn();
    renderView([notice(1)], onChanged);
    fireEvent.click(screen.getByText("Remove"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(dis).toHaveBeenCalledWith("turn-done:PROJ-1:s1:1");
  });

  it("undoes the detail-pane Quitar from the toast", async () => {
    clearToasts();
    vi.spyOn(api, "dismissInbox").mockResolvedValue(null);
    const restore = vi.spyOn(api, "restoreInbox").mockResolvedValue(null);
    render(<><InboxView items={[notice(1)]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} /><ToastHost /></>);
    fireEvent.click(screen.getByText("Remove"));
    fireEvent.click(await screen.findByText("Undo"));
    await waitFor(() => expect(restore).toHaveBeenCalledWith(["turn-done:PROJ-1:s1:1"]));
    clearToasts();
  });

  it("undoes the row ✕ from the toast", async () => {
    clearToasts();
    vi.spyOn(api, "dismissInbox").mockResolvedValue(null);
    const restore = vi.spyOn(api, "restoreInbox").mockResolvedValue(null);
    render(<><InboxView items={[notice(1)]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} /><ToastHost /></>);
    fireEvent.click(document.querySelector(".ib-x")!);
    fireEvent.click(await screen.findByText("Undo"));
    await waitFor(() => expect(restore).toHaveBeenCalledWith(["turn-done:PROJ-1:s1:1"]));
    clearToasts();
  });

  it("offers no Quitar on a blocking notice", () => {
    renderView([{ ...item, id: "pr-failed:PROJ-1:7:1" }]);
    expect(screen.queryByText("Remove")).toBeNull();
  });

  it("clears the notices and undoes it from the toast", async () => {
    clearToasts();
    vi.spyOn(api, "clearInbox").mockResolvedValue({ ids: ["a", "b"] });
    const restore = vi.spyOn(api, "restoreInbox").mockResolvedValue(null);
    render(<><InboxView items={[notice(1)]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} /><ToastHost /></>);
    fireEvent.click(screen.getByText("Clear notices"));
    fireEvent.click(await screen.findByText("Undo"));
    await waitFor(() => expect(restore).toHaveBeenCalledWith(["a", "b"]));
    clearToasts();
  });

  it("disables Limpiar avisos when only blocking items remain", () => {
    renderView([{ ...item, id: "pr-failed:PROJ-1:7:1" }]);
    expect((screen.getByText("Clear notices") as HTMLButtonElement).disabled).toBe(true);
  });

  it("never offers Quitar nor clears base-stale or setup-error items", () => {
    renderView([{ ...item, id: "bs1", kind: "base-stale", pr: undefined, text: "x" }, { ...item, id: "f1", kind: "failed", pr: undefined, text: "y" }]);
    expect(screen.queryByLabelText("Dismiss notice")).toBeNull();
    expect((screen.getByText("Clear notices") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the empty state with the latest activity", async () => {
    vi.spyOn(api, "sessions").mockResolvedValue([
      { id: "s", task: "PROJ-9", last_activity_at: new Date().toISOString(), last_message: "ran tests" } as never,
    ]);
    renderView([]);
    expect(screen.getByText("Nothing is waiting for you")).toBeTruthy();
    expect(await screen.findByText(/Last activity: PROJ-9 · ran tests · just now/)).toBeTruthy();
  });
});

describe("InboxView Resuelto line", () => {
  const mk = (id: string, extra: Partial<InboxItem> = {}): InboxItem => ({ ...item, id, pr: undefined, text: `Text ${id}`, ...extra });
  const mount = (items: InboxItem[]) =>
    render(<InboxView items={items} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
  const next = (r: ReturnType<typeof mount>, items: InboxItem[]) =>
    r.rerender(<InboxView items={items} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);

  it("shows it when an item that needed the person is answered", () => {
    const keep = mk("keep", { kind: "question", task: "PROJ-2" });
    const r = mount([mk("a", { kind: "question" }), keep]);
    next(r, [keep]);
    expect(screen.getByText("Resolved")).toBeTruthy();
  });

  it("does not show it for a notice that was dismissed or cleared", () => {
    const keep = mk("keep", { kind: "question", task: "PROJ-2" });
    const r = mount([mk("n", { kind: "turn-done" }), keep]);
    next(r, [keep]);
    expect(screen.queryByText("Resolved")).toBeNull();
  });

  it("does not show it for an item that lapsed", () => {
    const keep = mk("keep", { kind: "question", task: "PROJ-2" });
    const r = mount([mk("e", { kind: "turn-done", expires_at: new Date(Date.now() - 1000).toISOString() }), keep]);
    next(r, [keep]);
    expect(screen.queryByText("Resolved")).toBeNull();
  });
});

describe("InboxView at width", () => {
  it("keeps the detail inline at 1280", () => {
    setWidth(1280);
    view();
    expect(document.querySelector(".ib-detail")).toBeTruthy();
    expect(document.querySelector(".ib-scrim")).toBeNull();
  });

  it("uses its own root class, not the icon-button .ib (32x32) that squeezed the panes", () => {
    setWidth(1280);
    view();
    const root = document.querySelector(".ib-list")!.parentElement!;
    expect(root.classList.contains("ib-root")).toBe(true);
    expect(root.classList.contains("ib")).toBe(false);
  });

  it("opens the detail as an overlay below 1200, closed by «Cerrar» and Esc", () => {
    setWidth(1100);
    view();
    expect(document.querySelector(".ib-detail")).toBeNull();
    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(document.querySelector(".ib-overlay")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.querySelector(".ib-overlay")).toBeNull();
    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(document.querySelector(".ib-overlay")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector(".ib-overlay")).toBeNull();
  });
});

describe("InboxView pr-autofix", () => {
  const stopped: InboxItem = {
    id: "item-9", kind: "pr-autofix", task: "PROJ-1", title: "Reintentos", session: null,
    text: "CI autofix gave up after 3 attempts", since: null, notice: 11, repo: "api", reason: "limit", attempts: 3,
  };
  const show = (onChanged = () => {}) =>
    render(<InboxView items={[stopped]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);

  it("retries autofix on its repo", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue({ account: null, problem: null, prs: [] });
    const set = vi.spyOn(api, "setAutofix").mockResolvedValue({} as Task);
    const onChanged = vi.fn();
    show(onChanged);
    expect(screen.getByText("CI autofix stopped")).toBeTruthy();
    fireEvent.click(screen.getByText("Retry autofix"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(set).toHaveBeenCalledWith("PROJ-1", "retry", "api");
  });

  it("retries on the PR matching pr_url when the task has several in the repo", async () => {
    const mk = (id: number, n: number) =>
      ({ id, repo: "api", number: n, url: `https://github.com/me/repo/pull/${n}` }) as never;
    vi.spyOn(api, "taskPrs").mockResolvedValue({ account: null, problem: null, prs: [mk(7, 42), mk(8, 43)] });
    const set = vi.spyOn(api, "setAutofix").mockResolvedValue({} as Task);
    const onChanged = vi.fn();
    render(<InboxView items={[{ ...stopped, pr_url: "https://github.com/me/repo/pull/43" }]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);
    fireEvent.click(screen.getByText("Retry autofix"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(set).toHaveBeenCalledWith("PROJ-1", "retry", undefined, 8);
  });

  it("dismisses the notice", async () => {
    const dismiss = vi.spyOn(api, "dismissNotice").mockResolvedValue(null as never);
    show();
    fireEvent.click(screen.getByText("Discard"));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith(11));
  });

  it("still renders an unknown kind", () => {
    render(<InboxView items={[{ ...stopped, kind: "from-the-future" as never }]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
    expect(screen.getAllByText("CI autofix gave up after 3 attempts").length).toBeGreaterThan(0);
  });
});

describe("InboxView list focus", () => {
  const mk = (id: string, task = "PROJ-1"): InboxItem => ({ ...item, id, task, title: task });
  const list = (items: InboxItem[]) => (
    <InboxView items={items} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />
  );
  const options = () => screen.getAllByRole("option") as HTMLElement[];
  const abc = [mk("a"), mk("b"), mk("c")];

  it("keeps focus on the same row when a refresh reorders the items", () => {
    const { rerender } = render(list(abc));
    options()[1].focus();
    const focusedText = options()[1].textContent;
    rerender(list([abc[2], abc[1], abc[0]]));
    expect(document.activeElement).toBe(options()[1]);
    expect(document.activeElement!.textContent).toBe(focusedText);
    expect(options().map((o) => o.getAttribute("aria-selected"))).toBeDefined();
  });

  it("moves focus to the next row when the focused one disappears", () => {
    const { rerender } = render(list([{ ...abc[0], text: "one" }, { ...abc[1], text: "two" }, { ...abc[2], text: "three" }]));
    options()[1].focus();
    rerender(list([{ ...abc[0], text: "one" }, { ...abc[2], text: "three" }]));
    expect(document.activeElement).toBe(options()[1]);
    expect(document.activeElement!.textContent).toContain("three");
  });

  it("moves focus to the previous row when the last one disappears", () => {
    const { rerender } = render(list([{ ...abc[0], text: "one" }, { ...abc[1], text: "two" }]));
    options()[1].focus();
    rerender(list([{ ...abc[0], text: "one" }]));
    expect(document.activeElement).toBe(options()[0]);
  });

  it("moves focus to main when the only row disappears and the list unmounts", () => {
    const shell = (items: InboxItem[]) => <main>{list(items)}</main>;
    const { rerender, container } = render(shell([abc[0]]));
    options()[0].focus();
    rerender(shell([]));
    expect(document.activeElement).toBe(container.querySelector("main"));
  });
});

describe("InboxView board parity", () => {
  // Every board status, by type; the ones the board labels "Te espera" or "Error" are derived with statusOf.
  const ALL_STATUSES: Parameters<typeof statusOf>[0][] = [
    { type: "queued" }, { type: "preparing-workspace" }, { type: "running" }, { type: "waiting-for-user" },
    { type: "paused-by-limit", resume_at: "2030-01-01T10:00:00Z" }, { type: "done" },
    { type: "failed", reason: "boom" }, { type: "setup-failed", reason: "boom" },
  ];
  // The inbox kind that carries each such status. A new status that needs you must be added here.
  const KIND_OF: Record<string, InboxItem["kind"]> = { "waiting-for-user": "waiting", failed: "failed", "setup-failed": "failed" };
  const attention = ALL_STATUSES.filter((s) => ["Waiting for you", "Error"].includes(statusOf(s).label));
  const cases: { name: string; kind: InboxItem["kind"] }[] = [
    ...attention.map((s) => ({ name: (s as { type: string }).type, kind: KIND_OF[(s as { type: string }).type] })),
    { name: "branch-error", kind: "branch" },
    { name: "base-stale", kind: "base-stale" },
  ];

  it("derives at least the waiting and error statuses", () => {
    expect(attention.map((s) => (s as { type: string }).type).sort()).toEqual(["failed", "setup-failed", "waiting-for-user"]);
  });

  it.each(cases)("$name has an inbox item that opens the task", ({ kind }) => {
    expect(kind).toBeTruthy();
    expect(NEEDS_YOU).toContain(kind);
    const onOpenTask = vi.fn();
    const { container } = render(<InboxView items={[{ ...item, kind, pr: undefined, text: "x" }]} onOpenTask={onOpenTask} onOpenChanges={() => {}} onChanged={() => {}} />);
    fireEvent.click(container.querySelector("article .ib-task")!);
    expect(onOpenTask).toHaveBeenCalledWith("PROJ-1", undefined);
  });
});

describe("InboxView ready for review", () => {
  const ready: InboxItem = { ...item, id: "r1", kind: "review", text: "Cambios listos: 3 archivos", pr: { notice: 0, url: "https://github.com/o/r/pull/9", repo: "r" } };
  const show = (it: InboxItem, onOpenChanges = () => {}) =>
    render(<InboxView items={[it]} onOpenTask={() => {}} onOpenChanges={onOpenChanges} onChanged={() => {}} />);

  it("shows the label without any green check (the item carries no checks data), the summary and the links", () => {
    const open = vi.spyOn(platform, "openExternal").mockResolvedValue();
    const onChanges = vi.fn();
    const { container } = show(ready, onChanges);
    expect(screen.getByText("Ready to review", { selector: ".ib-ready *" })).toBeTruthy();
    expect(container.querySelector(".ib-ready svg, .ib-ready .c-done")).toBeNull();
    expect(screen.getAllByText("Cambios listos: 3 archivos").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Open changes"));
    expect(onChanges).toHaveBeenCalledWith("PROJ-1");
    fireEvent.click(screen.getByText("Open PR"));
    expect(open).toHaveBeenCalledWith("https://github.com/o/r/pull/9");
  });

  it("also covers suggest-review and omits the PR link without a PR", () => {
    const { container } = show({ ...ready, kind: "suggest-review", pr: undefined });
    expect(container.querySelector(".ib-ready")).toBeTruthy();
    expect(container.querySelector(".ib-ready .c-done")).toBeNull();
    expect(screen.queryByText("Open PR")).toBeNull();
  });

  it("drops a review item from the list once it is resolved", () => {
    const { rerender } = show(ready);
    expect(screen.getAllByText("Cambios listos: 3 archivos").length).toBeGreaterThan(0);
    rerender(<InboxView items={[]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />);
    expect(screen.queryByText("Cambios listos: 3 archivos")).toBeNull();
    expect(screen.queryByText("Ready to review")).toBeNull();
  });

  it("does not show it for other kinds", () => {
    const { container } = show(item);
    expect(container.querySelector(".ib-ready")).toBeNull();
  });
});

describe("InboxView expiring notices", () => {
  const inDays = (d: number) => new Date(Date.now() + d * 86_400_000 + 60_000).toISOString();
  const n = (id: string, extra: Partial<InboxItem> = {}): InboxItem => ({
    kind: "turn-done", task: "PROJ-1", title: "Reintentos", session: null, text: `Text ${id}`, since: null, id, ...extra,
  });
  const renderView = (items: InboxItem[], onChanged = () => {}) =>
    render(<><InboxView items={items} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} /><ToastHost /></>);

  it("asks for expired notices only when told to", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { calls.push(url); return new Response("[]", { status: 200 }); }));
    await api.inbox();
    await api.inbox(true);
    vi.unstubAllGlobals();
    expect(calls[0].endsWith("/api/v1/inbox")).toBe(true);
    expect(calls[1].endsWith("/api/v1/inbox?include_expired=1")).toBe(true);
  });

  it("shows the remaining time on a notice that expires, and not on one that does not", () => {
    renderView([n("a", { expires_at: inDays(2) }), n("b", { text: "No expiry" })]);
    expect(screen.getAllByText("expires in 2 d").length).toBe(1);
  });

  it("never shows a hint on a decision item, even with an expires_at", () => {
    renderView([{ ...item, id: "pr-failed:PROJ-1:7:1", expires_at: inDays(2) }]);
    expect(screen.queryByText(/expires in/)).toBeNull();
  });

  it("dismisses a notice from the cross in its row", async () => {
    const dis = vi.spyOn(api, "dismissInbox").mockResolvedValue(null);
    const onChanged = vi.fn();
    renderView([n("a", { expires_at: inDays(2) })], onChanged);
    fireEvent.click(screen.getByLabelText("Dismiss notice"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(dis).toHaveBeenCalledWith("a");
  });

  it("has no cross on items that await a decision", () => {
    renderView([{ ...item, id: "pr-failed:PROJ-1:7:1" }]);
    expect(screen.queryByLabelText("Dismiss notice")).toBeNull();
  });

  it("keeps Clear notices in the notices header", () => {
    renderView([n("a")]);
    const head = screen.getByText("Clear notices").closest(".ib-nhead");
    expect(head).toBeTruthy();
  });

  it("lists expired notices in a collapsed group, without hint, cross or count", async () => {
    const inbox = vi.spyOn(api, "inbox").mockResolvedValue([
      n("old", { text: "Gone notice", expires_at: new Date(Date.now() - 3_600_000).toISOString() }),
    ]);
    renderView([n("a")]);
    expect(screen.queryByText("Gone notice")).toBeNull();
    expect(inbox).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Expired"));
    expect(await screen.findByText("Gone notice")).toBeTruthy();
    expect(inbox).toHaveBeenCalledWith(true);
    expect(screen.queryByText(/expires in/)).toBeNull();
    expect(screen.getAllByLabelText("Dismiss notice").length).toBe(1);
    expect(screen.getAllByRole("option").length).toBe(1);
  });
});


describe("InboxView armed send", () => {
  const perm: InboxItem = {
    ...item,
    id: "perm-1",
    kind: "permission",
    session: { id: "s1", label: "main", primary: true, live: true },
    text: "Bash: npm test",
    pr: undefined,
    permission: { id: "p1", tool: "Bash", summary: "npm test", suggestion: null, rule: "Bash(npm test)" },
  };
  const other: InboxItem = { ...perm, id: "perm-2", task: "PROJ-2", title: "Otra", permission: { ...perm.permission!, id: "p2" } };
  const mount = (onChanged = () => {}) =>
    render(<InboxView items={[perm, other]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />);
  const elapse = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  beforeEach(() => {
    clearToasts();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("A arms allow once and sends nothing", async () => {
    const answer = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    mount();
    fireEvent.keyDown(document.body, { key: "a" });
    expect(screen.getByText("Allow once").closest("button")?.getAttribute("aria-pressed")).toBe("true");
    await elapse(10_000);
    expect(answer).not.toHaveBeenCalled();
  });

  it("⌘↵ starts the window; the call is only made after 5 s", async () => {
    const answer = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    const onChanged = vi.fn();
    mount(onChanged);
    fireEvent.keyDown(document.body, { key: "d" });
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    expect(screen.getByText(/Sending “Deny” in 5 s/)).toBeTruthy();
    await elapse(4900);
    expect(answer).not.toHaveBeenCalled();
    await elapse(200);
    expect(answer).toHaveBeenCalledWith("s1", "p1", "deny", "");
    expect(onChanged).toHaveBeenCalled();
  });

  it("Cancel sends nothing", async () => {
    const answer = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    mount();
    fireEvent.click(screen.getByText("Deny"));
    fireEvent.click(screen.getByText("Confirm").closest("button")!);
    fireEvent.click(screen.getByText("Cancel"));
    await elapse(10_000);
    expect(answer).not.toHaveBeenCalled();
  });

  it("a pending send survives changing the selection and still fires after 5 s", async () => {
    const answer = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    mount();
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    await elapse(2000);
    fireEvent.click(screen.getAllByRole("option")[1]);
    expect(screen.queryByText(/Sending “Allow once”/)).toBeNull();
    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(screen.getByText(/Sending “Allow once” in 3 s/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("option")[1]);
    await elapse(3100);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith("s1", "p1", "allow_once", undefined);
  });

  it("a pending send shows on its list row, with a keyboard Cancel that stops it", async () => {
    const answer = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    mount();
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    await elapse(1000);
    fireEvent.click(screen.getAllByRole("option")[1]);
    const strip = screen.getByText(/Sending in 4 s/);
    expect(screen.getAllByRole("option")[0].contains(strip)).toBe(true);
    const cancel = screen.getByRole("button", { name: "Cancel sending" });
    expect(cancel.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(cancel, { key: "Enter" });
    expect(screen.queryByText(/Sending in/)).toBeNull();
    await elapse(10_000);
    expect(answer).not.toHaveBeenCalled();
  });

  it("offers no Undo once it was sent", async () => {
    vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(
      <>
        <InboxView items={[perm]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} />
        <ToastHost />
      </>,
    );
    fireEvent.click(screen.getByText("Allow once"));
    fireEvent.click(screen.getByText("Confirm").closest("button")!);
    await elapse(5100);
    expect(screen.queryByText("Undo")).toBeNull();
  });
});

describe("InboxView keyboard model and row anatomy", () => {
  const mk = (id: string, task = "PROJ-1", extra: Partial<InboxItem> = {}): InboxItem => ({
    ...item, id, task, title: `Title ${task}`, text: `Text ${id}`, since: new Date(Date.now() - 5 * 60_000).toISOString(), ...extra,
  });
  const list = (items: InboxItem[], extra: Partial<Parameters<typeof InboxView>[0]> = {}) => (
    <InboxView items={items} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={() => {}} {...extra} />
  );
  const options = () => screen.getAllByRole("option") as HTMLElement[];
  const abc = [mk("a"), mk("b", "PROJ-2"), mk("c", "PROJ-3")];

  it("J and K move the selection and the focus", () => {
    render(list(abc));
    fireEvent.keyDown(document.body, { key: "j" });
    expect(options()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(options()[1]);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(options()[2]);
    fireEvent.keyDown(document.activeElement!, { key: "k" });
    expect(document.activeElement).toBe(options()[1]);
    expect(options()[1].getAttribute("aria-selected")).toBe("true");
  });

  it("does not take J or K while typing in a field", () => {
    const area = document.createElement("textarea");
    document.body.appendChild(area);
    render(list(abc));
    fireEvent.keyDown(area, { key: "j" });
    expect(options()[0].getAttribute("aria-selected")).toBe("true");
    area.remove();
  });

  it("Enter on a row moves focus to the detail's primary control; Escape returns to the row", () => {
    render(list(abc));
    options()[1].focus();
    fireEvent.keyDown(options()[1], { key: "Enter" });
    const primary = screen.getByText("Ask the agent to fix it").closest("button")!;
    expect(document.activeElement).toBe(primary);
    fireEvent.keyDown(primary, { key: "Escape" });
    expect(document.activeElement).toBe(options()[1]);
  });

  it("keeps the selection across a refresh that reorders and adds items", () => {
    const { rerender } = render(list(abc));
    fireEvent.click(options()[1]);
    rerender(list([mk("z", "PROJ-9"), abc[2], abc[1], abc[0]]));
    const sel = options().filter((o) => o.getAttribute("aria-selected") === "true");
    expect(sel.length).toBe(1);
    expect(sel[0].textContent).toContain("Text b");
  });

  it("after a resolve: a Resolved line, selection and focus on the next item", () => {
    const { rerender } = render(list(abc));
    options()[1].focus();
    fireEvent.click(options()[1]);
    rerender(list([abc[0], abc[2]]));
    expect(screen.getByText("Resolved")).toBeTruthy();
    expect(options().length).toBe(2);
    expect(options()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(options()[1]);
    expect(options()[1].textContent).toContain("Text c");
  });

  it("moves focus from the detail to the next row when the item resolves", () => {
    const { rerender } = render(list(abc));
    fireEvent.click(options()[0]);
    const primary = screen.getByText("Ask the agent to fix it").closest("button")!;
    primary.focus();
    rerender(list([abc[1], abc[2]]));
    expect(document.activeElement).toBe(options()[0]);
    expect(options()[0].textContent).toContain("Text b");
  });

  it("selects the previous item when the last one resolves", () => {
    const { rerender } = render(list(abc));
    fireEvent.click(options()[2]);
    rerender(list([abc[0], abc[1]]));
    expect(options()[1].getAttribute("aria-selected")).toBe("true");
  });

  it("shows a group header only while the group has rows", () => {
    const { rerender } = render(list(abc));
    expect(screen.getAllByRole("group").length).toBe(3);
    rerender(list([abc[0]]));
    expect(screen.getAllByRole("group").length).toBe(1);
  });

  it("shows the empty state with a link to the board", () => {
    vi.spyOn(api, "sessions").mockResolvedValue([]);
    vi.spyOn(api, "tasks").mockResolvedValue([]);
    const onOpenBoard = vi.fn();
    render(list([], { onOpenBoard }));
    expect(screen.getByText("Nothing is waiting for you")).toBeTruthy();
    fireEvent.click(screen.getByText("Go to the board"));
    expect(onOpenBoard).toHaveBeenCalled();
  });

  it("a row shows the task title on its second line, the relative time and a ✕ outside the title", () => {
    render(list([mk("n", "PROJ-1", { kind: "turn-done", pr: undefined })]));
    const row = options()[0];
    expect(row.querySelector(".row-sub")?.textContent).toContain("Title PROJ-1");
    expect(row.querySelector(".ib-when")).toBeTruthy();
    const x = row.querySelector(".ib-x")!;
    expect(x).toBeTruthy();
    expect(row.querySelector(".row-main")!.contains(x)).toBe(false);
  });

  it("sizes the ✕ at 32 px, 44 on touch", () => {
    const css = readFileSync(resolve(__dirname, "InboxView.css"), "utf8");
    expect(css).toMatch(/\.ib-x\s*\{[^}]*min-width:\s*32px[^}]*min-height:\s*32px/);
    expect(css).toMatch(/pointer:\s*coarse[^{]*\{[^}]*\.ib-x\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/);
  });
});
