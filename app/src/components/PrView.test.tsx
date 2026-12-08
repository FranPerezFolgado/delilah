// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { api, ApiError, type PullRequest, type Task, type TaskPrs } from "../api";
import * as live from "../live";
import * as platform from "../platform";
import { PrView } from "./PrView";
import * as ui from "./ui";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const pr: PullRequest = {
  id: 7, repo: "api", host: "github.com", owner_name: "me/repo", number: 42, url: "https://github.com/me/repo/pull/42",
  linked_by: "detected", checked_at: new Date().toISOString(), error: null,
  snapshot: {
    review_comments: [], merge_methods: [], state: "open", draft: false, title: "Reintentos", head: "abc", base: "main",
    checks: [{ name: "test", outcome: "failure", url: "https://ci/1" }],
    ci: "failure", review_decision: "changes-requested", comments: 3,
  },
};
const data = (over: Partial<TaskPrs>): TaskPrs => ({ account: "me", problem: null, prs: [pr], ...over });

describe("PrView", () => {
  it("shows the PR, its checks, review and repo", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
    const { findByText, container } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    expect(container.querySelector(".pr-chip")?.textContent).toBe("#42Checks failing");
    expect(container.textContent).toContain("Changes requested");
    expect(container.textContent).toContain("into main");
    expect(container.textContent).toContain("test");
    expect(container.textContent).toContain("api");
    expect(container.textContent).toContain("me");
  });

  it("explains a problem once, with its fix and actions", async () => {
    const taskPrs = vi.spyOn(api, "taskPrs").mockResolvedValue(
      data({ prs: [], problem: { kind: "signed-out", message: "error: raw stderr from gh" } }),
    );
    const refresh = vi.spyOn(api, "refreshPrs").mockResolvedValue(null);
    const openTerminal = vi.fn();
    const { findByText, getByText, queryByText, container } = render(<PrView owner="PROJ-1" onOpenTerminal={openTerminal} />);
    await findByText("Run gh auth login");
    expect(container.querySelectorAll(".pr-problem").length).toBe(1);
    expect(queryByText(/raw stderr/)).toBeNull();
    fireEvent.click(getByText("Open a terminal"));
    expect(openTerminal).toHaveBeenCalled();
    fireEvent.click(getByText("Retry"));
    await waitFor(() => expect(refresh).toHaveBeenCalledWith("PROJ-1"));
    await waitFor(() => expect(taskPrs.mock.calls.length).toBeGreaterThan(1));
  });

  it("disables Open PR with the gh reason when signed out", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [], problem: { kind: "signed-out", message: "x" } }));
    vi.spyOn(api, "prProposal").mockResolvedValue({ repo: ".", title: "T", body: "", base: "main", needs_push: false, repos: ["."] });
    const { findByText } = render(<PrView owner="PROJ-1" />);
    await findByText("No PR yet");
    const btn = (await findByText("Open PR")) as HTMLButtonElement;
    await waitFor(() => expect(btn.disabled).toBe(true));
    expect(btn.title).toBe("Run gh auth login");
  });

  it("offers linking by URL when there is no PR", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [] }));
    const link = vi.spyOn(api, "linkPr").mockResolvedValue(pr);
    const { findByText, container, getByText } = render(<PrView owner="PROJ-1" />);
    await findByText("No PR yet");
    fireEvent.change(container.querySelector("input")!, { target: { value: "https://github.com/me/repo/pull/42" } });
    fireEvent.click(getByText("Link by URL"));
    await waitFor(() => expect(link).toHaveBeenCalledWith("PROJ-1", "https://github.com/me/repo/pull/42"));
  });

  it("refreshes and unlinks", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
    const refresh = vi.spyOn(api, "refreshPrs").mockResolvedValue(null);
    const unlink = vi.spyOn(api, "unlinkPr").mockResolvedValue(null);
    const { findByText, getByText } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    fireEvent.click(getByText("Reload"));
    await waitFor(() => expect(refresh).toHaveBeenCalledWith("PROJ-1"));
    fireEvent.click(getByText("Unlink"));
    await waitFor(() => expect(unlink).toHaveBeenCalledWith("PROJ-1", 7));
  });

  it("disables Open PR with the reason when there is nothing to open", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [] }));
    vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("sin commits", 409, false, "no-commits"));
    const { findByText, getByText } = render(<PrView owner="PROJ-1" />);
    await findByText("No new commits on the branch");
    expect((getByText("Open PR") as HTMLButtonElement).disabled).toBe(true);
  });

  it("enables Open PR when a proposal exists", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [] }));
    vi.spyOn(api, "prProposal").mockResolvedValue({ repo: ".", title: "T", body: "", base: "main", needs_push: false, repos: ["."] });
    const { findByText, findByDisplayValue } = render(<PrView owner="PROJ-1" />);
    fireEvent.click(await findByText("Open PR"));
    await findByDisplayValue("T");
  });

  it("groups PRs under a heading per submodule", async () => {
    const other = { ...pr, id: 8, repo: "web", number: 43, snapshot: { ...pr.snapshot!, title: "Cliente" } };
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [pr, other] }));
    const { findByText, container } = render(<PrView owner="PROJ-1" />);
    await findByText("Cliente");
    const heads = Array.from(container.querySelectorAll(".pr-group-title")).map((h) => h.textContent);
    expect(heads).toEqual(["api", "web"]);
    const groups = container.querySelectorAll(".pr-group");
    expect(groups[0].textContent).toContain("Reintentos");
    expect(groups[1].textContent).toContain("Cliente");
  });

  it("shows no heading for a single repo", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
    const { findByText, container } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    expect(container.querySelector(".pr-group-title")).toBeNull();
  });

  it("offers Open PR next to Refresh when PRs exist but a repo is free", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
    const prop = vi.spyOn(api, "prProposal").mockResolvedValue({ repo: "web", title: "T", body: "", base: "main", needs_push: false, repos: ["web", "api"] });
    const { findByText, findByDisplayValue, findByRole } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    fireEvent.click(await findByText("Open PR"));
    await findByDisplayValue("T");
    await findByRole("dialog");
    expect(prop).toHaveBeenCalledWith("PROJ-1");
  });

  it("offers no Open PR when every repo already has one", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
    const prop = vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("ya", 409, false, "has-pr"));
    const { findByText, queryByText } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    await waitFor(() => expect(prop).toHaveBeenCalled());
    expect(queryByText("Open PR")).toBeNull();
  });

  const open = (over: Partial<NonNullable<PullRequest["snapshot"]>>): PullRequest => ({
    ...pr,
    snapshot: { ...pr.snapshot!, ci: "success", checks: [], ...over },
  });
  const prPending = () => vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("ya", 409, false, "has-pr"));

  it("lists checks with durations, running ones neutral, and review comments", async () => {
    prPending();
    const started = new Date(Date.now() - 90_000).toISOString();
    const done = open({
      checks: [
        { name: "build", outcome: "success", url: null, started_at: "2026-01-01T10:00:00Z", finished_at: "2026-01-01T10:01:12Z" },
        { name: "lint", outcome: "pending", url: null, started_at: started, finished_at: null },
        { name: "e2e", outcome: "failure", url: null },
      ],
      review_comments: [{ author: "ana", path: "src/a.rs", line: 7, body: "Why this?", at: new Date().toISOString() }],
    });
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [done] }));
    const { findByRole, container } = render(<PrView owner="PROJ-1" />);
    const items = within(await findByRole("list", { name: "Checks" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "buildpassed1 min 12 s",
      expect.stringMatching(/^lintin progress1 min 3\d s$/),
      "e2efailed",
    ]);
    expect(items[1].querySelector(".pr-ci-pending")).not.toBeNull();
    expect(items[2].querySelector(".pr-ci-failure")).not.toBeNull();
    const comments = container.querySelector(".pr-comments")!;
    expect(comments.textContent).toContain("ana");
    expect(comments.textContent).toContain("src/a.rs:7");
    expect(comments.textContent).toContain("Why this?");
  });

  it("opens the PR on GitHub", async () => {
    prPending();
    const ext = vi.spyOn(platform, "openExternal").mockResolvedValue(undefined as never);
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [open({ merge_methods: ["squash"] })] }));
    const { findByText } = render(<PrView owner="PROJ-1" />);
    fireEvent.click(await findByText("Open in GitHub"));
    expect(ext).toHaveBeenCalledWith(pr.url);
  });

  it("merges only after confirming, with the first method", async () => {
    prPending();
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [open({ merge_methods: ["squash", "merge"] })] }));
    const merge = vi.spyOn(api, "mergePr").mockResolvedValue(pr);
    const { findByText, getByRole } = render(<PrView owner="PROJ-1" />);
    fireEvent.click(await findByText("Merge"));
    expect(merge).not.toHaveBeenCalled();
    const dialog = getByRole("dialog");
    expect(dialog.textContent).toContain("Merge #42");
    expect(dialog.textContent).toContain("main");
    expect(dialog.textContent).toContain("squash");
    fireEvent.click(within(dialog).getByText("Merge"));
    await waitFor(() => expect(merge).toHaveBeenCalledWith("PROJ-1", 7, "squash"));
  });

  it("uses the PR's own method and warns when a subtask PR is mis-based", async () => {
    prPending();
    vi.spyOn(api, "taskPrs").mockResolvedValue(
      data({ prs: [{ ...open({ merge_methods: ["squash", "merge"] }), method: "merge", base_branch: "main", expected_base: "feat/parent" }] }),
    );
    const merge = vi.spyOn(api, "mergePr").mockResolvedValue(pr);
    const { findByText, getByRole } = render(<PrView owner="PROJ-1" />);
    const alert = await findByText(/This PR targets main, but should target feat\/parent/);
    expect(alert).toBeTruthy();
    fireEvent.click(await findByText("Merge"));
    const dialog = getByRole("dialog");
    fireEvent.click(within(dialog).getByText("Merge"));
    await waitFor(() => expect(merge).toHaveBeenCalledWith("PROJ-1", 7, "merge"));
  });

  it("heads an outside repo with host/owner/name and marks agent-opened PRs", async () => {
    const outside: PullRequest = { ...pr, id: 9, repo: "github.com/acme/lib", owner_name: "acme/lib", linked_by: "agent" };
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [outside] }));
    const { findByText, container } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    expect(container.querySelector(".pr-group-title")?.textContent).toBe("github.com/acme/lib");
    expect(container.textContent).toContain("agent");
  });

  it("shows no outside heading or agent mark for a workspace PR", async () => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
    const { findByText, container } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    expect(container.querySelector(".pr-group-title")).toBeNull();
    expect(container.querySelector(".pr-source")).toBeNull();
  });

  it("shows no base warning when the base is the expected one", async () => {
    prPending();
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [{ ...open({}), base_branch: "main", expected_base: "main" }] }));
    const { findByText, queryByRole } = render(<PrView owner="PROJ-1" />);
    await findByText("Reintentos");
    expect(queryByRole("alert")).toBeNull();
  });

  it("disables Merge with a reason while checks fail", async () => {
    prPending();
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [open({ ci: "failure", merge_methods: ["merge"] })] }));
    const { findByText, getAllByText } = render(<PrView owner="PROJ-1" />);
    const btn = (await findByText("Merge")) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(getAllByText("Some checks are failing").length).toBeGreaterThan(0);
  });

  it("disables Merge when the allowed methods are unknown", async () => {
    prPending();
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [open({ merge_methods: [] })] }));
    const { findByText, getByText } = render(<PrView owner="PROJ-1" />);
    expect(((await findByText("Merge")) as HTMLButtonElement).disabled).toBe(true);
    expect(getByText("Couldn't tell which merge methods the repository allows")).toBeTruthy();
  });

  it("shows a 409 once and refreshes the PR", async () => {
    prPending();
    const taskPrs = vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [open({ merge_methods: ["merge"] })] }));
    vi.spyOn(api, "mergePr").mockRejectedValue(new ApiError("Checks are failing", 409));
    const { findByText, getByRole, findAllByText } = render(<PrView owner="PROJ-1" />);
    fireEvent.click(await findByText("Merge"));
    fireEvent.click(within(getByRole("dialog")).getByText("Merge"));
    expect((await findAllByText("Checks are failing")).length).toBe(1);
    await waitFor(() => expect(taskPrs.mock.calls.length).toBeGreaterThan(1));
  });

  describe("autofix", () => {
    const task = { key: "PROJ-1", status: { type: "running" }, ci_autofix: true } as unknown as Task;

    it("toggles the task's autofix from the header and tells the screen", async () => {
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
      const set = vi.spyOn(api, "setAutofix").mockResolvedValue({ ...task, ci_autofix: false });
      const changed = vi.fn();
      const { findByRole } = render(<PrView owner="PROJ-1" task={task} onTaskChanged={changed} />);
      const toggle = await findByRole("button", { name: /Fix CI/ });
      expect(toggle.getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(toggle);
      await waitFor(() => expect(set).toHaveBeenCalledWith("PROJ-1", "off"));
      await waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("false"));
      expect(changed).toHaveBeenCalled();
    });

    it("is disabled on a done task", async () => {
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
      const { findByRole } = render(<PrView owner="PROJ-1" task={{ ...task, status: { type: "done" } }} />);
      expect(((await findByRole("button", { name: /Fix CI/ })) as HTMLButtonElement).disabled).toBe(true);
    });

    it("is disabled, with no retry, on a failed task (the daemon answers 409 terminal)", async () => {
      const stopped = { state: "stopped" as const, attempts: 3, limit: 3, sha: "abc", sent_at: null, reason: "limit" as const };
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [{ ...pr, autofix: stopped }] }));
      const failed = { ...task, status: { type: "failed", reason: "x" } } as unknown as Task;
      const { findByRole, findByText } = render(<PrView owner="PROJ-1" task={failed} />);
      expect(((await findByRole("button", { name: /Fix CI/ })) as HTMLButtonElement).disabled).toBe(true);
      expect(((await findByText("Retry autofix")).closest("button") as HTMLButtonElement).disabled).toBe(true);
    });

    it("a 409 terminal reads translated and reloads the PRs", async () => {
      const taskPrs = vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
      vi.spyOn(api, "setAutofix").mockRejectedValue(new ApiError("task is finished", 409, false, "terminal"));
      const { findByRole, findByText } = render(<PrView owner="PROJ-1" task={task} />);
      fireEvent.click(await findByRole("button", { name: /Fix CI/ }));
      await findByText(/finished/i);
      expect(document.body.textContent).not.toContain("task is finished");
      await waitFor(() => expect(taskPrs.mock.calls.length).toBeGreaterThan(1));
    });

    it("reads off for every PR, with no retry, when the task's autofix is off", async () => {
      const stopped = { state: "stopped" as const, attempts: 3, limit: 3, sha: "abc", sent_at: null, reason: "limit" as const };
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [{ ...pr, autofix: stopped }] }));
      const { findByText, queryByText } = render(<PrView owner="PROJ-1" task={{ ...task, ci_autofix: false }} />);
      await findByText("Autofix: off");
      expect(queryByText("Retry autofix")).toBeNull();
    });

    it("a stopped PR says why and retries with its repo", async () => {
      const stopped = { state: "stopped" as const, attempts: 3, limit: 3, sha: "abc", sent_at: null, reason: "limit" as const };
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [{ ...pr, autofix: stopped }] }));
      const set = vi.spyOn(api, "setAutofix").mockResolvedValue(task);
      const { findByText } = render(<PrView owner="PROJ-1" task={task} />);
      await findByText(/Autofix: stopped · reached the attempt limit/);
      fireEvent.click(await findByText("Retry autofix"));
      await waitFor(() => expect(set).toHaveBeenCalledWith("PROJ-1", "retry", undefined, 7));
    });

    it("two PRs of one repo render two cards and retry on the second sends its id", async () => {
      const stopped = { state: "stopped" as const, attempts: 3, limit: 3, sha: "abc", sent_at: null, reason: "limit" as const };
      const second = { ...pr, id: 9, number: 43, url: "https://github.com/me/repo/pull/43", autofix: stopped };
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [pr, second] }));
      const set = vi.spyOn(api, "setAutofix").mockResolvedValue(task);
      const { findByText, container } = render(<PrView owner="PROJ-1" task={task} />);
      await findByText("Retry autofix");
      expect(container.querySelectorAll(".pr-card").length).toBe(2);
      fireEvent.click(await findByText("Retry autofix"));
      await waitFor(() => expect(set).toHaveBeenCalledWith("PROJ-1", "retry", undefined, 9));
    });

    it("a fixing PR shows the attempt, the failed checks and when it was sent", async () => {
      const fixing = { state: "fixing" as const, attempts: 1, limit: 3, sha: "abc", sent_at: new Date().toISOString(), reason: null };
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [{ ...pr, autofix: fixing }] }));
      const { findByText, container } = render(<PrView owner="PROJ-1" task={task} />);
      await findByText(/Fixing CI: attempt 1 of 3/);
      const line = container.querySelector(".pr-autofix")!.textContent!;
      expect(line).toContain("Failed checks: test");
      expect(line).toContain("sent");
    });

    it("a PR with no autofix record reads watching when the task has it on, off otherwise", async () => {
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({}));
      const on = render(<PrView owner="PROJ-1" task={task} />);
      await on.findByText("Autofix: watching");
      cleanup();
      const off = render(<PrView owner="PROJ-1" task={{ ...task, ci_autofix: false }} />);
      await off.findByText("Autofix: off");
    });
  });

  describe("parent task", () => {
    const parentTask = {
      key: "PROJ-1", title: "Big", status: { type: "running" }, kind: "parent_task",
      subtask_progress: { merged: 2, counted: 2, dropped: 0, ready: true },
    } as unknown as Task;
    const draftPr = { ...pr, snapshot: { ...pr.snapshot!, draft: true, ci: "success", merge_methods: ["merge"] } } as PullRequest;

    it("shows the draft badge and marks the PR ready", async () => {
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [draftPr] }));
      vi.spyOn(api, "prProposal").mockResolvedValue({ repo: ".", title: "T", body: "", base: "main", needs_push: false, repos: ["."] });
      vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0, subtask_commits: 3 });
      const ready = vi.spyOn(api, "markReady").mockResolvedValue(draftPr);
      const { findByText, container } = render(<PrView owner="PROJ-1" task={parentTask} />);
      await waitFor(() => expect(container.querySelector(".pr-draft")?.textContent).toBe("Draft"));
      await waitFor(() => expect(container.textContent).toContain("3 merged subtask commits not in your workspace"));
      fireEvent.click(await findByText("Mark ready"));
      await waitFor(() => expect(ready).toHaveBeenCalledWith("PROJ-1", 7));
    });

    it("offers an empty commit when there is nothing to propose", async () => {
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [] }));
      vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0 });
      vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("nothing", 409, false, "no-commits"));
      const open = vi.spyOn(api, "openPr").mockResolvedValue(draftPr);
      const { findByText } = render(<PrView owner="PROJ-1" task={parentTask} />);
      fireEvent.click(await findByText("Add an empty commit and open"));
      await waitFor(() => expect(open).toHaveBeenCalled());
      expect(open.mock.calls[0][1]).toMatchObject({ empty_commit: true, draft: true });
    });

    it("asks before merging over live subtasks, then retries with the confirmation", async () => {
      const openPr = { ...draftPr, snapshot: { ...draftPr.snapshot!, draft: false } } as PullRequest;
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [openPr] }));
      vi.spyOn(api, "prProposal").mockResolvedValue({ repo: ".", title: "T", body: "", base: "main", needs_push: false, repos: ["."] });
      vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0 });
      const merge = vi
        .spyOn(api, "mergePr")
        .mockRejectedValueOnce(new ApiError("live", 409, false, "live-subtasks", undefined, [], { subtasks: ["PROJ-2", "PROJ-3"] }))
        .mockResolvedValue(openPr);
      const { findByText, getAllByText, findByRole } = render(<PrView owner="PROJ-1" task={parentTask} />);
      fireEvent.click(await findByText("Merge"));
      fireEvent.click(within(await findByRole("dialog")).getByText("Merge"));
      const dlg = await findByRole("dialog");
      expect(dlg.textContent).toContain("PROJ-2, PROJ-3");
      fireEvent.click(within(dlg).getByText("Merge anyway"));
      await waitFor(() => expect(merge).toHaveBeenCalledTimes(2));
      expect(merge.mock.calls[1][3]).toBe(true);
      void getAllByText;
    });
  });

  it("shows a replaced PR muted with a label", async () => {
    const newer = { ...pr, id: 8, number: 43, url: "https://github.com/me/repo/pull/43" };
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [{ ...pr, replaced_by: 8 }, newer] }));
    const { findAllByText, container } = render(<PrView owner="PROJ-1" />);
    await findAllByText("Reintentos");
    const cards = container.querySelectorAll(".pr-card");
    expect(cards[0].classList.contains("pr-replaced")).toBe(true);
    expect(cards[0].textContent).toContain("replaced");
    expect(cards[1].classList.contains("pr-replaced")).toBe(false);
    expect(cards[1].textContent).not.toContain("replaced");
  });

  describe("dismissable notices", () => {
    beforeEach(() => {
      vi.spyOn(api, "refreshPrs").mockResolvedValue(null);
    });
    const closeIn = (el: Element | null) => within(el as HTMLElement).getByRole("button", { name: /Close|Cerrar/ });
    const parentTask = {
      key: "PROJ-1", title: "Big", status: { type: "running" }, kind: "parent_task",
      subtask_progress: { merged: 2, counted: 2, dropped: 0, ready: true },
    } as unknown as Task;

    it("the problem notice hides on X without an API call, keeps its buttons, and returns for another kind", async () => {
      const taskPrs = vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [], problem: { kind: "signed-out", message: "x" } }));
      const refresh = vi.mocked(api.refreshPrs);
      const { findByText, getByText, container, queryByText } = render(<PrView owner="PROJ-1" onOpenTerminal={() => {}} />);
      await findByText("Run gh auth login");
      expect(getByText("Retry")).toBeTruthy();
      expect(getByText("Open a terminal")).toBeTruthy();
      const calls = taskPrs.mock.calls.length;
      fireEvent.click(closeIn(container.querySelector(".pr-problem")));
      expect(container.querySelector(".pr-problem")).toBeNull();
      expect(taskPrs.mock.calls.length).toBe(calls);
      expect(refresh).not.toHaveBeenCalled();
      taskPrs.mockResolvedValue(data({ prs: [], problem: { kind: "missing", message: "x" } }));
      fireEvent.click(getByText("Reload"));
      await waitFor(() => expect(container.querySelector(".pr-problem")?.textContent).toContain("Install gh"));
      expect(queryByText("Retry")).toBeTruthy();
    });

    it("the subtask-commits warning hides on X and returns for another count", async () => {
      vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [] }));
      vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("nothing", 409, false, "no-commits"));
      const base = vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0, subtask_commits: 3 });
      const { findByText, container, rerender } = render(<PrView owner="PROJ-1" task={parentTask} />);
      const warn = await findByText(/3 merged subtask commits/);
      fireEvent.click(closeIn(warn.closest(".pr-base-warning")));
      expect(container.querySelector(".pr-base-warning")).toBeNull();
      base.mockResolvedValue({ base: "origin/main", behind_by: 0, subtask_commits: 4 });
      rerender(<PrView owner="PROJ-2" task={parentTask} />);
      await findByText(/4 merged subtask commits/);
    });

    it("the wrong-base warning and the ready hint hide per PR on X and return when their data changes", async () => {
      const draft = { ...pr, snapshot: { ...pr.snapshot!, draft: true, ci: "success", merge_methods: ["merge"] }, base_branch: "main", expected_base: "feat/parent" } as PullRequest;
      const taskPrs = vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [draft] }));
      vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("nothing", 409, false, "no-commits"));
      vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0 });
      const ready = vi.spyOn(api, "markReady").mockResolvedValue(draft);
      const { findByText, container, getByText } = render(<PrView owner="PROJ-1" task={parentTask} />);
      await findByText(/This PR targets main/);
      expect(getByText("Mark ready")).toBeTruthy();
      fireEvent.click(closeIn(container.querySelector(".pr-base-warning")));
      expect(container.querySelector(".pr-base-warning")).toBeNull();
      expect(container.querySelector(".pr-ready-hint")).not.toBeNull();
      fireEvent.click(closeIn(container.querySelector(".pr-ready-hint")));
      expect(container.querySelector(".pr-ready-hint")).toBeNull();
      expect(ready).not.toHaveBeenCalled();
      // A different base brings the warning back; the hint stays hidden.
      taskPrs.mockResolvedValue(data({ prs: [{ ...draft, base_branch: "develop" }] }));
      fireEvent.click(getByText("Reload"));
      await findByText(/This PR targets develop/);
      expect(container.querySelector(".pr-ready-hint")).toBeNull();
    });
  });
});

