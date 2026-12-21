// @vitest-environment jsdom
// Spec H: the new-task dialog always says which agent will run the task.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { api, DEFAULT_PROJECT_SETTINGS, type AgentProvider, type Project } from "../api";
import { setLanguage } from "../i18n";
import { NewTaskDialog } from "./NewTaskDialog";

vi.mock("./WherePicker", async (orig) => ({ ...(await orig<typeof import("./WherePicker")>()), WherePicker: () => null }));
const web: Project = { name: "web", path: "/w/web", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS };

beforeEach(() => {
  setLanguage("es");
  vi.spyOn(api, "preference").mockResolvedValue(null);
  vi.spyOn(api, "submodules").mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(agents: AgentProvider[]) {
  vi.spyOn(api, "agents").mockResolvedValue(agents);
  const run = vi.spyOn(api, "run").mockResolvedValue({ key: "LIBRE-1" } as never);
  const view = render(<NewTaskDialog projects={[web]} onClose={vi.fn()} onStarted={vi.fn()} onSaved={vi.fn()} onConversation={vi.fn()} />);
  return { ...view, run };
}
const start = (v: ReturnType<typeof open>) => {
  fireEvent.click(v.getByText("Tarea libre"));
  fireEvent.change(v.getByPlaceholderText(/caché de tarifas/), { target: { value: "Fix" } });
  fireEvent.submit(v.container.querySelector("form")!);
};

it("with one agent the line is text, and the request carries no agent", async () => {
  const v = open([{ id: "claude", name: "Claude" }]);
  await waitFor(() => expect(v.getByText("Agente")).toBeTruthy());
  expect(v.container.querySelector(".ntd-agent")?.textContent).toContain("Claude");
  expect(v.container.querySelector("select[aria-label='Agente']")).toBeNull();
  start(v);
  await waitFor(() => expect(v.run).toHaveBeenCalled());
  expect(v.run.mock.calls[0][0].agent).toBeUndefined();
});
it("with several agents it is a select and the chosen one (not Claude) goes in the request", async () => {
  const v = open([{ id: "claude", name: "Claude" }, { id: "agy", name: "Antigravity" }]);
  const select = await waitFor(() => {
    const s = v.container.querySelector<HTMLSelectElement>("select[aria-label='Agente']");
    if (!s) throw new Error("no select yet");
    return s;
  });
  expect(select.value).toBe("claude");
  fireEvent.change(select, { target: { value: "agy" } });
  start(v);
  await waitFor(() => expect(v.run).toHaveBeenCalled());
  expect(v.run.mock.calls[0][0].agent).toBe("agy");
});
