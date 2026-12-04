// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DEFAULT_PROJECT_SETTINGS, api, type Task } from "../api";
import { registerCommand, resetCommands } from "../commands";
import * as commands from "../commands";
import { setLanguage } from "../i18n";
import { ContextPanel, PreviewPane, usePreviewRunning, type ContextPanelProps } from "./ContextPanel";

vi.mock("../live", () => ({ on: () => () => {} }));
vi.mock("./FileTree", () => ({ FileTree: () => <div data-testid="tree" /> }));

const task = (over: Partial<Task> = {}): Task =>
  ({ key: "DEL-1", title: "t", project: "app", workflow: "feature", phase: "plan", status: { type: "running" }, saving_mode: false, autopilot: null, ...over }) as Task;

function setup(over: Partial<ContextPanelProps> = {}) {
  const props: ContextPanelProps = {
    id: "p",
    owner: "DEL-1",
    task: task(),
    width: 260,
    onWidth: vi.fn(),
    changed: new Map(),
    active: null,
    expanded: new Set(),
    refresh: 0,
    onRefresh: vi.fn(),
    onOpen: vi.fn(),
    onFind: vi.fn(),
    onClose: vi.fn(),
    onAutopilot: vi.fn(),
    onSavingMode: vi.fn(),
    ...over,
  };
  return { props, ...render(<ContextPanel {...props} />) };
}

beforeEach(() => {
  setLanguage("es");
  vi.spyOn(api, "projects").mockResolvedValue([
    { name: "app", path: "/x", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS, preview_command: "npm run dev" },
  ]);
  vi.spyOn(api, "getPreview").mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  resetCommands();
  vi.restoreAllMocks();
});

it("shows the tree, the Detalle switch, the Autopilot / Ahorro switches and the preview start", async () => {
  setup();
  expect(screen.getByTestId("tree")).not.toBeNull();
  expect(screen.getByRole("group", { name: "Detalle" })).not.toBeNull();
  screen.getByRole("button", { name: "Autopiloto" });
  screen.getByRole("button", { name: "Ahorro" });
  await screen.findByRole("button", { name: "Iniciar vista previa" });
});

it("routes the switches and the header buttons to the caller", () => {
  const { props } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Ahorro" }));
  expect(props.onSavingMode).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Ocultar el árbol" }));
  expect(props.onClose).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Actualizar el árbol" }));
  expect(props.onRefresh).toHaveBeenCalled();
});

it("has no Autopilot / Ahorro on a done task nor on a project's panel", () => {
  setup({ task: task({ status: { type: "done" } }) });
  expect(screen.queryByRole("button", { name: "Autopiloto" })).toBeNull();
  cleanup();
  setup({ task: undefined });
  expect(screen.queryByRole("button", { name: "Autopiloto" })).toBeNull();
  expect(screen.getByTestId("tree")).not.toBeNull();
});

it("registers the ⌘K command «Iniciar vista previa», runs it, and unregisters on unmount", async () => {
  const start = vi.spyOn(api, "startPreview").mockResolvedValue({ state: "starting", started_at: "" });
  const spy = vi.spyOn(commands, "registerCommand");
  const { unmount } = setup();
  await waitFor(() => expect(spy).toHaveBeenCalled());
  const cmd = spy.mock.calls[0][0];
  expect(cmd.label).toBe("Iniciar vista previa");
  cmd.run();
  expect(start).toHaveBeenCalledWith("DEL-1");
  unmount();
  // Registering the same id again must not find a leftover of the panel.
  const probe = registerCommand({ id: cmd.id, label: "x", run: () => {} });
  probe();
});

it("registers no command when the project has no preview command", async () => {
  vi.spyOn(api, "projects").mockResolvedValue([{ name: "app", path: "/x", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS }]);
  const spy = vi.spyOn(commands, "registerCommand");
  setup();
  await Promise.resolve();
  await Promise.resolve();
  expect(spy).not.toHaveBeenCalled();
});

it("the Preview pane offers Abrir and Detener", async () => {
  const stop = vi.spyOn(api, "stopPreview").mockResolvedValue(null);
  const stopped = vi.fn();
  render(<PreviewPane owner="DEL-1" preview={{ state: "running", url: "http://localhost:3000", started_at: "" }} onStopped={stopped} />);
  screen.getByText("http://localhost:3000");
  fireEvent.click(screen.getByRole("button", { name: "Detener" }));
  expect(stop).toHaveBeenCalledWith("DEL-1");
  await waitFor(() => expect(stopped).toHaveBeenCalled());
});

it("usePreviewRunning reports a running preview only", async () => {
  vi.spyOn(api, "getPreview").mockResolvedValue({ state: "starting", started_at: "" });
  function Probe() {
    const { preview } = usePreviewRunning("DEL-1", true);
    return <span data-testid="p">{preview ? "running" : "none"}</span>;
  }
  render(<Probe />);
  await Promise.resolve();
  expect(screen.getByTestId("p").textContent).toBe("none");
  cleanup();
  vi.spyOn(api, "getPreview").mockResolvedValue({ state: "running", url: "u", started_at: "" });
  render(<Probe />);
  await waitFor(() => expect(screen.getByTestId("p").textContent).toBe("running"));
});