describe("PrView: checks and merge when green (spec 025)", () => {
  const mk = (over: Partial<NonNullable<PullRequest["snapshot"]>>, top: Partial<PullRequest> = {}): PullRequest => ({
    ...pr,
    ...top,
    snapshot: { ...pr.snapshot!, state: "open", draft: false, ci: "pending", review_decision: null, merge_methods: ["squash", "merge"], ...over },
  });
  const run = [{ name: "e2e", outcome: "pending" as const, url: null }];
  const setup = (p: PullRequest) => {
    vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("ya", 409, false, "has-pr"));
    return vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs: [p] }));
  };

  it("summarises the checks and retries a rerunnable failure through the API", async () => {
    setup(mk({ ci: "failure", checks: [{ name: "test", outcome: "failure", url: null, rerunnable: true }] }));
    const rerun = vi.spyOn(api, "rerunCheck").mockResolvedValue(pr);
    const { findByText, getAllByText } = render(<PrView owner="PROJ-1" />);
    expect(await findByText("1 check failing")).toBeTruthy();
    const retry = getAllByText("Retry").find((b) => b.closest(".pr-checks"))!;
    fireEvent.click(retry);
    await waitFor(() => expect(rerun).toHaveBeenCalledWith("PROJ-1", 7, "test"));
  });

  it("offers Merge when green on an open PR with checks, and arms after confirming", async () => {
    setup(mk({ checks: run }));
    const arm = vi.spyOn(api, "armMergeWhenGreen").mockResolvedValue(pr);
    const { findByText, getByRole } = render(<PrView owner="PROJ-1" />);
    fireEvent.click(await findByText("Merge when green"));
    expect(arm).not.toHaveBeenCalled();
    fireEvent.click(within(getByRole("dialog")).getByText("Arm"));
    await waitFor(() => expect(arm).toHaveBeenCalledWith("PROJ-1", 7, "squash"));
  });

  it("keeps Merge disabled with its reason while checks run", async () => {
    setup(mk({ checks: run }));
    const { findByText, getAllByText } = render(<PrView owner="PROJ-1" />);
    expect(((await findByText("Merge")) as HTMLButtonElement).disabled).toBe(true);
    expect(getAllByText("The checks haven't passed yet").length).toBeGreaterThan(0);
  });

  it("offers no Merge when green on a draft, a PR without checks or a merged PR", async () => {
    for (const s of [{ draft: true, checks: run }, { checks: [], ci: "none" as const }, { state: "merged" as const, checks: run }]) {
      cleanup();
      vi.restoreAllMocks();
      setup(mk(s));
      const { findByText, queryByText } = render(<PrView owner="PROJ-1" />);
      await findByText("Reintentos");
      expect(queryByText("Merge when green")).toBeNull();
    }
  });

  it("shows the armed banner and cancels", async () => {
    const armed = { method: "squash" as const, armed_at: "2026-12-03T10:00:00Z", state: "waiting" as const, dropped: null };
    setup(mk({ checks: run }, { merge_when_green: armed }));
    const off = vi.spyOn(api, "disarmMergeWhenGreen").mockResolvedValue(pr);
    const { findByText, queryByText } = render(<PrView owner="PROJ-1" />);
    expect((await findByText(/Waiting for checks · squash/)).textContent).toBeTruthy();
    expect(queryByText("Merge when green")).toBeNull();
    fireEvent.click(await findByText("Cancel"));
    await waitFor(() => expect(off).toHaveBeenCalledWith("PROJ-1", 7));
  });

  it("tells the armed state apart by the checks: waiting while they run or fail, 'will merge' when green", async () => {
    const armed = { method: "squash" as const, armed_at: "2026-12-03T10:00:00Z", state: "waiting" as const, dropped: null };
    for (const ci of ["pending", "failure"] as const) {
      cleanup();
      vi.restoreAllMocks();
      setup(mk({ ci, checks: run }, { merge_when_green: armed }));
      const { findByText, queryByText } = render(<PrView owner="PROJ-1" />);
      await findByText(/Waiting for checks · squash/);
      expect(queryByText(/Will merge when everything is green/)).toBeNull();
    }
    cleanup();
    vi.restoreAllMocks();
    setup(mk({ ci: "success", checks: run }, { merge_when_green: armed }));
    const { findByText, queryByText } = render(<PrView owner="PROJ-1" />);
    await findByText(/Will merge when everything is green · squash/);
    expect(queryByText(/Waiting for checks/)).toBeNull();
  });

  it("says why an arm was dropped, but not when the person cancelled", async () => {
    const dropped = (reason: string) => ({ method: "squash" as const, armed_at: "x", state: "waiting" as const, dropped: { reason, at: "y" } });
    setup(mk({ checks: run, review_decision: "changes-requested" }, { merge_when_green: dropped("changes-requested") }));
    const first = render(<PrView owner="PROJ-1" />);
    expect((await first.findAllByText(/review asked for changes/i)).length).toBeGreaterThan(0);
    cleanup();
    vi.restoreAllMocks();
    setup(mk({ checks: run }, { merge_when_green: dropped("cancelled") }));
    const second = render(<PrView owner="PROJ-1" />);
    await second.findByText("Reintentos");
    expect(second.queryByText(/cancel/i, { selector: ".pr-armed-dropped" })).toBeNull();
    expect(second.container.querySelector(".pr-armed-dropped")).toBeNull();
    expect(second.queryByText("Merge when green")).not.toBeNull();
  });

  it("shows the daemon's refusal when arming fails", async () => {
    setup(mk({ checks: run }));
    vi.spyOn(api, "armMergeWhenGreen").mockRejectedValue(new ApiError("Ya se está fusionando", 409, false, "merging"));
    const { findByText, getByRole } = render(<PrView owner="PROJ-1" />);
    fireEvent.click(await findByText("Merge when green"));
    fireEvent.click(within(getByRole("dialog")).getByText("Arm"));
    await findByText("Ya se está fusionando");
  });
});

