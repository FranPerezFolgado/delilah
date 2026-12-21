// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DEFAULT_PROJECT_SETTINGS } from "./api";
import { setLanguage } from "./i18n";

const mocked = vi.hoisted(() => ({ tasks: [] as unknown[], projects: [] as unknown[], deleteTask: vi.fn(), taskFetches: 0 }));
const conn = vi.hoisted(() => ({ status: "up" as "up" | "down", lastOk: null as number | null, retry: () => {} }));
vi.mock("./connection", () => ({ useConnection: () => conn }));
vi.mock("./live", () => ({ connect: (cb?: (c: boolean) => void) => { cb?.(false); return () => {}; }, on: () => () => {} }));
vi.mock("./alerts", () => ({ useDesktopAlerts: () => {} }));
vi.mock("./useUpdates", () => ({
  useUpdates: () => ({ state: { phase: "idle" }, dispatch: () => {}, meta: { installed: false }, check: () => {} }),
}));
vi.mock("./components/UpdateNotice", () => ({ UpdateNotice: () => null }));
vi.mock("./api", async (orig) => {
  const real = await orig<typeof import("./api")>();
  const empty = () => Promise.resolve([]);
  return {
    ...real,
    onRequestResult: () => () => {},
    api: {
      ...real.api,
      tasks: () => { mocked.taskFetches++; return Promise.resolve(mocked.tasks); },
      deleteTask: mocked.deleteTask,
      projects: () => Promise.resolve(mocked.projects),
      sessions: empty,
      inbox: empty,
      prSummaries: empty,
      specs: () => Promise.resolve({}),
      usage: () => Promise.resolve(null),
      usageByAgent: () => Promise.resolve(null),
      preference: () => Promise.resolve(null),
      setPreference: () => Promise.resolve(),
    },
  };
});

import { App } from "./App";

beforeEach(() => {
  setLanguage("es");
  localStorage.clear();
  conn.status = "up";
  conn.lastOk = null;
  conn.retry = () => {};
  mocked.tasks = [];
  mocked.projects = [];
  mocked.deleteTask.mockReset();
});
afterEach(cleanup);

const mount = async () => {
  render(<App />);
  await act(async () => {});
};

describe("App shell", () => {
  it("shows the breadcrumb with drag regions and follows the view", async () => {
    await mount();
    const crumbs = document.querySelector(".crumbs")!;
    expect(crumbs.textContent).toContain("Delilah");
    expect(crumbs.textContent).toContain("Tareas");
    expect(document.querySelector(".titlebar")!.hasAttribute("data-tauri-drag-region")).toBe(true);
    crumbs.querySelectorAll(".crumb").forEach((c) => expect(c.hasAttribute("data-tauri-drag-region")).toBe(true));
    fireEvent.keyDown(window, { key: "i", ctrlKey: true });
    expect(document.querySelector(".crumbs")!.textContent).toContain("Bandeja");
  });

  it("⌘\\ toggles the rail and remembers it", async () => {
    await mount();
    const before = document.querySelector("aside, .sidebar")!.className;
    fireEvent.keyDown(window, { key: "\\", ctrlKey: true });
    expect(localStorage.getItem("delilah:rail")).toBe("1");
    expect(document.querySelector("aside, .sidebar")!.className).not.toBe(before);
    fireEvent.keyDown(window, { key: "\\", ctrlKey: true });
    expect(localStorage.getItem("delilah:rail")).toBe("0");
  });

  it("⌘K toggles the command palette and does not open over another modal", async () => {
    await mount();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("combobox")).toBeTruthy();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.keyDown(window, { key: "n", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("the palette offers Ajustes and Logs", async () => {
    await mount();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.change(screen.getByRole("combobox", { name: "Paleta de comandos" }), { target: { value: "ajus" } });
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Paleta de comandos" }), { key: "Enter" });
    await act(async () => {});
    expect(document.querySelector(".crumbs")!.textContent).toContain("Ajustes");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.change(screen.getByRole("combobox", { name: "Paleta de comandos" }), { target: { value: "logs" } });
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Paleta de comandos" }), { key: "Enter" });
    await act(async () => {});
    expect(screen.getByText("Logs de delilahd")).toBeTruthy();
  });

  it("greys and disables the content while disconnected, with the banner over main", async () => {
    conn.status = "down";
    await mount();
    expect(screen.getByRole("alert")).toBeTruthy();
    const content = document.querySelector(".shell-content")!;
    expect(content.classList.contains("is-offline")).toBe(true);
    expect(content.getAttribute("aria-disabled")).toBe("true");
    expect(content.hasAttribute("inert")).toBe(true);
    expect(document.querySelector("main")!.contains(screen.getByRole("alert"))).toBe(true);
  });

  it("closing the banner keeps the content disabled; it returns on a new disconnection", async () => {
    conn.status = "down";
    const { rerender } = render(<App />);
    await act(async () => {});
    const inactive = () => {
      const c = document.querySelector(".shell-content")!;
      return c.classList.contains("is-offline") && c.getAttribute("aria-disabled") === "true" && c.hasAttribute("inert");
    };
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(inactive()).toBe(true);
    conn.status = "up";
    rerender(<App />);
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();
    conn.status = "down";
    rerender(<App />);
    await act(async () => {});
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(inactive()).toBe(true);
  });

  it("fetches the data again when the daemon comes back", async () => {
    conn.status = "down";
    const { rerender } = render(<App />);
    await act(async () => {});
    const before = mocked.taskFetches;
    conn.status = "up";
    rerender(<App />);
    await act(async () => {});
    expect(mocked.taskFetches).toBe(before + 1);
    rerender(<App />);
    await act(async () => {});
    expect(mocked.taskFetches).toBe(before + 1);
  });

  it("the status bar says «Conectando…» until the first answer, without disabling anything", async () => {
    await mount();
    expect(screen.getByText("Conectando…")).toBeTruthy();
    expect(document.querySelector(".shell-content")!.hasAttribute("inert")).toBe(false);
  });

  it("the status bar can still retry once the banner is closed", async () => {
    conn.status = "down";
    conn.retry = vi.fn();
    await mount();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Cerrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(conn.retry).toHaveBeenCalled();
  });

  it("is not greyed when connected", async () => {
    await mount();
    expect(document.querySelector(".shell-content")!.classList.contains("is-offline")).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("App delete from the sidebar", () => {
  it("deletes after the sidebar's own confirmation, with no second dialog", async () => {
    mocked.tasks = [
      { key: "PROJ-2", title: "PROJ-2", project: "web", workflow: "feature", phase: null, saving_mode: false, title_source: "initial", previous_title: null, branch_error: null, handoff: null, status: { type: "running" } },
    ];
    mocked.projects = [{ name: "web", path: "/w/web", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS }];
    localStorage.setItem("delilah:rail", "0");
    mocked.deleteTask.mockResolvedValue(null);
    await mount();
    fireEvent.contextMenu(document.querySelector(".sb-taskrow")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Eliminar tarea…" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Eliminar tarea" }));
    await act(async () => {});
    expect(mocked.deleteTask).toHaveBeenCalledTimes(1);
    expect(mocked.deleteTask).toHaveBeenCalledWith("PROJ-2");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
