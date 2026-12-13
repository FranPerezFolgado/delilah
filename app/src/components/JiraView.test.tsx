// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { api, ApiError, type JiraIssue, type JiraSettings, type Task } from "../api";
import { setLanguage } from "../i18n";
import { JiraView } from "./JiraView";

const settings: JiraSettings = { mode: "sample", site: null, email: null, jql: "" };

const issue = (over: Partial<JiraIssue>): JiraIssue => ({
  key: "PROJ-1", summary: "Reintentos con backoff", issue_type: "Story", priority: "Media", status: "En curso",
  status_category: "indeterminate", assignee: "Ana Gil", reporter: null, epic: { key: "PROJ-9", summary: "Fiabilidad" },
  subtask: false, parent: null, sprint: { name: "Sprint 4", state: "active" }, components: [], description: "Texto",
  url: "https://jira.example/browse/PROJ-1", ...over,
});

const rows = [
  issue({ subtask_count: 20, subtasks_done: 8 }),
  issue({ key: "PROJ-2", summary: "Otra cosa", status: "Por hacer", status_category: "new", priority: "Alta", epic: null, sprint: null }),
];

const view = (onAnalyze = vi.fn(), onOpenTask = vi.fn()) => {
  render(<JiraView onAnalyze={onAnalyze} onOpenTask={onOpenTask} />);
  return { onAnalyze, onOpenTask };
};

/** Fake matchMedia: a query `(max-width: N px)` matches when the window is at most N wide. */
const setWidth = (w: number) => {
  window.matchMedia = ((q: string) => {
    const max = Number(/max-width:\s*(\d+)px/.exec(q)?.[1] ?? Infinity);
    return { matches: w <= max, media: q, addEventListener: () => {}, removeEventListener: () => {} };
  }) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  setLanguage("es");
  vi.spyOn(api, "jira").mockResolvedValue({ settings });
  vi.spyOn(api, "jiraIssues").mockResolvedValue(rows);
  vi.spyOn(api, "jiraSubtasks").mockResolvedValue([]);
  vi.spyOn(api, "tasks").mockResolvedValue([]);
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
  cleanup();
  vi.restoreAllMocks();
});

