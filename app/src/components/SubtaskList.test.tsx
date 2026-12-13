// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { api, type JiraImportPreview, type JiraImportRow, type PullRequest, type SubtaskSummary, type Task } from "../api";
import { setLanguage } from "../i18n";
import { SubtaskList } from "./SubtaskList";

const parent = { key: "P-1", title: "Parent", kind: "parent_task", subtask_progress: { merged: 1, counted: 2, dropped: 1, ready: false } } as Task;
const sub = (over: Partial<SubtaskSummary>): SubtaskSummary => ({ key: "S-1", title: "One", status: { type: "running" }, archived: false, dropped: false, pr: null, ...over });

const jrow = (over: Partial<JiraImportRow>): JiraImportRow => ({
  key: "P-11", title: "New", status: "To Do", status_category: "new", assignee: null, mine: false,
  task: null, action: "create", reason: null, skipped: false, selected: true, ...over,
});
const prev = (subtasks: JiraImportRow[]): JiraImportPreview => ({
  linked: true, ticket: { key: "P-1", title: "Parent", status: "x", is_subtask: false }, parent: { action: "existing" }, subtasks, gone: [],
});

beforeEach(() => {
  setLanguage("es");
  vi.spyOn(api, "subtasks").mockResolvedValue([sub({})]);
  vi.spyOn(api, "jiraImportPreview").mockRejectedValue(new Error("no"));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const pr = (id: number, over: { draft?: boolean; state?: string } = {}) =>
  ({ id, number: id, repo: ".", snapshot: { state: over.state ?? "open", draft: over.draft ?? true } }) as unknown as PullRequest;
const ready: Task = { ...parent, subtask_progress: { merged: 2, counted: 2, dropped: 0, ready: true } };

it("shows a summary card: merged count, no agent, the branch and a progress bar", () => {
  const { getByText, getByRole } = render(<SubtaskList task={{ ...parent, branch: "parent/P-1" }} />);
  getByText("1 de 2 subtareas integradas");
  getByText("Sin agente: la tarea padre solo integra");
  getByText("parent/P-1");
  const bar = getByRole("progressbar");
  expect(bar.getAttribute("aria-valuenow")).toBe("1");
  expect(bar.getAttribute("aria-valuemax")).toBe("2");
});

it("offers «Abrir PR (borrador)» only while there is no PR", () => {
  const onOpenPr = vi.fn();
  const a = render(<SubtaskList task={parent} prs={[]} onOpenPr={onOpenPr} />);
  fireEvent.click(a.getByText("Abrir PR (borrador)"));
  expect(onOpenPr).toHaveBeenCalled();
  expect(a.queryByText("Marcar PR como lista")).toBeNull();
  cleanup();
  const b = render(<SubtaskList task={parent} prs={[pr(1)]} onOpenPr={onOpenPr} />);
  expect(b.queryByText("Abrir PR (borrador)")).toBeNull();
  cleanup();
  // PRs not loaded yet: nothing to offer.
  const c = render(<SubtaskList task={parent} onOpenPr={onOpenPr} />);
  expect(c.queryByText("Abrir PR (borrador)")).toBeNull();
});

it("disables «Marcar PR como lista», with the reason, until every subtask is merged", () => {
  const mark = vi.spyOn(api, "markReady");
  const { getByRole, getByText } = render(<SubtaskList task={parent} prs={[pr(7)]} />);
  const button = getByRole("button", { name: "Marcar PR como lista" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  const why = getByText("Disponible cuando todas las subtareas estén integradas.");
  expect(button.getAttribute("aria-describedby")).toBe(why.id);
  fireEvent.click(button);
  expect(mark).not.toHaveBeenCalled();
});

it("marks the single draft PR ready", async () => {
  const mark = vi.spyOn(api, "markReady").mockResolvedValue(pr(7, { draft: false }));
  const onChanged = vi.fn();
  const { getByText, queryByText } = render(<SubtaskList task={ready} prs={[pr(7)]} onChanged={onChanged} />);
  expect(queryByText(/Disponible cuando/)).toBeNull();
  fireEvent.click(getByText("Marcar PR como lista"));
  expect(mark).toHaveBeenCalledWith("P-1", 7);
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
});

it("reports a refused «Marcar PR como lista»", async () => {
  vi.spyOn(api, "markReady").mockRejectedValue(new Error("gh no responde"));
  const onError = vi.fn();
  const { getByText } = render(<SubtaskList task={ready} prs={[pr(7)]} onError={onError} />);
  fireEvent.click(getByText("Marcar PR como lista"));
  await waitFor(() => expect(onError).toHaveBeenCalled());
});

it("with several draft PRs «Marcar PR como lista» opens the PR tab", () => {
  const mark = vi.spyOn(api, "markReady");
  const onOpenPr = vi.fn();
  const { getByText } = render(<SubtaskList task={ready} prs={[pr(7), pr(8)]} onOpenPr={onOpenPr} />);
  fireEvent.click(getByText("Marcar PR como lista"));
  expect(onOpenPr).toHaveBeenCalled();
  expect(mark).not.toHaveBeenCalled();
});

it("has no «Marcar PR como lista» without a draft PR", () => {
  const { queryByText } = render(<SubtaskList task={ready} prs={[pr(7, { draft: false }), pr(8, { state: "closed" })]} />);
  expect(queryByText("Marcar PR como lista")).toBeNull();
});

it("offers «Abrir cambios» when the caller can open them", () => {
  const onViewChanges = vi.fn();
  const { getByText } = render(<SubtaskList task={parent} onViewChanges={onViewChanges} />);
  fireEvent.click(getByText("Abrir cambios"));
  expect(onViewChanges).toHaveBeenCalled();
});

it("lists key, title, state, PR state and dropped subtasks, with the progress", async () => {
  vi.spyOn(api, "subtasks").mockResolvedValue([
    sub({}),
    sub({ key: "S-2", title: "Two", status: { type: "done" }, archived: true, pr: { url: "https://x/2", state: "merged" } }),
    sub({ key: "S-3", title: "Three", archived: true, dropped: true }),
  ]);
  const { findByText, getByText, container } = render(<SubtaskList task={parent} />);
  await findByText("Two");
  expect(getByText("1 de 2 subtareas integradas")).not.toBeNull();
  expect(getByText("PR integrado").getAttribute("href")).toBe("https://x/2");
  expect(container.querySelectorAll(".subtask").length).toBe(3);
  expect(container.querySelector(".subtask.dropped")!.textContent).toContain("descartada");
});

it("opens a subtask and asks for a new one", async () => {
  vi.spyOn(api, "subtasks").mockResolvedValue([sub({})]);
  const onOpenTask = vi.fn();
  const onNewSubtask = vi.fn();
  const { findByText, getByText } = render(<SubtaskList task={parent} onOpenTask={onOpenTask} onNewSubtask={onNewSubtask} />);
  fireEvent.click(await findByText("S-1"));
  expect(onOpenTask).toHaveBeenCalledWith("S-1");
  fireEvent.click(getByText("Nueva subtarea"));
  expect(onNewSubtask).toHaveBeenCalledWith(parent);
});

it("says so when there are no subtasks", async () => {
  vi.spyOn(api, "subtasks").mockResolvedValue([]);
  const { findByText } = render(<SubtaskList task={{ ...parent, subtask_progress: { merged: 0, counted: 0, dropped: 0, ready: false } }} />);
  await findByText("Aún no hay subtareas.");
  await waitFor(() => expect(api.subtasks).toHaveBeenCalledWith("P-1"));
});

it("shows the banner with the count of new create/attach rows and opens the dialog in add mode", async () => {
  vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([
    jrow({}), jrow({ key: "P-12", action: "attach" }), jrow({ key: "P-13", skipped: true }), jrow({ key: "P-14", action: "linked" }),
  ]));
  vi.spyOn(api, "projects").mockResolvedValue([]);
  const { findByText, getByRole } = render(<SubtaskList task={parent} />);
  await findByText("2 subtareas nuevas de Jira");
  fireEvent.click(getByRole("button", { name: "Añadir" }));
  await findByText("Añadir subtareas de P-1");
});

it("hides the banner at 0 and lists the subtasks before the preview resolves", async () => {
  vi.spyOn(api, "jiraImportPreview").mockReturnValue(new Promise(() => {}));
  const { findByText, queryByText } = render(<SubtaskList task={parent} />);
  await findByText("One");
  expect(queryByText(/subtareas? nuevas? de Jira/)).toBeNull();
  cleanup();
  vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([jrow({ action: "linked" })]));
  const r = render(<SubtaskList task={parent} />);
  await r.findByText("One");
  await waitFor(() => expect(api.jiraImportPreview).toHaveBeenCalled());
  expect(r.queryByText(/de Jira/)).toBeNull();
});

it("shows a quiet note when Jira is not connected and nothing for not-found/unreachable", async () => {
  vi.spyOn(api, "jiraImportPreview").mockResolvedValue({ linked: false, reason: "not-connected" });
  const a = render(<SubtaskList task={parent} />);
  await a.findByText("Jira no está conectado.");
  cleanup();
  for (const reason of ["not-found", "unreachable"] as const) {
    vi.mocked(api.jiraImportPreview).mockResolvedValue({ linked: false, reason });
    const b = render(<SubtaskList task={parent} />);
    await b.findByText("One");
    await waitFor(() => expect(api.jiraImportPreview).toHaveBeenCalled());
    expect(b.queryByText("Jira no está conectado.")).toBeNull();
    expect(b.container.querySelector(".subtasks-note")).toBeNull();
    cleanup();
  }
});

it("lists the skipped rows with an Undo that unskips them", async () => {
  vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([jrow({ key: "P-13", title: "Left out", skipped: true })]));
  const imp = vi.spyOn(api, "jiraImport").mockResolvedValue({ parent_task: "P-1", created: [], attached: [], left_out: [], skipped: [], unskipped: ["P-13"] });
  const { findByText, getByRole } = render(<SubtaskList task={parent} />);
  await findByText("Omitidas (1)");
  await findByText("Left out");
  fireEvent.click(getByRole("button", { name: "Deshacer P-13" }));
  await waitFor(() => expect(imp).toHaveBeenCalledWith("P-1", { add: [], skip: [], unskip: ["P-13"] }));
});

it("shows the Jira status of linked subtasks, marks the ones gone from Jira, and nothing when not linked", async () => {
  vi.spyOn(api, "subtasks").mockResolvedValue([sub({}), sub({ key: "S-2", title: "Two" }), sub({ key: "S-3", title: "Three" })]);
  vi.spyOn(api, "jiraImportPreview").mockResolvedValue({
    ...prev([jrow({ key: "S-1", action: "linked", status: "In Review" })]),
    gone: [{ key: "S-2", title: "Two" }],
  } as JiraImportPreview);
  const { findByText, container } = render(<SubtaskList task={parent} />);
  await findByText("In Review");
  const li = (k: string) => [...container.querySelectorAll(".subtask")].find((e) => e.textContent!.includes(k))!;
  expect(li("S-1").textContent).toContain("In Review");
  expect(li("S-2").textContent).toContain("ya no está en Jira");
  expect(li("S-3").textContent).not.toContain("Jira");
  cleanup();
  vi.mocked(api.jiraImportPreview).mockResolvedValue({ linked: false, reason: "unreachable" });
  const r = render(<SubtaskList task={parent} />);
  await r.findByText("Three");
  await waitFor(() => expect(api.jiraImportPreview).toHaveBeenCalledTimes(2));
  expect(r.container.textContent).not.toContain("In Review");
  expect(r.container.textContent).not.toContain("ya no está en Jira");
});

it("shows the banner for new sub-tasks that are not ticked by default", async () => {
  vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([jrow({ key: "P-11", selected: false }), jrow({ key: "P-12", action: "attach", selected: false }), jrow({ key: "P-13", skipped: true, selected: false })]));
  const { findByText, getByText } = render(<SubtaskList task={parent} />);
  await findByText("2 subtareas nuevas de Jira");
  expect(getByText("Añadir")).not.toBeNull();
});

