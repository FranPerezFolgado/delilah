// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { api, type Session } from "../api";
import { setLanguage } from "../i18n";
import { More } from "./screens/More";
import { useActionsEnabled } from "./live";
import { Shell } from "./Shell";

beforeEach(() => setLanguage("en"));
afterEach(cleanup);

const Action = () => <button disabled={!useActionsEnabled()}>Act</button>;

describe("Shell", () => {
  it("shows the four tabs, marks the current one and navigates", () => {
    window.location.hash = "#/inbox";
    render(<Shell route={{ name: "inbox" }} live={{ kind: "connected" }}>x</Shell>);
    const tabs = screen.getAllByRole("button");
    expect(tabs.map((b) => b.textContent)).toEqual(["Inbox", "Tasks", "New", "More"]);
    expect(screen.getByRole("button", { name: "Inbox" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Tasks" }));
    expect(window.location.hash).toBe("#/tasks");
  });

  it("a task route highlights Tasks", () => {
    render(<Shell route={{ name: "task", key: "P-1" }} live={{ kind: "connected" }}>x</Shell>);
    expect(screen.getByRole("button", { name: "Tasks" }).getAttribute("aria-current")).toBe("page");
  });

  it("connected: indicator says so and actions are enabled", () => {
    render(<Shell route={{ name: "inbox" }} live={{ kind: "connected" }}><Action /></Shell>);
    expect(screen.getByRole("status").textContent).toBe("Connected");
    expect((screen.getByText("Act") as HTMLButtonElement).disabled).toBe(false);
  });

  it("stale: indicator shows it and actions are disabled", () => {
    render(<Shell route={{ name: "inbox" }} live={{ kind: "stale", lastSeen: Date.now() }}><Action /></Shell>);
    expect(screen.getByRole("status").textContent).toMatch(/^Offline · last seen at \d\d:\d\d$/);
    expect((screen.getByText("Act") as HTMLButtonElement).disabled).toBe(true);
  });

  it("the connection state also has a shape, not only a colour", () => {
    const { container, rerender } = render(<Shell route={{ name: "inbox" }} live={{ kind: "connected" }}>x</Shell>);
    expect(container.querySelector(".m-conn i")?.getAttribute("data-shape")).toBe("ring");
    rerender(<Shell route={{ name: "inbox" }} live={{ kind: "stale", lastSeen: null }}>x</Shell>);
    expect(container.querySelector(".m-conn i")?.getAttribute("data-shape")).toBe("diamond");
  });

  it("stale without a last seen time", () => {
    render(<Shell route={{ name: "inbox" }} live={{ kind: "stale", lastSeen: null }}>x</Shell>);
    expect(screen.getByRole("status").textContent).toBe("Offline");
  });

  it("going stale keeps the last data, shows when it was seen and disables every action", async () => {
    vi.spyOn(api, "mac").mockResolvedValue({ keep_awake: true, since: "2026-01-01T10:00:00Z" });
    vi.spyOn(api, "usageAgents").mockResolvedValue([{ agent: "claude", label: "Claude", windows: { five_hour: { used_percentage: 40 } } }]);
    vi.spyOn(api, "sessions").mockResolvedValue([{ id: "s", task: "P-1", kind: "claude", live: true, state: "working" } as Session]);
    const at = Date.now();
    const { rerender } = render(<Shell route={{ name: "more" }} live={{ kind: "connected" }}><More live={null} /><Action /></Shell>);
    await screen.findByRole("progressbar");
    await screen.findByRole("button", { name: "Stop all (1)" });
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(false);
    rerender(<Shell route={{ name: "more" }} live={{ kind: "stale", lastSeen: at }}><More live={null} /><Action /></Shell>);
    await waitFor(() => expect(screen.getByRole("status", { name: "" }).textContent).toMatch(/^Offline · last seen at \d\d:\d\d$/));
    expect(screen.getByRole("progressbar").getAttribute("value")).toBe("40");
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Stop all (1)" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Act") as HTMLButtonElement).disabled).toBe(true);
  });
});
