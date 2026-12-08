// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, ApiError } from "../api";
import { setLanguage } from "../i18n";
import { SessionViewSwitch, humanError } from "./SessionViewSwitch";

beforeEach(() => setLanguage("es"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const sess = (runtime: "pty" | "stream", extra = {}) => ({ id: "s1", live: true, runtime, effective_runtime: runtime, ...extra });
const chatBtn = () => screen.getByRole("button", { name: /^Chat/ });
const termBtn = () => screen.getByRole("button", { name: "Terminal" });

it("a PTY session asks before moving to chat and switches the runtime", async () => {
  const set = vi.spyOn(api, "setSessionRuntime").mockResolvedValue(null);
  const changed = vi.fn();
  render(<SessionViewSwitch session={sess("pty")} onChanged={changed} />);
  expect(termBtn().getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(chatBtn());
  expect(set).not.toHaveBeenCalled();
  expect(screen.getByText("Pasar a chat")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
  expect(set).toHaveBeenCalledWith("s1", "chat");
  await waitFor(() => expect(changed).toHaveBeenCalled());
});

it("humanError maps the daemon's runtime conflicts to Spanish and never shows English", () => {
  expect(humanError(new ApiError("wait for the turn to end or press Detener", 409))).toBe("Espera a que termine el turno");
  expect(humanError(new ApiError("only a task's Claude sessions switch runtime", 409))).toBe("Solo las sesiones de Claude de una tarea cambian de modo.");
  expect(humanError(new ApiError("the session already runs in chat", 409))).toBe("La sesión ya está en ese modo.");
  expect(humanError(new ApiError("Hay trabajo en segundo plano: espera a que termine o pulsa Detener", 409))).toBe("Hay trabajo en segundo plano: espera a que termine o pulsa Detener");
  expect(humanError(new ApiError("Background work is running: wait for it to finish or press Stop", 409))).toBe("Hay trabajo en segundo plano: espera a que termine o pulsa Detener");
  expect(humanError(new Error("boom"))).toBe("No se pudo completar la acción");
});

it("a stream session shows Chat and asks before moving to the terminal", async () => {
  const set = vi.spyOn(api, "setSessionRuntime").mockResolvedValue(null);
  const changed = vi.fn();
  render(<SessionViewSwitch session={sess("stream")} onChanged={changed} />);
  expect(chatBtn().getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(termBtn());
  expect(set).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
  expect(set).toHaveBeenCalledWith("s1", "terminal");
  await waitFor(() => expect(changed).toHaveBeenCalled());
});

it("cancelling leaves the runtime alone", () => {
  const set = vi.spyOn(api, "setSessionRuntime");
  render(<SessionViewSwitch session={sess("stream")} />);
  fireEvent.click(termBtn());
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(set).not.toHaveBeenCalled();
});

it("a stopped session follows effective_runtime", () => {
  render(<SessionViewSwitch session={{ id: "s1", live: false, runtime: "pty", effective_runtime: "stream" }} />);
  expect(chatBtn().getAttribute("aria-pressed")).toBe("true");
});

it("mid-turn both options are disabled with the reason", () => {
  render(<SessionViewSwitch session={sess("pty")} busy />);
  expect((termBtn() as HTMLButtonElement).disabled).toBe(true);
  expect(chatBtn().title).toBe("Espera a que termine el turno");
});

it("reports a failed switch", async () => {
  vi.spyOn(api, "setSessionRuntime").mockRejectedValue(new Error("boom"));
  const onError = vi.fn();
  render(<SessionViewSwitch session={sess("stream")} onError={onError} />);
  fireEvent.click(termBtn());
  fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
  await waitFor(() => expect(onError).toHaveBeenCalledWith("No se pudo cambiar: No se pudo completar la acción"));
});

it("view mode: Terminal shows as pressed", () => {
  render(<SessionViewSwitch mode="view" view="terminal" chooseView={vi.fn()} />);
  expect(termBtn().getAttribute("aria-pressed")).toBe("true");
});

it("view mode: picking Chat only calls chooseView, with no dialog or daemon call", () => {
  const set = vi.spyOn(api, "setSessionRuntime");
  const spy = vi.fn();
  render(<SessionViewSwitch mode="view" view="terminal" chooseView={spy} />);
  fireEvent.click(chatBtn());
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy).toHaveBeenCalledWith("chat");
  expect(screen.queryByRole("button", { name: "Cambiar" })).toBeNull();
  expect(set).not.toHaveBeenCalled();
});

it("view mode: clicking the pressed option does nothing", () => {
  const spy = vi.fn();
  render(<SessionViewSwitch mode="view" view="terminal" chooseView={spy} />);
  fireEvent.click(termBtn());
  expect(spy).not.toHaveBeenCalled();
});

it("view mode: with view=chat, Chat is pressed and Terminal calls chooseView", () => {
  const spy = vi.fn();
  render(<SessionViewSwitch mode="view" view="chat" chooseView={spy} />);
  expect(chatBtn().getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(termBtn());
  expect(spy).toHaveBeenCalledWith("terminal");
});

it("view mode: options are never disabled", () => {
  render(<SessionViewSwitch mode="view" view="terminal" chooseView={vi.fn()} />);
  expect((termBtn() as HTMLButtonElement).disabled).toBe(false);
  expect((chatBtn() as HTMLButtonElement).disabled).toBe(false);
});

// ---- Dividir (US3) ----
const chatS = { id: "c1", live: true, runtime: "stream" as const, effective_runtime: "stream" as const };
const term = (id: string, over = {}) => ({ id, live: true, runtime: "pty" as const, effective_runtime: "pty" as const, name: `Term ${id}`, ...over });
const wide = (w: number) => {
  const el = document.createElement("div");
  vi.stubGlobal("ResizeObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe() { this.cb([{ contentRect: { width: w } }]); } disconnect() {} });
  return { current: el };
};
const splitBtn = () => screen.getByRole("button", { name: "Dividir" }) as HTMLButtonElement;
const splitProps = (over: Record<string, unknown> = {}) => ({
  containerRef: "containerRef" in over ? undefined : wide(1200),
  current: chatS,
  sessions: [{ ...chatS, name: "Chat" }, term("t1"), term("t2")],
  active: false,
  withId: null,
  onChange: vi.fn(),
  ...over,
});

it("Dividir joins Chat and Terminal when the current session is a chat and a terminal session exists", () => {
  const split = splitProps();
  render(<SessionViewSwitch session={chatS} split={split} />);
  expect(chatBtn().getAttribute("aria-pressed")).toBe("true");
  expect(splitBtn().disabled).toBe(false);
  fireEvent.click(splitBtn());
  // UI only: no daemon call, no confirmation, the first eligible terminal is chosen.
  expect(split.onChange).toHaveBeenCalledWith({ active: true, withId: "t1" });
  expect(screen.queryByRole("button", { name: "Cambiar" })).toBeNull();
});

it("Dividir is disabled with the reason when no terminal session pairs with the chat", () => {
  render(<SessionViewSwitch session={chatS} split={splitProps({ sessions: [{ ...chatS, name: "Chat" }, term("c2", { runtime: "stream", effective_runtime: "stream" })] })} />);
  expect(splitBtn().disabled).toBe(true);
  expect(splitBtn().title).toBe("Necesita una sesión de terminal y otra de chat");
});

it("Dividir is disabled when the current session is a terminal", () => {
  const cur = { ...chatS, runtime: "pty" as const, effective_runtime: "pty" as const };
  render(<SessionViewSwitch session={cur} split={splitProps({ current: cur })} />);
  expect(splitBtn().disabled).toBe(true);
});

it("Dividir is unavailable under 900 px", () => {
  render(<SessionViewSwitch session={chatS} split={splitProps({ containerRef: wide(899) })} />);
  expect(splitBtn().disabled).toBe(true);
  expect(splitBtn().title).toBe("Dividir necesita una ventana de al menos 900 px");
});

it("Dividir is available at exactly 900 px", () => {
  render(<SessionViewSwitch session={chatS} split={splitProps({ containerRef: wide(900) })} />);
  expect(splitBtn().disabled).toBe(false);
});

it("while split, 'Junto a' lists only eligible sessions and changes the partner", () => {
  const split = splitProps({
    active: true,
    withId: "t1",
    sessions: [{ ...chatS, name: "Chat" }, term("t1"), term("t2"), term("c2", { runtime: "stream", effective_runtime: "stream", name: "Other chat" }), term("t3", { live: false, name: "Ended" })],
  });
  render(<SessionViewSwitch session={chatS} split={split} />);
  expect(splitBtn().getAttribute("aria-pressed")).toBe("true");
  const sel = screen.getByLabelText("Junto a") as HTMLSelectElement;
  expect([...sel.options].map((o) => o.textContent)).toEqual(["Term t1", "Term t2"]);
  expect(sel.value).toBe("t1");
  fireEvent.change(sel, { target: { value: "t2" } });
  expect(split.onChange).toHaveBeenCalledWith({ active: true, withId: "t2" });
});

it("leaving Dividir for Terminal turns the split off and still asks before changing the runtime", () => {
  const set = vi.spyOn(api, "setSessionRuntime").mockResolvedValue(null);
  const split = splitProps({ active: true, withId: "t1" });
  render(<SessionViewSwitch session={chatS} split={split} />);
  fireEvent.click(termBtn());
  expect(split.onChange).toHaveBeenCalledWith({ active: false, withId: "t1" });
  expect(screen.getByText("Pasar a terminal")).toBeTruthy();
  expect(set).not.toHaveBeenCalled();
});

it("leaving Dividir for Chat only turns the split off", () => {
  const split = splitProps({ active: true, withId: "t1" });
  render(<SessionViewSwitch session={chatS} split={split} />);
  fireEvent.click(chatBtn());
  expect(split.onChange).toHaveBeenCalledWith({ active: false, withId: "t1" });
  expect(screen.queryByText("Pasar a chat")).toBeNull();
});

it("without the split group there is no Dividir option (old props keep working)", () => {
  render(<SessionViewSwitch session={chatS} />);
  expect(screen.queryByRole("button", { name: "Dividir" })).toBeNull();
});

it("view mode also takes the split group", () => {
  const split = splitProps();
  render(<SessionViewSwitch mode="view" view="chat" chooseView={vi.fn()} split={split} />);
  fireEvent.click(splitBtn());
  expect(split.onChange).toHaveBeenCalledWith({ active: true, withId: "t1" });
});
