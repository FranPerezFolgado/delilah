// @vitest-environment jsdom
// The desktop alerts: the popover comes down by itself for what it can answer.
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InboxItem, InboxKind } from "./api";
import { useDesktopAlerts } from "./alerts";

const platform = vi.hoisted(() => ({
  notify: vi.fn(async () => {}),
  popUpTrayPanel: vi.fn(async () => {}),
}));
vi.mock("./platform", () => ({
  notify: platform.notify,
  popUpTrayPanel: platform.popUpTrayPanel,
  onTrayPick: async () => () => {},
  setBadge: async () => {},
  setTray: async () => {},
}));

const item = (kind: InboxKind, task: string, extra: Partial<InboxItem> = {}): InboxItem => ({
  id: `${kind}:${task}`,
  kind,
  task,
  title: `${task} title`,
  session: null,
  text: null,
  since: "2026-12-01T10:00:00Z",
  ...extra,
});
const permission = (task: string) =>
  item("permission", task, {
    session: { id: "s1", label: "main", primary: true, live: true },
    permission: { id: `p-${task}`, tool: "Bash", input: { command: "npm test" } } as unknown as InboxItem["permission"],
  });

/** Mounts the hook with `first`, then hands it `next`, with the app focused or not. */
function arrive(first: InboxItem[], next: InboxItem[], focused = false) {
  vi.spyOn(document, "hasFocus").mockReturnValue(focused);
  const noop = () => {};
  const { rerender } = renderHook(({ inbox }) => useDesktopAlerts(inbox, [], [], noop, noop), { initialProps: { inbox: first } });
  rerender({ inbox: next });
}

beforeEach(() => {
  platform.notify.mockClear();
  platform.popUpTrayPanel.mockClear();
});

describe("the popover pops up by itself", () => {
  it("for a new permission it can answer, while you are elsewhere", () => {
    arrive([], [permission("D-1")]);
    expect(platform.notify).toHaveBeenCalledTimes(1);
    expect(platform.popUpTrayPanel).toHaveBeenCalledTimes(1);
  });

  it("not for what it cannot answer (a finished turn, a plain question), which only notifies", () => {
    arrive([], [item("turn-done", "D-1"), item("question", "D-2")]);
    expect(platform.notify).toHaveBeenCalledTimes(2);
    expect(platform.popUpTrayPanel).not.toHaveBeenCalled();
  });

  it("not while you are in Delilah, nor for what was already there", () => {
    arrive([], [permission("D-1")], true);
    arrive([permission("D-2")], [permission("D-2")]);
    expect(platform.popUpTrayPanel).not.toHaveBeenCalled();
  });
});
