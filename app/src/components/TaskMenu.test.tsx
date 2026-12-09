// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { api, ApiError, type Task } from "../api";
import { clearToasts, ToastHost } from "./ui";
import { TaskDoneBanner, TaskMenu } from "./TaskMenu";

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  clearToasts();
  vi.restoreAllMocks();
});

const task = (over: Partial<Task> = {}): Task =>
  ({ key: "T-1", title: "Una tarea", phase: "implement", status: { type: "running" }, saving_mode: false, branch: "feat/x", ...over }) as Task;

function setup(t: Task = task(), extra = {}) {
  const props = { onOpenOffice: vi.fn(), onChanged: vi.fn(), onDeleted: vi.fn(), onSavingMode: vi.fn(), ...extra };
  render(
    <>
      <TaskMenu task={t} {...props} />
      <ToastHost />
    </>,
  );
  const trigger = screen.getByRole("button", { name: "Más acciones" });
  trigger.focus();
  return { trigger, ...props };
}
const open = () => fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
const items = () => screen.getAllByRole("menuitem").map((i) => i.textContent ?? "");

it("the trigger has an accessible name and Escape returns focus to it", () => {
  const { trigger } = setup();
  open();
  expect(screen.getByRole("menu")).not.toBeNull();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("arrows move between items", () => {
  setup();
  open();
  const first = document.activeElement as HTMLElement;
  fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
  expect(document.activeElement).not.toBe(first);
});

it("a running task offers done, office, branch, archive, delete and no Reabrir", () => {
  setup();
  open();
  const all = items().join("|");
  for (const l of ["Marcar como hecha", "Oficina de la tarea", "Copiar nombre de rama", "Archivar", "Eliminar tarea…"]) expect(all).toContain(l);
  expect(all).not.toContain("Reabrir tarea");
  expect(items().at(-1)).toContain("Eliminar tarea…");
});

it("a task in review offers Reabrir en Implementar only; a done one offers both", () => {
  setup(task({ phase: "review" }));
  open();
  expect(items().join("|")).toContain("Reabrir tarea en Implementar");
  expect(items().join("|")).not.toContain("Reabrir tarea en Revisión");
  cleanup();
  setup(task({ status: { type: "done" } }));
  open();
  expect(items().join("|")).toContain("Reabrir tarea en Implementar");
  expect(items().join("|")).toContain("Reabrir tarea en Revisión");
  expect(items().join("|")).not.toContain("Marcar como hecha");
});

it("Oficina de la tarea calls onOpenOffice", () => {
  const { onOpenOffice } = setup();
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Oficina de la tarea/ }));
  expect(onOpenOffice).toHaveBeenCalled();
});

it("Copiar nombre de rama writes the branch to the clipboard", () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  setup();
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Copiar nombre de rama/ }));
  expect(writeText).toHaveBeenCalledWith("feat/x");
});

it("Marcar como hecha calls done and shows Deshacer, which reopens into the previous phase", async () => {
  const done = vi.spyOn(api, "done").mockResolvedValue(task());
  const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
  const setPhase = vi.spyOn(api, "setPhase").mockResolvedValue(task());
  const { onChanged } = setup(task({ phase: "review" }));
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Marcar como hecha/ }));
  await waitFor(() => expect(done).toHaveBeenCalledWith("T-1"));
  const undo = await screen.findByRole("button", { name: "Deshacer" });
  await act(async () => {
    fireEvent.click(undo);
  });
  await waitFor(() => expect(setPhase).toHaveBeenCalledWith("T-1", "review"));
  expect(reopen).toHaveBeenCalledWith("T-1");
  expect(onChanged).toHaveBeenCalled();
});

it("no Deshacer when done merged the PR", async () => {
  vi.spyOn(api, "done").mockResolvedValue(task());
  setup(task(), { prMerged: true });
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Marcar como hecha/ }));
  await waitFor(() => expect(api.done).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
});

it("Reabrir tarea en Revisión reopens and sets the phase", async () => {
  const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
  const setPhase = vi.spyOn(api, "setPhase").mockResolvedValue(task());
  setup(task({ status: { type: "done" } }));
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Reabrir tarea en Revisión/ }));
  await waitFor(() => expect(setPhase).toHaveBeenCalledWith("T-1", "review"));
  expect(reopen).toHaveBeenCalledWith("T-1");
});

it("Archivar calls archive", async () => {
  const archive = vi.spyOn(api, "archive").mockResolvedValue(task());
  setup();
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Archivar/ }));
  await waitFor(() => expect(archive).toHaveBeenCalledWith("T-1", false));
});

it("Eliminar tarea… asks for confirmation before deleting", async () => {
  const del = vi.spyOn(api, "deleteTask").mockResolvedValue(null);
  const { onDeleted } = setup();
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Eliminar tarea…/ }));
  expect(del).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Eliminar tarea" }));
  await waitFor(() => expect(onDeleted).toHaveBeenCalledWith("T-1"));
});

it("Autopiloto and Ahorro show their state on the item", () => {
  setup(task({ saving_mode: true, autopilot: { state: "running", since: "x" } }));
  open();
  expect(screen.getByRole("menuitem", { name: /Autopiloto/ }).textContent).toContain("✓");
  expect(screen.getByRole("menuitem", { name: /Ahorro/ }).textContent).toContain("✓");
});