it("re-fetches the Jira preview on 'Comprobar Jira' and stays quiet on error", async () => {
  const spy = vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([]));
  const { findByText, getByText, queryByText } = render(<SubtaskList task={parent} />);
  await findByText("One");
  await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  spy.mockResolvedValue(prev([jrow({ selected: false })]));
  fireEvent.click(getByText("Comprobar Jira"));
  await findByText("1 subtarea nueva de Jira");
  expect(spy).toHaveBeenCalledTimes(2);
  spy.mockRejectedValue(new Error("down"));
  const onError = vi.fn();
  fireEvent.click(getByText("Comprobar Jira"));
  await waitFor(() => expect(spy).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(queryByText("1 subtarea nueva de Jira")).toBeNull());
  expect(onError).not.toHaveBeenCalled();
});

it("closes the new-subtasks banner with the X, shows it again for a different count, and Añadir still works", async () => {
  const spy = vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([jrow({}), jrow({ key: "P-12", action: "attach" })]));
  vi.spyOn(api, "projects").mockResolvedValue([]);
  const { findByText, getByRole, getByText, queryByText } = render(<SubtaskList task={parent} />);
  await findByText("2 subtareas nuevas de Jira");
  fireEvent.click(getByRole("button", { name: "Cerrar" }));
  expect(queryByText(/nuevas? de Jira/)).toBeNull();
  spy.mockResolvedValue(prev([jrow({}), jrow({ key: "P-12", action: "attach" }), jrow({ key: "P-15" })]));
  fireEvent.click(getByText("Comprobar Jira"));
  await findByText("3 subtareas nuevas de Jira");
  fireEvent.click(getByRole("button", { name: "Añadir" }));
  await findByText("Añadir subtareas de P-1");
});

it("passes «Conectar Jira» on to the import dialog", async () => {
  const spy = vi.spyOn(api, "jiraImportPreview").mockResolvedValue(prev([jrow({})]));
  vi.spyOn(api, "projects").mockResolvedValue([]);
  const onConnectJira = vi.fn();
  const { findByText, getByRole, findByRole } = render(<SubtaskList task={parent} onConnectJira={onConnectJira} />);
  await findByText("1 subtarea nueva de Jira");
  spy.mockResolvedValue({ linked: false, reason: "not-connected" });
  fireEvent.click(getByRole("button", { name: "Añadir" }));
  fireEvent.click(await findByRole("button", { name: "Conectar Jira" }));
  expect(onConnectJira).toHaveBeenCalled();
});