describe("PrView: subtask and parent (spec 026)", () => {
  const subtask = { key: "PROJ-2", title: "Piece", status: { type: "running" }, kind: "subtask", parent_task: "PROJ-1" } as unknown as Task;
  const parent = (ready: boolean) =>
    ({ key: "PROJ-1", title: "Big", status: { type: "running" }, kind: "parent_task", subtask_progress: { merged: ready ? 2 : 1, counted: 2, dropped: 0, ready } }) as unknown as Task;
  const draft = { ...pr, snapshot: { ...pr.snapshot!, draft: true, ci: "success", merge_methods: ["merge"] } } as PullRequest;
  const stub = (prs: PullRequest[] = []) => {
    vi.spyOn(api, "taskPrs").mockResolvedValue(data({ prs }));
    vi.spyOn(api, "prProposal").mockRejectedValue(new ApiError("ya", 409, false, "has-pr"));
  };
  const strip = (c: HTMLElement) => c.querySelector(".pr-base-strip");

  it("says how far behind a subtask is and updates the branch", async () => {
    stub();
    vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/feat/parent", behind_by: 3 });
    const update = vi.spyOn(api, "updateBranch").mockResolvedValue({ merged: 3, base: "origin/feat/parent" });
    const toast = vi.spyOn(ui, "pushToast");
    const changed = vi.fn();
    const { findByText, container } = render(<PrView owner="PROJ-2" task={subtask} onTaskChanged={changed} />);
    await findByText("3 commits behind");
    fireEvent.click(await findByText("Update branch"));
    await waitFor(() => expect(update).toHaveBeenCalledWith("PROJ-2"));
    await waitFor(() => expect(strip(container)?.textContent).toBe("Up to date"));
    expect(toast).toHaveBeenCalledWith({ text: "Branch updated: 3 commits from feat/parent merged in" });
    expect(changed).toHaveBeenCalled();
  });

  it("shows a refused update in an error toast and keeps the count", async () => {
    stub();
    vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/feat/parent", behind_by: 1 });
    vi.spyOn(api, "updateBranch").mockRejectedValue(new ApiError("workspace dirty", 409, false, "workspace-dirty"));
    const toast = vi.spyOn(ui, "pushToast");
    const { findByText, getByText } = render(<PrView owner="PROJ-2" task={subtask} />);
    await findByText("1 commit behind");
    fireEvent.click(getByText("Update branch"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ text: "workspace dirty", kind: "error" }));
    expect(getByText("1 commit behind")).toBeTruthy();
  });

  it("says up to date, and reloads on a prs event", async () => {
    stub();
    const base = vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/feat/parent", behind_by: 0 });
    const on = vi.spyOn(live, "on");
    const { findByText, queryByText } = render(<PrView owner="PROJ-2" task={subtask} />);
    await findByText("Up to date");
    expect(queryByText("Update branch")).toBeNull();
    base.mockResolvedValue({ base: "origin/feat/parent", behind_by: 2 });
    for (const [type, handler] of on.mock.calls) if (type === "prs") (handler as () => void)();
    await findByText("2 commits behind");
  });

  it("shows nothing while the distance is unknown", async () => {
    for (const answer of [() => Promise.reject(new ApiError("x", 500)), () => Promise.resolve({ base: null, behind_by: 0 })]) {
      cleanup();
      vi.restoreAllMocks();
      stub([pr]);
      const base = vi.spyOn(api, "baseStatus").mockImplementation(answer);
      const { findByText, container } = render(<PrView owner="PROJ-2" task={subtask} />);
      await findByText("Reintentos");
      await waitFor(() => expect(base).toHaveBeenCalled());
      expect(strip(container)).toBeNull();
    }
  });

  it("asks nothing for a normal or a not started task", async () => {
    stub([pr]);
    const base = vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 2 });
    for (const task of [{ ...subtask, kind: "normal" as const }, { ...subtask, status: { type: "queued" as const } }]) {
      cleanup();
      const { findByText, container } = render(<PrView owner="PROJ-2" task={task} />);
      await findByText("Reintentos");
      expect(strip(container)).toBeNull();
    }
    expect(base).not.toHaveBeenCalled();
  });

  it("offers a parent task nothing that hands work to an agent", async () => {
    const stopped = { state: "stopped" as const, attempts: 3, limit: 3, sha: "abc", sent_at: null, reason: "limit" as const };
    stub([{ ...pr, autofix: stopped }]);
    vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0 });
    const { findByText, queryByRole, queryByText, container } = render(<PrView owner="PROJ-1" task={{ ...parent(false), ci_autofix: true }} />);
    await findByText("Reintentos");
    expect(queryByRole("button", { name: /Fix CI/ })).toBeNull();
    expect(queryByText("Retry autofix")).toBeNull();
    expect(container.querySelector(".pr-autofix")).toBeNull();
  });

  it("keeps Mark ready on the card after the ready notice is closed", async () => {
    stub([draft]);
    vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 0 });
    const ready = vi.spyOn(api, "markReady").mockResolvedValue(draft);
    const { findByText, getAllByText, container } = render(<PrView owner="PROJ-1" task={parent(true)} />);
    await findByText("Mark ready");
    expect(getAllByText("Mark ready")).toHaveLength(1);
    fireEvent.click(within(container.querySelector(".pr-ready-hint") as HTMLElement).getByRole("button", { name: /Close|Cerrar/ }));
    expect(container.querySelector(".pr-ready-hint")).toBeNull();
    expect(getAllByText("Mark ready")).toHaveLength(1);
    fireEvent.click(getAllByText("Mark ready")[0]);
    await waitFor(() => expect(ready).toHaveBeenCalledWith("PROJ-1", 7));
  });

  it("shows Mark ready disabled with the reason while subtasks are unmerged", async () => {
    stub([draft]);
    vi.spyOn(api, "baseStatus").mockResolvedValue({ base: "origin/main", behind_by: 2 });
    const { findByText, getByText, container, rerender } = render(<PrView owner="PROJ-1" task={parent(false)} />);
    const button = (await findByText("Mark ready")).closest("button")!;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("Available once every subtask is merged");
    expect(getByText("Available once every subtask is merged")).toBeTruthy();
    expect(strip(container)).toBeNull();
    rerender(<PrView owner="PROJ-1" task={parent(true)} />);
    expect((await findByText("Mark ready")).closest("button")!.disabled).toBe(false);
  });
});
