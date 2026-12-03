// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { api, type Task } from "../api";
import { clearToasts, ToastHost } from "./ui";
import { AutopilotChip } from "./AutopilotChip";

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  clearToasts();
  vi.restoreAllMocks();
});

const task = (over: Partial<Task> = {}): Task =>
  ({ key: "T-1", title: "t", phase: "implement", status: { type: "running" }, saving_mode: true, autopilot: { state: "running", since: "x" }, ...over }) as Task;

it("is hidden when autopilot is off", () => {
  const { container } = render(<AutopilotChip task={task({ autopilot: null })} />);
  expect(container.firstChild).toBeNull();
});

it("shows Autopiloto · n/4 from the phase", () => {
  render(<AutopilotChip task={task()} />);
  expect(screen.getByRole("button", { name: /Autopiloto · 3\/4/ })).not.toBeNull();
});

it("the popover lists done, current and pending steps and the stop conditions", () => {
  render(<AutopilotChip task={task()} times={{ specify: "2026-01-01T10:05:00Z" }} />);
  fireEvent.click(screen.getByRole("button", { name: /Autopiloto · 3\/4/ }));
  const items = screen.getAllByRole("listitem");
  expect(items).toHaveLength(4);
  expect(items[0].getAttribute("data-state")).toBe("done");
  expect(items[0].querySelector("time")).not.toBeNull();
  expect(items[1].getAttribute("data-state")).toBe("done");
  expect(items[1].querySelector("time")).toBeNull();
  expect(items[2].getAttribute("data-state")).toBe("current");
  expect(items[3].getAttribute("data-state")).toBe("pending");
  expect(screen.getByText(/Se detiene/)).not.toBeNull();
});

it("Pausar autopiloto turns it off", async () => {
  const setAutopilot = vi.spyOn(api, "setAutopilot").mockResolvedValue(task());
  const onChanged = vi.fn();
  render(<><AutopilotChip task={task()} onChanged={onChanged} /><ToastHost /></>);
  fireEvent.click(screen.getByRole("button", { name: /Autopiloto · 3\/4/ }));
  fireEvent.click(screen.getByRole("button", { name: "Pausar autopiloto" }));
  await waitFor(() => expect(setAutopilot).toHaveBeenCalledWith("T-1", "off"));
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(screen.getAllByText("Autopiloto pausado: decides tú el siguiente paso.").length).toBeGreaterThan(0);
});

it("when paused the popover offers Reanudar", async () => {
  const setAutopilot = vi.spyOn(api, "setAutopilot").mockResolvedValue(task());
  render(<AutopilotChip task={task({ autopilot: { state: "paused", since: "x", reason: "CI roja" } })} />);
  fireEvent.click(screen.getByRole("button", { name: /Autopiloto en pausa/ }));
  expect(screen.getByText("CI roja")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reanudar" }));
  await waitFor(() => expect(setAutopilot).toHaveBeenCalledWith("T-1", "resume"));
});
