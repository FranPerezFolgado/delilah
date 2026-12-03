// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, type Project, type Task } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext } from "../live";
import { New } from "./New";

beforeEach(() => {
  setLanguage("en");
  window.location.hash = "";
  vi.spyOn(api, "projects").mockResolvedValue([
    { name: "web", path: "/w", kind: "repo", workflow: "prompt", settings: { templates: [{ name: "Bug", text: "Fix the bug:" }] } } as unknown as Project,
  ]);
  vi.spyOn(api, "agents").mockResolvedValue([{ id: "claude", name: "Claude" }, { id: "other", name: "Other" }]);
  vi.spyOn(api, "branches").mockResolvedValue({ default: "main", branches: ["main", "dev"] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const setup = (stale = false) =>
  render(
    <LiveContext.Provider value={stale ? { kind: "stale", lastSeen: null } : { kind: "connected" }}>
      <New />
    </LiveContext.Provider>,
  );
const loaded = () => waitFor(() => expect((screen.getByLabelText("Base branch") as HTMLSelectElement).value).toBe("main"));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("New", () => {
  it("starts nothing before the sheet is confirmed, and the sheet says what will run", async () => {
    const run = vi.spyOn(api, "run").mockResolvedValue({ key: "LIBRE-9" } as Task);
    setup();
    await waitFor(() => expect((screen.getByLabelText("Base branch") as HTMLSelectElement).value).toBe("main"));
    type("Title", "Fix login");
    type("Instructions", "details");
    type("Base branch", "dev");
    type("Agent", "other");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(run).not.toHaveBeenCalled();
    const sheet = screen.getByRole("dialog");
    expect(sheet.textContent).toContain("web");
    expect(sheet.textContent).toContain("Other");
    expect(sheet.textContent).toContain("dev");
    expect(sheet.textContent).toContain("Fix login");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(run.mock.calls[0][0]).toMatchObject({ title: "Fix login", project: "web", free: true, base_branch: "dev", agent: "other", notes: "details" });
    await waitFor(() => expect(window.location.hash).toBe("#/task/LIBRE-9"));
  });

  it("leaves out base_branch and agent when they are the defaults", async () => {
    const run = vi.spyOn(api, "run").mockResolvedValue({ key: "LIBRE-9" } as Task);
    setup();
    await waitFor(() => expect((screen.getByLabelText("Base branch") as HTMLSelectElement).value).toBe("main"));
    type("Title", "x");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(run.mock.calls[0][0].base_branch).toBeUndefined();
    expect(run.mock.calls[0][0].agent).toBeUndefined();
  });

  it("cancelling the sheet starts nothing", async () => {
    const run = vi.spyOn(api, "run");
    setup();
    await loaded();
    type("Title", "x");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it("saves to the backlog without starting", async () => {
    const run = vi.spyOn(api, "run");
    const create = vi.spyOn(api, "createTask").mockResolvedValue({} as Task);
    setup();
    await waitFor(() => expect((screen.getByLabelText("Base branch") as HTMLSelectElement).value).toBe("main"));
    type("Title", "later");
    fireEvent.click(screen.getByRole("button", { name: "Save to backlog" }));
    await screen.findByText("Saved to the backlog of web");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: "later", project: "web", free: true }));
    expect(run).not.toHaveBeenCalled();
  });

  it("a template chip appends its text to the instructions", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Bug" }));
    expect((screen.getByLabelText("Instructions") as HTMLTextAreaElement).value).toBe("Fix the bug:");
  });

  it("uploads the attached images after the launch and tells the agent where they are", async () => {
    vi.spyOn(api, "run").mockResolvedValue({ key: "LIBRE-9" } as Task);
    const attach = vi.spyOn(api, "attachFile").mockResolvedValue({ path: "/w/a.png" });
    vi.spyOn(api, "sessions").mockResolvedValue([{ id: "s1", task: "LIBRE-9", kind: "claude", closed: false }] as never);
    const reply = vi.spyOn(api, "reply").mockResolvedValue(null);
    setup();
    await loaded();
    type("Title", "x");
    const file = new File(["x"], "shot.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Choose images"), { target: { files: [file] } });
    expect(screen.getByRole("button", { name: "Remove shot.png" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(reply).toHaveBeenCalled());
    expect(attach).toHaveBeenCalledWith("LIBRE-9", file);
    expect(reply.mock.calls[0][1]).toContain("/w/a.png");
  });

  it("a refused launch shows the error in the sheet and stays", async () => {
    vi.spyOn(api, "run").mockRejectedValue(new Error("boom"));
    setup();
    await loaded();
    type("Title", "x");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("boom");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("with the feed stale nothing can be launched", async () => {
    setup(true);
    await loaded();
    type("Title", "x");
    expect((screen.getByRole("button", { name: "Review" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
