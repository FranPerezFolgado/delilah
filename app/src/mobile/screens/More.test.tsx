// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, type AgentUsage, type MacState, type Session } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext } from "../live";
import { More } from "./More";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const claude = (windows: AgentUsage["windows"]): AgentUsage => ({ agent: "claude", label: "Claude", windows });
const sess = (id: string) => ({ id, task: "P-1", kind: "claude", live: true, state: "working" }) as Session;

const setup = (opts: { mac?: MacState; agents?: AgentUsage[]; sessions?: Session[]; stale?: boolean } = {}) => {
  vi.spyOn(api, "mac").mockResolvedValue(opts.mac ?? { keep_awake: false, since: null });
  vi.spyOn(api, "usageAgents").mockResolvedValue(opts.agents ?? [claude(null)]);
  vi.spyOn(api, "sessions").mockResolvedValue(opts.sessions ?? []);
  return render(
    <LiveContext.Provider value={opts.stale ? { kind: "stale", lastSeen: null } : { kind: "connected" }}>
      <More live={null} />
    </LiveContext.Provider>,
  );
};

describe("More", () => {
  it("the keep-awake switch turns it on and shows since when", async () => {
    setup();
    const sw = await screen.findByRole("checkbox", { name: "Keep awake" });
    await waitFor(() => expect((sw as HTMLInputElement).disabled).toBe(false));
    expect(screen.getByText("May sleep")).toBeTruthy();
    const set = vi.spyOn(api, "setKeepAwake").mockResolvedValue({ keep_awake: true, since: "2026-01-01T10:00:00Z" });
    fireEvent.click(sw);
    await waitFor(() => expect(set).toHaveBeenCalledWith(true));
    await screen.findByText(/^Awake since/);
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  });

  it("a failed switch shows the error and keeps the state", async () => {
    setup();
    const sw = await screen.findByRole("checkbox");
    await waitFor(() => expect((sw as HTMLInputElement).disabled).toBe(false));
    vi.spyOn(api, "setKeepAwake").mockRejectedValue(new Error("no caffeinate"));
    fireEvent.click(sw);
    expect((await screen.findByRole("alert")).textContent).toBe("no caffeinate");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });

  it("one bar per window with the 80 % mark; an agent without data says so", async () => {
    setup({
      agents: [
        claude({ five_hour: { used_percentage: 82 }, seven_day: { used_percentage: 30 } }),
        { agent: "codex", label: "Codex", windows: null },
      ],
    });
    const bars = await screen.findAllByRole("progressbar");
    expect(bars.map((b) => [b.getAttribute("aria-label"), b.getAttribute("value")])).toEqual([
      ["Claude 5 h", "82"],
      ["Claude Week", "30"],
    ]);
    expect(bars[0].closest(".m-bar")?.getAttribute("data-mark")).toBe("80");
    expect(bars[0].closest(".m-meter")?.className).toContain("hot");
    expect(bars[1].closest(".m-meter")?.className).not.toContain("hot");
    expect(screen.getByText("Codex")).toBeTruthy();
    expect(screen.getByText("no usage data")).toBeTruthy();
  });

  it("Stop all shows the count, confirms and reports", async () => {
    setup({ sessions: [sess("a"), sess("b")] });
    fireEvent.click(await screen.findByRole("button", { name: "Stop all (2)" }));
    const stop = vi.spyOn(api, "stopAll").mockResolvedValue({ stopped: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Stop all" }));
    await waitFor(() => expect(stop).toHaveBeenCalled());
    expect((await screen.findByRole("status")).textContent).toBe("2 agents stopped");
  });

  it("no Stop all without working agents; lists desktop-only actions and the links", async () => {
    setup();
    await screen.findByText("May sleep");
    expect(screen.queryByRole("button", { name: /Stop all/ })).toBeNull();
    expect(screen.getByText("Desktop only")).toBeTruthy();
    expect(document.querySelectorAll(".m-desktop-only li").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Notices" }).getAttribute("href")).toBe("#/notices");
    expect(screen.getByRole("link", { name: "Face ID" }).getAttribute("href")).toBe("#/face-id");
  });

  it("stale: data stays and the switch and Stop all are disabled", async () => {
    setup({ stale: true, mac: { keep_awake: true, since: "2026-01-01T10:00:00Z" }, sessions: [sess("a")] });
    await screen.findByText(/^Awake since/);
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Stop all (1)" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
