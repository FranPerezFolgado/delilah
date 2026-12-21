// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, type InboxItem } from "../../../api";
import { setLanguage } from "../../../i18n";
import { DoneCard } from "./DoneCard";
import { PermissionCard } from "./PermissionCard";
import { PlanCard } from "./PlanCard";
import { QuestionCard } from "./QuestionCard";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const base = { id: "i1", task: "P-1", title: "P-1 needs you", text: null, since: null, session: { id: "s1", label: "main", primary: true, live: true } };
const perm = { ...base, kind: "permission", permission: { id: "a1", tool: "Bash", summary: "ls -la", suggestion: null, rule: null } } as InboxItem;
const question = {
  ...base,
  kind: "question",
  ask: { id: "q1", questions: [{ question: "Which?", options: [{ label: "A" }, { label: "B" }] }] },
} as InboxItem;

describe("PermissionCard", () => {
  it("approves in one tap, shows pending then the result, and reports it settled", async () => {
    let finish!: () => void;
    const spy = vi.spyOn(api, "answerPermission").mockReturnValue(new Promise((r) => (finish = () => r(null))));
    const settled = vi.fn();
    render(<PermissionCard item={perm} enabled onSettled={settled} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(spy).toHaveBeenCalledWith("s1", "a1", "allow_once");
    expect(screen.getByText("Sending…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Deny" }) as HTMLButtonElement).disabled).toBe(true);
    finish();
    await screen.findByText("Approved");
    expect(settled).toHaveBeenCalledWith("i1", "Approved");
  });

  it("denies", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(<PermissionCard item={perm} enabled />);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await screen.findByText("Denied");
    expect(spy).toHaveBeenCalledWith("s1", "a1", "deny");
  });

  it("a failure says why, marks nothing answered and can be retried", async () => {
    vi.spyOn(api, "answerPermission").mockRejectedValueOnce(new Error("already answered")).mockResolvedValue(null);
    const settled = vi.fn();
    render(<PermissionCard item={perm} enabled onSettled={settled} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await screen.findByText("already answered");
    expect(settled).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(settled).toHaveBeenCalledOnce());
  });

  it("arms a choice first: nothing is sent until Confirm, and the armed one says so", () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(<PermissionCard item={perm} enabled />);
    const confirm = screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(screen.getByRole("button", { name: "Deny" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Approve" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Deny · tap Confirm to send")).toBeTruthy();
    expect(confirm.disabled).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("offers Always allow only with a rule, and shows the rule it would save", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    const { unmount } = render(<PermissionCard item={perm} enabled />);
    expect(screen.queryByRole("button", { name: "Always allow in this task" })).toBeNull();
    unmount();
    const withRule = { ...perm, permission: { ...perm.permission!, rule: "Bash(ls:*)" } } as InboxItem;
    render(<PermissionCard item={withRule} enabled />);
    expect(screen.getByText("Bash(ls:*)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Always allow in this task" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await screen.findByText("Approved");
    expect(spy).toHaveBeenCalledWith("s1", "a1", "allow_always");
  });

  it("is disabled while the feed is stale", () => {
    render(<PermissionCard item={perm} enabled={false} />);
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("QuestionCard", () => {
  it("a single question sends the tapped option at once", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue({ task: null });
    render(<QuestionCard item={question} enabled />);
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    await screen.findByText("Answered");
    expect(spy).toHaveBeenCalledWith("q1", { "Which?": "B" });
  });

  it("free text is sent with the button", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue({ task: null });
    render(<QuestionCard item={question} enabled />);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Other answer"), { target: { value: "  neither " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Answered");
    expect(spy).toHaveBeenCalledWith("q1", { "Which?": "neither" });
  });

  it("an error in the answer is shown", async () => {
    vi.spyOn(api, "answerAsk").mockResolvedValue({ task: null, error: "the agent moved on" });
    render(<QuestionCard item={question} enabled />);
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    await screen.findByText("the agent moved on");
  });
});

describe("PlanCard", () => {
  const plan = { ...base, kind: "handoff", text: "Plan ready" } as InboxItem;
  it("approves the plan through the handoff", async () => {
    const spy = vi.spyOn(api, "handoff").mockResolvedValue({} as never);
    render(<PlanCard item={plan} enabled />);
    fireEvent.click(screen.getByRole("button", { name: "Approve plan" }));
    await screen.findByText("Plan approved");
    expect(spy).toHaveBeenCalledWith("P-1", "confirm");
  });

  it("asks for changes", async () => {
    const spy = vi.spyOn(api, "handoff").mockResolvedValue({} as never);
    render(<PlanCard item={plan} enabled />);
    fireEvent.click(screen.getByRole("button", { name: "Ask for changes" }));
    await screen.findByText("Changes requested");
    expect(spy).toHaveBeenCalledWith("P-1", "decline");
  });
});

describe("DoneCard", () => {
  const done = { ...base, kind: "turn-done", text: "Finished" } as InboxItem;
  it("opens the task and dismisses", () => {
    const dismiss = vi.fn();
    render(<DoneCard item={done} enabled onDismiss={dismiss} />);
    fireEvent.click(screen.getByRole("button", { name: "Open the task" }));
    expect(window.location.hash).toBe("#/task/P-1");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(dismiss).toHaveBeenCalledWith("i1");
  });

  it("cannot dismiss while stale", () => {
    render(<DoneCard item={done} enabled={false} onDismiss={() => {}} />);
    expect((screen.getByRole("button", { name: "Dismiss" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
