// @vitest-environment jsdom
// SC-001 (automated part): the Inbox can be worked through with the keyboard alone:
// J/K moves the selection, A arms an answer, ⌘↵ confirms it (it goes out after the cancel
// window) and a notice's ✕ dismisses it with Enter.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { api, type InboxItem } from "../api";
import { setLanguage } from "../i18n";
import { InboxView } from "./InboxView";
import { ToastHost, clearToasts } from "./ui";

const perm = (n: number): InboxItem => ({
  id: `perm-${n}`, kind: "permission", task: `PROJ-${n}`, title: `Task ${n}`,
  session: { id: `s${n}`, label: "main", primary: true, live: true },
  text: "Bash: npm test", since: null,
  permission: { id: `p${n}`, tool: "Bash", summary: "npm test", suggestion: null, rule: "Bash(npm test)" },
});
const notice: InboxItem = {
  id: "notice-1", kind: "turn-done", task: "PROJ-9", title: "Task 9", session: null, text: "Done", since: null,
  expires_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
};

const key = (k: string, extra: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key: k, ...extra });
const selectedText = () => screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")?.textContent ?? "";
const elapse = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  setLanguage("en");
  clearToasts();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

it("walks the Inbox with J/K, confirms an answer with ⌘↵ and dismisses a notice with Enter on its ✕", async () => {
  const answer = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
  const dismiss = vi.spyOn(api, "dismissInbox").mockResolvedValue(null);
  const onChanged = vi.fn();
  render(
    <>
      <InboxView items={[perm(1), perm(2), notice]} onOpenTask={() => {}} onOpenChanges={() => {}} onChanged={onChanged} />
      <ToastHost />
    </>,
  );

  expect(selectedText()).toContain("Task 1");
  key("j");
  expect(selectedText()).toContain("Task 2");
  key("j");
  expect(selectedText()).toContain("Task 9");
  key("j"); // past the end: stays
  expect(selectedText()).toContain("Task 9");
  key("k");
  key("k");
  expect(selectedText()).toContain("Task 1");

  // Answer the first one with the keyboard only: A arms, ⌘↵ confirms, the window of 5 s runs out.
  key("a");
  key("Enter", { metaKey: true });
  expect(screen.getByText(/Sending “Allow once” in 5 s/)).toBeTruthy();
  expect(answer).not.toHaveBeenCalled();
  await elapse(5100);
  expect(answer).toHaveBeenCalledWith("s1", "p1", "allow_once", undefined);

  // The notice: its ✕ is reachable and works from the keyboard.
  const x = screen.getByLabelText("Dismiss notice");
  expect(x.getAttribute("tabindex")).toBe("0");
  fireEvent.keyDown(x, { key: "Enter" });
  await elapse(0);
  expect(dismiss).toHaveBeenCalledWith("notice-1");
  expect(onChanged).toHaveBeenCalled();
});