describe("JiraView list", () => {
  it("shows two-line rows, the priority only for Alta/Crítica, and no avatars for «Asignados a mí»", async () => {
    view();
    await screen.findByText("Otra cosa");
    expect(screen.getByText("Fiabilidad · Sprint 4 · 8/20 subtareas")).toBeTruthy();
    const prios = [...document.querySelectorAll(".jv-prio")].map((e) => e.textContent);
    expect(prios).toEqual(["Alta"]);
    expect(document.querySelector(".javatar")).toBeNull();
  });

  it("filters through labelled dropdown chips and shows avatars once «De quién» changes", async () => {
    const spy = vi.mocked(api.jiraIssues);
    view();
    await screen.findByText("Otra cosa");
    fireEvent.click(screen.getByText("De quién").closest("button")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Reportados por mí" }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith("reported", "open", "all"));
    await waitFor(() => expect(document.querySelector(".javatar")).not.toBeNull());
  });

  it("groups by Épica from the radio", async () => {
    view();
    await screen.findByText("Otra cosa");
    fireEvent.click(screen.getByRole("radio", { name: "Épica" }));
    expect(screen.getByText("Sin épica")).toBeTruthy();
    expect(document.querySelector(".jgroup-name")?.textContent).toBe("Fiabilidad");
  });

  it("shows the empty state and «Quitar filtros» resets", async () => {
    view();
    await screen.findByText("Otra cosa");
    fireEvent.change(screen.getByLabelText("Filtrar tickets"), { target: { value: "zzz" } });
    expect(screen.getByText("Ningún ticket con estos filtros")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(screen.getByText("Otra cosa")).toBeTruthy();
  });

  it("on a 401 shows the banner over the last data, and «Reconectar» opens the form", async () => {
    view();
    await screen.findByText("Otra cosa");
    vi.mocked(api.jiraIssues).mockRejectedValue(new ApiError("unauthorized", 401));
    fireEvent.click(screen.getByLabelText("Recargar"));
    await screen.findByText("Jira rechazó el token (401)");
    expect(screen.getByText("Otra cosa")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reconectar" }).className).toContain("b-p");
    expect(screen.getByRole("button", { name: "Analizar con Claude" }).className).toContain("b-s");
    fireEvent.click(screen.getByRole("button", { name: "Reconectar" }));
    expect(screen.getByText("Conectar Jira")).toBeTruthy();
  });
});

describe("JiraView expired banner", () => {
  const expire = async () => {
    vi.mocked(api.jiraIssues).mockRejectedValue(new ApiError("unauthorized", 401));
    fireEvent.click(screen.getByLabelText("Recargar"));
    await screen.findByText("Jira rechazó el token (401)");
  };

  it("has the X; clicking hides it while the list stays stale; a good load and a new 401 show it again", async () => {
    view();
    await screen.findByText("Otra cosa");
    await expire();
    const banner = document.querySelector(".jv-banner") as HTMLElement;
    expect(banner.getAttribute("role")).toBe("alert");
    fireEvent.click(within(banner).getByRole("button", { name: "Cerrar" }));
    expect(document.querySelector(".jv-banner")).toBeNull();
    expect(document.querySelector(".jv-body")!.classList.contains("stale")).toBe(true);
    vi.mocked(api.jiraIssues).mockResolvedValue(rows);
    fireEvent.click(screen.getByLabelText("Recargar"));
    await waitFor(() => expect(document.querySelector(".jv-body")!.classList.contains("stale")).toBe(false));
    await expire();
    expect(document.querySelector(".jv-banner")).not.toBeNull();
  });
});

describe("JiraView detail", () => {
  it("offers «Analizar con Claude» when there is no task", async () => {
    const { onAnalyze } = view();
    await screen.findByText("Otra cosa");
    fireEvent.click(screen.getByRole("button", { name: "Analizar con Claude" }));
    expect(onAnalyze).toHaveBeenCalledWith(rows[0]);
    expect(screen.getByText("Abrir en Jira ↗")).toBeTruthy();
  });

  it("shows the linked task as one clickable row", async () => {
    vi.mocked(api.jiraIssues).mockResolvedValue([{ ...rows[0], task_status: "running" }]);
    const { onOpenTask } = view();
    fireEvent.click(await screen.findByText("Abrir ›"));
    expect(onOpenTask).toHaveBeenCalledWith("PROJ-1");
    expect(screen.queryByRole("button", { name: "Analizar con Claude" })).toBeNull();
  });

  it("lists the subtasks with progress; only «En curso» is open", async () => {
    const sub = (key: string, status: string, status_category: string) =>
      issue({ key, summary: `sub ${key}`, status, status_category, subtask: true, parent: { key: "PROJ-1", summary: null } });
    vi.mocked(api.jiraSubtasks).mockResolvedValue([
      sub("PROJ-11", "En curso", "indeterminate"), sub("PROJ-12", "Hecho", "done"), sub("PROJ-13", "Hecho", "done"),
    ]);
    view();
    await screen.findByText("sub PROJ-11");
    expect(screen.getByText("2/3 hechas")).toBeTruthy();
    expect(screen.queryByText("sub PROJ-12")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hecho/ }));
    expect(screen.getByText("sub PROJ-12")).toBeTruthy();
  });
});

describe("JiraView connect form", () => {
  it("offers Cloud / Server / Datos de ejemplo and shows inline field errors", async () => {
    vi.mocked(api.jira).mockResolvedValue({ settings: null });
    const connect = vi.spyOn(api, "connectJira");
    view();
    await screen.findByRole("radio", { name: "Cloud" });
    expect(screen.getByRole("radio", { name: "Server" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(screen.getByText("Falta la URL del sitio")).toBeTruthy();
    expect(screen.getByText("Falta el email")).toBeTruthy();
    expect(screen.getByText("Falta el token")).toBeTruthy();
    expect(connect).not.toHaveBeenCalled();
  });

  it("connects with sample data", async () => {
    vi.mocked(api.jira).mockResolvedValue({ settings: null });
    const connect = vi.spyOn(api, "connectJira").mockResolvedValue({ account: "x", settings });
    view();
    fireEvent.click(await screen.findByRole("radio", { name: "Datos de ejemplo" }));
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(connect).toHaveBeenCalledWith({ mode: "sample", jql: undefined }));
  });
});

describe("JiraView at width", () => {
  it("shows the detail as a drawer below 1200, closed by «Cerrar» and Esc", async () => {
    setWidth(1100);
    view();
    fireEvent.click(await screen.findByText("Otra cosa"));
    expect(document.querySelector(".jv-drawer")).toBeTruthy();
    expect(document.querySelector(".jv-scrim")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(document.querySelector(".jv-drawer")).toBeNull();
    fireEvent.click(screen.getByText("Otra cosa"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector(".jv-drawer")).toBeNull();
  });

  it("keeps the detail inline at 1280", async () => {
    setWidth(1280);
    view();
    await screen.findByText("Otra cosa");
    expect(document.querySelector(".jv-detail")).toBeTruthy();
    expect(document.querySelector(".jv-drawer")).toBeNull();
  });

  it("collapses the filters into one «Filtros · N» menu at 1024 and below", async () => {
    setWidth(1000);
    view();
    await screen.findByText("Otra cosa");
    expect(document.querySelectorAll(".jv-chip").length).toBe(1);
    expect(screen.getByText("Filtros · 0")).toBeTruthy();
  });
});

describe("JiraView parent task import", () => {
  it("offers «Crear tarea padre» only for a ticket with sub-tasks that is not one, and opens the dialog", async () => {
    vi.spyOn(api, "jiraImportPreview").mockResolvedValue({ linked: false, reason: "unreachable" });
    vi.spyOn(api, "projects").mockResolvedValue([]);
    view();
    await screen.findByText("Otra cosa");
    // PROJ-1 (selected first) has 20 sub-tasks.
    await screen.findByRole("button", { name: "Crear tarea padre" });
    fireEvent.click(screen.getByRole("button", { name: "Crear tarea padre" }));
    expect(await screen.findByRole("dialog", { name: "Crear tarea padre de PROJ-1" })).toBeTruthy();
    cleanup();

    vi.mocked(api.jiraIssues).mockResolvedValue([issue({ subtask_count: 0 }), issue({ key: "PROJ-3", subtask: true, subtask_count: null })]);
    view();
    await screen.findAllByText("Reintentos con backoff");
    expect(screen.queryByRole("button", { name: "Crear tarea padre" })).toBeNull();
  });

  it("offers the dialog for an existing normal task with that key, not for a parent task", async () => {
    vi.spyOn(api, "projects").mockResolvedValue([]);
    const task = (kind: "normal" | "parent_task") => ({ key: "PROJ-1", kind, status: { type: "running" }, phase: "x" }) as unknown as Task;
    vi.mocked(api.jiraIssues).mockResolvedValue([issue({ subtask_count: 2, task_status: "running" })]);
    vi.mocked(api.tasks).mockResolvedValue([task("normal")]);
    view();
    expect(await screen.findByRole("button", { name: "Crear tarea padre" })).toBeTruthy();
    cleanup();

    vi.mocked(api.tasks).mockResolvedValue([task("parent_task")]);
    view();
    await screen.findByText("Subtareas");
    await waitFor(() => expect(api.tasks).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: "Crear tarea padre" })).toBeNull();
  });
});

describe("JiraView not connected and load errors", () => {
  it("says Jira is not connected above the form, once about the Keychain", async () => {
    vi.mocked(api.jira).mockResolvedValue({ settings: null });
    view();
    const title = await screen.findByText("Jira no está conectado");
    expect(screen.getByText("Delilah solo lee; el token se guarda en el llavero.")).toBeTruthy();
    expect(title.compareDocumentPosition(document.querySelector("form")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/Llavero de macOS/)).toBeNull();
  });

  it("does not say so when editing an existing connection", async () => {
    view();
    await screen.findByText("Otra cosa");
    fireEvent.click(screen.getByRole("button", { name: "Conexión" }));
    expect(screen.queryByText("Jira no está conectado")).toBeNull();
  });

  it("announces a failed settings load and retries it", async () => {
    vi.mocked(api.jira).mockRejectedValueOnce(new Error("boom"));
    view();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("boom");
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Otra cosa");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("announces a failed ticket load and retries it", async () => {
    vi.mocked(api.jiraIssues).mockRejectedValueOnce(new Error("boom"));
    view();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("boom");
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Otra cosa");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("«Conectar Jira» in the import dialog closes it and shows the connect form", async () => {
    vi.spyOn(api, "jiraImportPreview").mockResolvedValue({ linked: false, reason: "not-connected" });
    vi.spyOn(api, "projects").mockResolvedValue([]);
    view();
    fireEvent.click(await screen.findByRole("button", { name: "Crear tarea padre" }));
    const connect = await screen.findByRole("button", { name: "Conectar Jira" });
    vi.mocked(api.jira).mockResolvedValue({ settings: null });
    fireEvent.click(connect);
    expect(await screen.findByText("Jira no está conectado")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("JiraView status dots", () => {
  it("names the row dot only when no text beside it says the status; done is a ring", async () => {
    vi.mocked(api.jiraIssues).mockResolvedValue([issue({ status: "Hecho", status_category: "done" })]);
    view();
    await screen.findAllByText("Reintentos con backoff");
    const row = document.querySelector(".jv-row")!;
    const dot = within(row as HTMLElement).getByRole("img", { name: "Hecho" });
    expect(dot.className).toBe("sdot jdot jdot-done ok");
    expect(document.querySelector(".jgroup .jdot")!.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Épica" }));
    expect(document.querySelector(".jv-row .jdot")!.getAttribute("aria-hidden")).toBe("true");
  });
});