it("choosing Autopiloto when on turns it off; Ahorro is locked while it is on", async () => {
  const setAutopilot = vi.spyOn(api, "setAutopilot").mockResolvedValue(task());
  setup(task({ autopilot: { state: "running", since: "x" } }));
  open();
  expect((screen.getByRole("menuitem", { name: /Ahorro/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("menuitem", { name: /Autopiloto/ }));
  await waitFor(() => expect(setAutopilot).toHaveBeenCalledWith("T-1", "off"));
});

it("choosing Ahorro calls onSavingMode with the new value", () => {
  const { onSavingMode } = setup();
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: /Ahorro/ }));
  expect(onSavingMode).toHaveBeenCalledWith(true);
});

const parent = (over: Partial<Task> = {}) => task({ kind: "parent_task", ...over });
const sub = (over: Partial<Task> = {}) => task({ kind: "subtask", parent_task: "T-0", ...over });
const item = (name: RegExp) => screen.getByRole("menuitem", { name }) as HTMLButtonElement;

it("a parent task offers only done, branch, archive and delete", () => {
  setup(parent({ phase: "review" }));
  open();
  expect(items()).toEqual(["Marcar como hecha", "Copiar nombre de rama", "Archivar", "Eliminar tarea…"]);
});

it("a done parent task reopens with no phase", async () => {
  const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
  const setPhase = vi.spyOn(api, "setPhase").mockResolvedValue(task());
  const { onChanged } = setup(parent({ status: { type: "done" } }));
  open();
  expect(items()).toEqual(["Reabrir tarea", "Copiar nombre de rama", "Archivar", "Eliminar tarea…"]);
  fireEvent.click(item(/Reabrir tarea/));
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(reopen).toHaveBeenCalledWith("T-1");
  expect(setPhase).not.toHaveBeenCalled();
});

it("Deshacer on a parent task only reopens it", async () => {
  vi.spyOn(api, "done").mockResolvedValue(task());
  const reopen = vi.spyOn(api, "reopen").mockResolvedValue(task());
  const setPhase = vi.spyOn(api, "setPhase").mockResolvedValue(task());
  setup(parent());
  open();
  fireEvent.click(item(/Marcar como hecha/));
  const undo = await screen.findByRole("button", { name: "Deshacer" });
  await act(async () => {
    fireEvent.click(undo);
  });
  await waitFor(() => expect(reopen).toHaveBeenCalledWith("T-1"));
  expect(setPhase).not.toHaveBeenCalled();
});

it("refused archive of a parent with live subtasks shows the reason", async () => {
  vi.spyOn(api, "archive").mockRejectedValue(new ApiError("tiene subtareas vivas", 409, false, "live-subtasks"));
  const onError = vi.fn();
  setup(parent(), { onError });
  open();
  fireEvent.click(item(/Archivar/));
  await waitFor(() => expect(onError).toHaveBeenCalledWith("tiene subtareas vivas"));
});

it("a normal task offers Convertir en tarea padre and shows the refusal", async () => {
  const make = vi.spyOn(api, "makeParentTask").mockResolvedValueOnce(parent()).mockRejectedValueOnce(new Error("Tiene un PR abierto"));
  const onError = vi.fn();
  const { onChanged } = setup(task(), { onError });
  open();
  fireEvent.click(item(/Convertir en tarea padre/));
  expect(make).toHaveBeenCalledWith("T-1");
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  open();
  fireEvent.click(item(/Convertir en tarea padre/));
  await waitFor(() => expect(onError).toHaveBeenCalledWith("Tiene un PR abierto"));
});

it("a done normal task cannot become a parent task", () => {
  setup(task({ status: { type: "done" } }));
  open();
  expect(items().join("|")).not.toContain("Convertir en tarea padre");
});

it("a started normal task shows attach disabled, with the reason", () => {
  setup();
  open();
  const attach = item(/Adjuntar a tarea padre…/);
  expect(attach.disabled).toBe(true);
  expect(attach.textContent).toContain("ya empezada");
  expect(attach.title).toBe("Solo se puede mover una tarea que no ha empezado");
  expect(items().join("|")).not.toContain("Separar de");
});

it("a started subtask shows detach disabled, with the reason, and no attach or convert", () => {
  setup(sub());
  open();
  const detach = item(/Separar de T-0/);
  expect(detach.disabled).toBe(true);
  expect(detach.textContent).toContain("ya empezada");
  expect(detach.title).toBe("Solo se puede mover una tarea que no ha empezado");
  const all = items().join("|");
  expect(all).not.toContain("Adjuntar");
  expect(all).not.toContain("Convertir en tarea padre");
  expect(all).toContain("Oficina de la tarea");
});

it("TaskDoneBanner of a parent task has one Reabrir action", () => {
  const onReopen = vi.fn();
  render(<TaskDoneBanner parent onReopen={onReopen} onClose={() => {}} />);
  expect(screen.queryByRole("button", { name: "Reabrir en Implementar" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reabrir en Revisión" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reabrir tarea" }));
  expect(onReopen).toHaveBeenCalled();
});

it("TaskDoneBanner shows Tarea hecha with both Reabrir actions", async () => {
  const onReopen = vi.fn();
  render(<TaskDoneBanner onReopen={onReopen} onClose={() => {}} />);
  expect(screen.getByText("Tarea hecha")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reabrir en Implementar" }));
  expect(onReopen).toHaveBeenCalledWith("implement");
  fireEvent.click(screen.getByRole("button", { name: "Reabrir en Revisión" }));
  expect(onReopen).toHaveBeenCalledWith("review");
});
