// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setLanguage } from "../i18n";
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

  it("stale without a last seen time", () => {
    render(<Shell route={{ name: "inbox" }} live={{ kind: "stale", lastSeen: null }}>x</Shell>);
    expect(screen.getByRole("status").textContent).toBe("Offline");
  });
});
