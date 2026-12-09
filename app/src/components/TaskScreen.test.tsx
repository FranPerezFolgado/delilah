// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError, DEFAULT_PROJECT_SETTINGS, type InboxItem, type Project, type Session, type SpecSummary, type Task, type TaskStatus } from "../api";
import { endedTab, OFFICE, sessionFor, sessionTab } from "../editor/session";
import { resetCommands, useCommands } from "../commands";
import { setLanguage } from "../i18n";
import { TaskScreen } from "./TaskScreen";
import { ToastHost, clearToasts } from "./ui";
import { toastsText } from "../test/toasts";

const setSavingMode = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
const dismissNotice = vi.hoisted(() => vi.fn(() => Promise.resolve(null)));
const baseStatus = vi.hoisted(() => vi.fn((): Promise<unknown> => new Promise(() => {})));
const updateBranch = vi.hoisted(() => vi.fn((): Promise<unknown> => new Promise(() => {})));
const setAutopilot = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
const updateTask = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
// A spy that returns a rejected promise reports it as unhandled: record the calls apart.
const fileApi = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
const taskPrsApi = vi.hoisted(() => vi.fn((): Promise<unknown> => new Promise(() => {})));
const openSession = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
const sessionRuntime = vi.hoisted(() => ({ calls: vi.fn(), result: (): Promise<unknown> => Promise.resolve(null) }));
const setSessionRuntime = vi.hoisted(() => (...a: unknown[]) => {
  sessionRuntime.calls(...a);
  return sessionRuntime.result();
});
vi.mock("../api", async (orig) => {
  const mod = await orig<typeof import("../api")>();
  return {
    ...mod,
    api: new Proxy({}, { get: (_, name) => (name === "setSavingMode" ? setSavingMode : name === "setAutopilot" ? setAutopilot : name === "updateTask" ? updateTask : name === "setSessionRuntime" ? setSessionRuntime : name === "openSession" ? openSession : name === "taskPrs" ? taskPrsApi : name === "file" ? fileApi : name === "dismissNotice" ? dismissNotice : name === "baseStatus" ? baseStatus : name === "updateBranch" ? updateBranch : () => new Promise(() => {})) }),
  };
});
vi.mock("./TerminalPane", () => ({ TerminalPane: () => <div data-testid="terminal" /> }));
vi.mock("./ConversationView", async () => {
  const { ToolCard } = await vi.importActual<typeof import("./ToolCard")>("./ToolCard");
  return {
    DetailSwitch: () => null,
    // A tool entry as the daemon serves it: its path relative to the workspace.
    ConversationView: (p: { onOpenFile: (path: string) => void; onOpenTerminal?: () => void; onReopen?: () => void }) => (
      <div data-testid="conversation">
        <button onClick={p.onOpenTerminal}>open-terminal-hook</button>
        {p.onReopen && <button onClick={p.onReopen}>reopen-hook</button>}
        <ToolCard
          sessionId="s1"
          onOpenFile={p.onOpenFile}
          entry={{ id: "t1", at: "", kind: "tool", tool: "Edit", tool_use_id: "tu1", summary: "a.rs", path: "src/a.rs", input: {}, result: "", is_error: false, truncated: false }}
        />
      </div>
    ),
  };
});
vi.mock("./FileTree", () => ({ FileTree: () => null }));
vi.mock("./ChangesView", () => ({ ChangesView: () => null }));
vi.mock("./TaskView", () => ({
  TaskView: (p: { asks?: unknown[]; onOpenTask?: (k: string) => void }) => (
    <div data-testid="taskview" data-asks={p.asks?.length ?? -1}>
      <button onClick={() => p.onOpenTask?.("LIBRE-7")}>open-task-view</button>
    </div>
  ),
}));
vi.mock("./ProjectView", () => ({ ProjectView: () => <div data-testid="projectview" /> }));
vi.mock("../playground/OfficeTab", () => ({
  OfficeTab: (p: { owner: string; online?: boolean; onOpenSession: (id: string) => void }) => (
    <div data-testid="office" data-owner={p.owner} data-online={String(p.online)}>
      <button onClick={() => p.onOpenSession("s9")}>open-lead</button>
    </div>
  ),
}));
vi.mock("./QuickOpen", () => ({ QuickOpen: () => null }));
vi.mock("./AskCard", () => ({
  onAskAnswered: () => () => {},
  AskCard: (p: { ask: { proposal?: { title: string } | null }; onOpenTask?: (k: string) => void }) => (
    <div data-testid="askcard" data-proposal={p.ask.proposal?.title ?? ""}>
      <button onClick={() => p.onOpenTask?.("LIBRE-9")}>open-created</button>
    </div>
  ),
}));

const task = (status: TaskStatus): Task => ({
  key: "PROJ-1",
  created_at: "2026-01-01T00:00:00Z",
  finished_at: null,
  title: "A task",
  project: "web",
  workflow: "feature",
  phase: null,
  saving_mode: false,
  handoff: null,
  title_source: "initial",
  previous_title: null,
  branch_error: null,
  status,
});
const spec: SpecSummary = { phase: "plan", dir: "specs/001-x", done: 0, total: 3, current: null };
const project: Project = { name: "web", path: "/w/web", kind: "repo", workflow: "feature", settings: DEFAULT_PROJECT_SETTINGS };

function head(t?: Task, s?: SpecSummary) {
  const { container } = render(
    <TaskScreen
      owner={t ? t.key : "@web"}
      task={t}
      spec={s}
      project={t ? undefined : project}
      sessions={[]}
      asks={[]}
      notices={[]}
      askPosition="right"
      onChanged={() => {}}
    />,
  );
  return container.querySelector(".th, .ts-head")!;
}

beforeEach(() => {
  setLanguage("es");
  setSavingMode.mockClear();
  updateTask.mockClear();
  setAutopilot.mockClear();
  setSavingMode.mockClear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("TaskScreen header", () => {
  it("uses the two-row task header: key, title and the Fase n/5 indicator, then the tabs row", () => {
    const h = head(task({ type: "running" }), spec);
    expect(h.classList.contains("th")).toBe(true);
    expect(h.textContent).toContain("PROJ-1");
    expect(h.querySelector(".th-r1 .phase-btn")!.textContent).toContain("Fase · 2/5");
    expect(h.querySelector(".th-r2 [role=tablist]")).not.toBeNull();
    expect(h.querySelector('[aria-label="Más acciones"]')).not.toBeNull();
  });

  it("keeps Autopilot and Ahorro out of the header; the chip shows only with autopilot on", () => {
    const h = head(task({ type: "running" }), spec);
    expect(h.querySelector(".apc")).toBeNull();
    expect(h.querySelector(".apchip")).toBeNull();
    cleanup();
    const on = head({ ...task({ type: "running" }), phase: "plan", autopilot: { state: "running", since: "2026-10-21T10:00:00Z" } }, spec);
    expect(on.querySelector(".th-r1 .apchip")!.textContent).toBe("Autopiloto · 2/4");
    expect(on.querySelector(".apc")).toBeNull();
  });

  it("shows the phase indicator on a queued and a done task too", () => {
    expect(head(task({ type: "queued" }), spec).querySelector(".phase-btn")).not.toBeNull();
    cleanup();
    expect(head(task({ type: "done" }), spec).querySelector(".phase-btn")).not.toBeNull();
  });

  it("has no experimental chat-mode pill", () => {
    expect(head({ ...task({ type: "running" }), chat_mode: true }).textContent).not.toContain("experimental");
  });

  it("uses a project header on the project screen", () => {
    const h = head();
    expect(h.classList.contains("ts-head")).toBe(true);
    expect(h.textContent).toContain("web");
    expect(h.querySelector(".phase-btn")).toBeNull();
  });
});

describe("TaskScreen tabs", () => {
  const sess = (id: string, over: Partial<Session> = {}): Session => ({
    effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id, task: "PROJ-1", kind: "claude", label: id, primary: false, closed: false, live: true, read_only: false, conversation: false, state: "working", step: null, ...over,
  });
  const taskScreen = (sessions: Session[], t = task({ type: "running" }), extra: Partial<React.ComponentProps<typeof TaskScreen>> = {}) =>
    render(<TaskScreen owner="PROJ-1" task={t} sessions={sessions} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} {...extra} />);
  const labels = () => screen.getAllByRole("tab").map((x) => x.textContent);

  beforeEach(() => {
    openSession.mockClear();
    localStorage.clear();
    sessionFor("PROJ-1").active = "\0overview";
    sessionFor("PROJ-1").changesOpen = false;
  });

  it("shows the header PR chip of the live PR, not of a replaced one", async () => {
    const mk = (id: number, n: number, over = {}) => ({ id, number: n, repo: ".", snapshot: { state: "open", draft: false, checks: [], ci: "none", review_comments: [], merge_methods: [], title: "t", head: "h", base: "main", review_decision: null, comments: 0 }, ...over });
    taskPrsApi.mockResolvedValue({ account: null, problem: null, prs: [mk(1, 41, { replaced_by: 2 }), mk(2, 42)] });
    const { container } = taskScreen([sess("a", { primary: true })], task({ type: "done" }));
    await waitFor(() => expect(container.textContent).toContain("#42"));
    expect(container.textContent).not.toContain("#41");
    taskPrsApi.mockImplementation(() => new Promise(() => {}));
  });

  it("lists Tarea, the primary as Claude principal and the other sessions", () => {
    taskScreen([sess("a", { primary: true }), sess("b", { label: "Review" })]);
    expect(labels()).toEqual(["Tarea", "Claude principal", "Review", "PR"]);
  });

  it.each([["implement", "Implementación"], ["review", "Revisión"], ["plan", "Spec y plan"]])("names the primary tab after its phase (%s)", (step, name) => {
    taskScreen([sess("a", { primary: true, step: step as Session["step"], label: `${name}: Mi tarea` })]);
    expect(labels()).toEqual(["Tarea", name, "PR"]);
  });

  it("keeps the stored label as the phase tab tooltip and does not allow closing it", () => {
    taskScreen([sess("a", { primary: true, step: "implement", label: "Implementación: Mi tarea" })]);
    expect(screen.getAllByRole("tab")[1].getAttribute("title")).toBe("Implementación: Mi tarea");
    expect(screen.queryByRole("button", { name: "Cerrar Implementación" })).toBeNull();
  });

  it("keeps earlier live phase sessions under their phase name, in order, and closable", () => {
    taskScreen([sess("old", { step: "implement" }), sess("new", { primary: true, step: "review" })]);
    expect(labels()).toEqual(["Tarea", "Implementación", "Revisión", "PR"]);
    expect(screen.queryByRole("button", { name: "Cerrar Implementación" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Cerrar Revisión" })).toBeNull();
  });

  it("gives a finished session no tab: only live sessions have one", () => {
    taskScreen([sess("old", { step: "implement", live: false }), sess("new", { primary: true, step: "review" })]);
    expect(labels()).toEqual(["Tarea", "Revisión", "PR"]);
  });

  it("opens a finished session read-only from the phase popover, with Reabrir fase", () => {
    taskScreen([sess("old", { step: "implement", live: false }), sess("new", { primary: true, step: "review" })]);
    fireEvent.click(document.querySelector(".phase-btn")!);
    fireEvent.click(screen.getAllByRole("button", { name: /Ver sesión/ })[0]);
    expect(labels()).toEqual(["Tarea", "Revisión", "Implementación", "PR"]);
    expect(screen.getByText("Sesión terminada: solo lectura")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reabrir fase" })).not.toBeNull();
    expect(document.querySelector(".ttab.ended")).not.toBeNull();
  });

  it("a persisted office tab falls back to the Tarea tab", () => {
    sessionFor("PROJ-1").active = OFFICE;
    taskScreen([sess("a", { primary: true })]);
    expect(screen.queryByTestId("office")).toBeNull();
    expect(screen.getByTestId("taskview")).not.toBeNull();
    expect(screen.getAllByRole("tab")[0].getAttribute("aria-selected")).toBe("true");
  });

  it("names a live earlier phase session after its phase when asking to close it", () => {
    taskScreen([sess("old", { step: "implement", label: "Implementación: Mi tarea" }), sess("new", { primary: true, step: "review" })]);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar Implementación" }));
    expect(screen.getByText(/Cerrar «Implementación» detiene ese Claude/)).not.toBeNull();
  });

  it("keeps the own label of an extra Claude session with no step", () => {
    taskScreen([sess("a", { primary: true, step: "review" }), sess("b", { label: "Review", step: null })]);
    expect(labels()).toEqual(["Tarea", "Revisión", "Review", "PR"]);
  });

  it("orders the tabs Tarea, sessions, files, Cambios, PR", () => {
    sessionFor("PROJ-1").changesOpen = true;
    sessionFor("PROJ-1").tabs = [{ path: "src/a.rs", dirty: false } as never];
    taskScreen([sess("a", { primary: true })]);
    expect(labels().map((l) => l?.replace(/\d+$/, ""))).toEqual(["Tarea", "Claude principal", "RSa.rs", "Cambios", "PR"]);
    sessionFor("PROJ-1").tabs = [];
  });

  it("only non-primary sessions can be closed", () => {
    taskScreen([sess("a", { primary: true }), sess("b", { label: "Review" })]);
    expect(screen.queryByRole("button", { name: "Cerrar Claude principal" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cerrar Review" })).not.toBeNull();
  });

  it("starts a terminal from the + Sesión menu, and has no + Claude / + Terminal buttons", () => {
    taskScreen([sess("a", { primary: true })]);
    expect(screen.queryByText("+ Claude")).toBeNull();
    expect(screen.queryByText("+ Terminal")).toBeNull();
    fireEvent.click(screen.getByText("+ Sesión"));
    fireEvent.click(screen.getByRole("menuitem", { name: /Terminal/ }));
    expect(openSession).toHaveBeenCalledWith("PROJ-1", expect.objectContaining({ kind: "shell" }));
  });

  it("passes the asks and onOpenTask to the Tarea tab", () => {
    const onOpenTask = vi.fn();
    const ask = { kind: "question", task: "PROJ-1", title: "", session: null, text: null, since: null, ask: { id: "a", questions: [] } } as unknown as InboxItem;
    const r = taskScreen([sess("a", { primary: true })], undefined, { asks: [ask], onOpenTask });
    expect(r.getByTestId("taskview").getAttribute("data-asks")).toBe("1");
    fireEvent.click(r.getByText("open-task-view"));
    expect(onOpenTask).toHaveBeenCalledWith("LIBRE-7");
  });

  it("hides the file tree while the Cambios tab shows and brings it back on the others", () => {
    const s = sessionFor("PROJ-1");
    const r = taskScreen([sess("a", { primary: true })]);
    expect(r.container.querySelector(".tpanel")).not.toBeNull();
    cleanup();
    s.changesOpen = true;
    s.active = "\0changes";
    const c = taskScreen([sess("a", { primary: true })]);
    expect(c.container.querySelector(".tpanel")).toBeNull();
    expect(labels().some((l) => l?.startsWith("Cambios"))).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "Tarea" }));
    expect(c.container.querySelector(".tpanel")).not.toBeNull();
  });

  it("shows the Proyecto tab with the project view on the project screen", () => {
    const r = render(<TaskScreen owner="@web" project={project} sessions={[]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} />);
    expect(screen.getAllByRole("tab")[0].textContent).toBe("Proyecto");
    expect(r.queryByTestId("projectview")).not.toBeNull();
  });

  it("keeps a single inline style (the tree width)", () => {
    const r = taskScreen([sess("a", { primary: true })]);
    expect([...r.container.querySelectorAll("[style]")].filter((e) => !e.closest(".ehost")).map((e) => e.className)).toEqual(["tscreen with-tree"]);
  });
});

describe("TaskScreen conversation sessions", () => {
  const conv: Session = {
    effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id: "s1",
    task: "@web",
    kind: "claude",
    label: "Idea",
    primary: false,
    closed: false,
    live: true,
    read_only: false,
    step: null,
    state: "waiting",
    conversation: true,
  };
  const open = (s: Session) => {
    sessionFor("@web").active = sessionTab(s.id);
    return render(
      <TaskScreen owner="@web" project={project} sessions={[s]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} onConvert={() => {}} />,
    );
  };

  it("shows the conversation view, not the terminal, with no convert bar", () => {
    const { queryByTestId, container } = open(conv);
    expect(queryByTestId("conversation")).not.toBeNull();
    expect(queryByTestId("terminal")).toBeNull();
    expect(container.querySelector(".tterm .ebar")).toBeNull();
  });

  it("opens the file of a tool entry in the editor with its workspace-relative path", () => {
    const { container, getByText } = open(conv);
    fireEvent.click(container.querySelector(".tool-head")!);
    fireEvent.click(getByText("Abrir en el editor"));
    expect(fileApi).toHaveBeenCalledWith("@web", "src/a.rs");
  });

  const term = { ...conv, conversation: false };
  const chatBtn = (r: ReturnType<typeof render>) => r.getByRole("button", { name: /^Chat/ });
  const termBtn = (r: ReturnType<typeof render>) => r.getByRole("button", { name: /^Terminal$/ });

  it("a project session flips between terminal and chat with the view-only switch", () => {
    sessionRuntime.calls.mockClear();
    updateTask.mockClear();
    const r = open(term);
    expect(r.container.querySelector(".svs")).not.toBeNull();
    expect(termBtn(r).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chatBtn(r));
    expect(r.queryByTestId("conversation")).not.toBeNull();
    expect(r.queryByTestId("terminal")).toBeNull();
    fireEvent.click(termBtn(r));
    expect(r.queryByTestId("terminal")).not.toBeNull();
    expect(r.queryByTestId("conversation")).toBeNull();
    expect(sessionRuntime.calls).not.toHaveBeenCalled();
    expect(updateTask).not.toHaveBeenCalled();
    expect(r.queryByRole("button", { name: "Cambiar" })).toBeNull();
  });

  it("the project switch stays enabled while the session is working", () => {
    const r = open({ ...term, state: "working" });
    expect((chatBtn(r) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(chatBtn(r));
    expect(r.queryByTestId("conversation")).not.toBeNull();
  });

  it("each project session keeps its own view", () => {
    const a = { ...term, id: "s1", label: "Alpha" };
    const b = { ...term, id: "s2", label: "Beta" };
    sessionFor("@web").active = sessionTab("s1");
    const r = render(
      <TaskScreen owner="@web" project={project} sessions={[a, b]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} onConvert={() => {}} />,
    );
    fireEvent.click(chatBtn(r));
    expect(r.queryByTestId("conversation")).not.toBeNull();
    fireEvent.click(r.getByText("Beta"));
    expect(termBtn(r).getAttribute("aria-pressed")).toBe("true");
    expect(r.queryByTestId("terminal")).not.toBeNull();
    fireEvent.click(r.getByText("Alpha"));
    expect(chatBtn(r).getAttribute("aria-pressed")).toBe("true");
    expect(r.queryByTestId("conversation")).not.toBeNull();
  });

  it("the chat's own open-terminal button leaves Terminal pressed", () => {
    const r = open(term);
    fireEvent.click(chatBtn(r));
    fireEvent.click(r.getByText("open-terminal-hook"));
    expect(r.queryByTestId("terminal")).not.toBeNull();
    expect(termBtn(r).getAttribute("aria-pressed")).toBe("true");
  });

  it("an idea conversation opens in chat and offers the view-only switch", () => {
    sessionRuntime.calls.mockClear();
    updateTask.mockClear();
    const r = open(conv);
    expect(r.queryByTestId("conversation")).not.toBeNull();
    expect(chatBtn(r).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(termBtn(r));
    expect(r.queryByTestId("terminal")).not.toBeNull();
    expect(sessionRuntime.calls).not.toHaveBeenCalled();
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("opens a project session in the terminal", () => {
    const { queryByTestId } = open({ ...conv, conversation: false });
    expect(queryByTestId("terminal")).not.toBeNull();
    expect(queryByTestId("conversation")).toBeNull();
  });

  it("opens a read-only project session in the terminal", () => {
    const { queryByTestId } = open({ ...conv, conversation: false, read_only: true });
    expect(queryByTestId("terminal")).not.toBeNull();
    expect(queryByTestId("conversation")).toBeNull();
  });

  it("opens a project session that is not live in the terminal, with the reopen bar", () => {
    const { queryByTestId, getByText } = open({ ...conv, conversation: false, live: false });
    expect(queryByTestId("terminal")).not.toBeNull();
    expect(queryByTestId("conversation")).toBeNull();
    expect(getByText("Reabrir")).toBeTruthy();
  });

  it("always shows the terminal for a shell session, without the switch", () => {
    const { queryByTestId, queryByRole } = open({ ...conv, kind: "shell", conversation: false });
    expect(queryByTestId("terminal")).not.toBeNull();
    expect(queryByTestId("conversation")).toBeNull();
    expect(queryByRole("button", { name: /^Chat/ })).toBeNull();
  });

  const inTask = (s: Session, view?: "chat" | "terminal") => {
    sessionFor("PROJ-1").active = sessionTab(s.id);
    return render(
      <TaskScreen owner="PROJ-1" task={{ ...task({ type: "running" }), view }} sessions={[{ ...s, task: "PROJ-1", conversation: false }]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} />,
    );
  };

  it("shows a task session in the view of its runtime", () => {
    const a = inTask({ ...conv, runtime: "stream" }, "terminal");
    expect(a.queryByTestId("conversation")).not.toBeNull();
    cleanup();
    const b = inTask({ ...conv, runtime: "pty" }, "chat");
    expect(b.queryByTestId("terminal")).not.toBeNull();
    expect(b.queryByTestId("conversation")).toBeNull();
    fireEvent.click(b.getByRole("button", { name: /^Chat/ }));
    expect(b.getByText("Pasar a chat")).toBeTruthy();
    expect(b.queryByTestId("terminal")).not.toBeNull();
  });

  it("on a task Claude session the switch opens the runtime confirm dialog", () => {
    const r = inTask({ ...conv, runtime: "pty" }, "terminal");
    fireEvent.click(r.getByRole("button", { name: /^Chat/ }));
    expect(r.getByText("Pasar a chat")).toBeTruthy();
  });

  it("Terminal on a stream task session asks to confirm instead of showing a terminal it has not", () => {
    const r = inTask({ ...conv, runtime: "stream" });
    fireEvent.click(r.getByRole("button", { name: /^Terminal$/ }));
    expect(r.queryByText("Pasar a terminal")).not.toBeNull();
    expect(r.queryByTestId("terminal")).toBeNull();
    expect(r.queryByTestId("conversation")).not.toBeNull();
  });

  it("disables the switch with the reason while the session is mid-turn", () => {
    const r = inTask({ ...conv, runtime: "pty", state: "working" });
    const chat = r.getByRole("button", { name: /^Chat/ }) as HTMLButtonElement;
    expect(chat.disabled).toBe(true);
    expect(chat.title).toBe("Espera a que termine el turno");
  });

  const pendingAsk = {
    kind: "question",
    task: "@web",
    title: "",
    session: { id: "s1", label: "Idea", primary: false, live: true },
    text: null,
    since: null,
    ask: { id: "a1", questions: [] },
  } as unknown as InboxItem;
  const openWithAsk = (s: Session, ask: InboxItem = pendingAsk, onOpenTask?: (k: string) => void) => {
    sessionFor("@web").active = sessionTab(s.id);
    return render(
      <TaskScreen owner="@web" project={project} sessions={[s]} asks={[ask]} notices={[]} askPosition="right" onChanged={() => {}} onConvert={() => {}} onOpenTask={onOpenTask} />,
    );
  };

  it("has no ask-bar in conversation mode, but keeps it for a terminal session", () => {
    expect(openWithAsk(conv).container.querySelector(".ask-bar")).toBeNull();
    cleanup();
    expect(openWithAsk({ ...conv, kind: "shell", conversation: false }).container.querySelector(".ask-bar")).not.toBeNull();
  });

  it("shows a proposal ask beside the terminal and opens the created task", () => {
    const proposal = {
      ...pendingAsk,
      ask: { id: "a2", questions: [], proposal: { title: "Nueva", brief: "b" } },
    } as unknown as InboxItem;
    const onOpenTask = vi.fn();
    const { getByTestId, getByText, queryByTestId } = openWithAsk({ ...conv, kind: "shell", conversation: false }, proposal, onOpenTask);
    expect(queryByTestId("terminal")).not.toBeNull();
    expect(getByTestId("askcard").getAttribute("data-proposal")).toBe("Nueva");
    fireEvent.click(getByText("open-created"));
    expect(onOpenTask).toHaveBeenCalledWith("LIBRE-9");
  });
});

describe("TaskScreen saving mode", () => {
  const saving = (status: TaskStatus, on = true) => {
    const { container } = render(
      <TaskScreen
        owner="PROJ-1"
        task={{ ...task(status), saving_mode: on }}
        sessions={[{ id: "w", task: "PROJ-1", kind: "claude", label: "w", primary: true, closed: false, live: true, read_only: false, conversation: false, state: "working", step: null, effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null } as Session]}
        asks={[]}
        notices={[]}
        askPosition="right"
        onChanged={() => {}}
      />,
    );
    return container;
  };
  const ahorro = () => screen.getByRole("button", { name: "Ahorro" });

  it("shows the toggle on and the chain with saving mode, with no pill", () => {
    const c = saving({ type: "running" });
    expect(ahorro().getAttribute("aria-pressed")).toBe("true");
    // The chain lives in the phase popover now.
    fireEvent.click(c.querySelector(".phase-btn")!);
    expect(c.querySelector(".chain")).not.toBeNull();
    expect(c.querySelector(".saving-pill")).toBeNull();
  });

  it("shows the toggle off and no chain without it", () => {
    const c = saving({ type: "running" }, false);
    expect(ahorro().getAttribute("aria-pressed")).toBe("false");
    expect(c.querySelector(".chain")).toBeNull();
  });

  it("offers no toggles on a done task", () => {
    saving({ type: "done" }, false);
    expect(screen.queryByRole("button", { name: "Ahorro" })).toBeNull();
  });

  it("turns saving mode off and on", () => {
    saving({ type: "running" });
    fireEvent.click(ahorro());
    expect(setSavingMode).toHaveBeenCalledWith("PROJ-1", false);
    cleanup();
    saving({ type: "running" }, false);
    fireEvent.click(ahorro());
    expect(setSavingMode).toHaveBeenLastCalledWith("PROJ-1", true);
  });
});

describe("TaskScreen autopilot control", () => {
  const withAp = (over: Partial<Task>) =>
    render(
      <TaskScreen
        owner="PROJ-1"
        task={{ ...task({ type: "running" }), ...over }}
        sessions={[{ id: "w", task: "PROJ-1", kind: "claude", label: "w", primary: true, closed: false, live: true, read_only: false, conversation: false, state: "working", step: null, effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null } as Session]}
        asks={[]}
        notices={[]}
        askPosition="right"
        onChanged={() => {}}
      />,
    );
  const since = "2026-10-21T10:00:00Z";

  it("turns it on after confirming", () => {
    withAp({});
    fireEvent.click(screen.getByRole("button", { name: "Autopiloto" }));
    expect(setAutopilot).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Activar" }));
    expect(setAutopilot).toHaveBeenCalledWith("PROJ-1", "on");
  });

  it("turns it off while running, and resumes a paused one", () => {
    withAp({ saving_mode: true, autopilot: { state: "running", since } });
    fireEvent.click(screen.getByRole("button", { name: "Autopiloto" }));
    expect(setAutopilot).toHaveBeenCalledWith("PROJ-1", "off");
    cleanup();
    withAp({ saving_mode: true, autopilot: { state: "paused", since } });
    fireEvent.click(screen.getByRole("button", { name: /en pausa · Reanudar/ }));
    expect(setAutopilot).toHaveBeenLastCalledWith("PROJ-1", "resume");
  });

  it("has no autopilot controls on a done task", () => {
    withAp({ status: { type: "done" } });
    expect(screen.queryByRole("button", { name: "Autopiloto" })).toBeNull();
  });
});

describe("TaskScreen follows the primary session", () => {
  const sess = (id: string, primary: boolean, step: Session["step"] = "plan"): Session => ({
    effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id,
    task: "PROJ-1",
    kind: "claude",
    label: id,
    primary,
    closed: false,
    live: true,
    read_only: false,
    conversation: false,
    state: "working",
    step,
  });
  const screenOf = (owner: string, sessions: Session[]) => (
    <TaskScreen
      owner={owner}
      task={{ ...task({ type: "running" }), key: owner, saving_mode: true }}
      sessions={sessions}
      asks={[]}
      notices={[]}
      askPosition="right"
      onChanged={() => {}}
    />
  );
  const selected = () => screen.getAllByRole("tab").find((x) => x.getAttribute("aria-selected") === "true")?.textContent;

  it("selects the new primary's tab after a handoff", () => {
    const { rerender } = render(screenOf("PROJ-1", [sess("a", true)]));
    expect(selected()).toBe("Tarea");
    rerender(screenOf("PROJ-1", [sess("a", false), sess("b", true, "implement")]));
    expect(selected()).toBe("Implementación");
  });

  it("does not steal the tab when the screen switches to another task", () => {
    const { rerender } = render(screenOf("PROJ-1", [sess("a", true)]));
    rerender(screenOf("PROJ-2", [sess("c", true)]));
    expect(selected()).toBe("Tarea");
  });
});

describe("TaskScreen base-stale banner", () => {
  afterEach(() => clearToasts());

  const stale: InboxItem = {
    id: "item-1", kind: "base-stale",
    task: "PROJ-1",
    title: "A task",
    session: null,
    text: "No se pudo actualizar r (sin red); se usó main",
    since: null,
    notice: 9,
  };
  const screenWith = (notices: InboxItem[], onChanged = () => {}) =>
    render(
      <>
        <TaskScreen owner="PROJ-1" task={task({ type: "running" })} sessions={[]} asks={[]} notices={notices} askPosition="right" onChanged={onChanged} />
        <ToastHost />
      </>,
    );

  it("shows the notice text and dismisses it with the shared X, with no Descartar button", async () => {
    dismissNotice.mockClear();
    const onChanged = vi.fn();
    const { getByText, getByRole, queryByText } = screenWith([stale], onChanged);
    expect(getByText("No se pudo actualizar r (sin red); se usó main")).toBeTruthy();
    expect(queryByText("Descartar")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(dismissNotice).toHaveBeenCalledWith(9);
  });

  it("keeps Actualizar rama next to the X when the base moved", async () => {
    baseStatus.mockResolvedValueOnce({ base: "origin/main", behind_by: 2 });
    const { findByText, getByRole, container } = screenWith([stale]);
    await findByText("main avanzó 2 commits");
    expect(getByRole("button", { name: "Actualizar rama" })).toBeTruthy();
    expect(container.querySelectorAll(".base-stale .ntc-x").length).toBe(1);
  });

  it("hides a notice without an id locally, with no API call", () => {
    dismissNotice.mockClear();
    const local = { ...stale, notice: null } as unknown as InboxItem;
    const { getByRole, container } = screenWith([local]);
    fireEvent.click(getByRole("button", { name: "Cerrar" }));
    expect(container.querySelector(".base-stale")).toBeNull();
    expect(dismissNotice).not.toHaveBeenCalled();
  });

  it("keeps Actualizar rama on the first visible bar when the first id-less notice is hidden", async () => {
    baseStatus.mockResolvedValueOnce({ base: "origin/main", behind_by: 2 });
    const a = { ...stale, notice: null, text: "primero" } as unknown as InboxItem;
    const b = { ...stale, notice: null, text: "segundo" } as unknown as InboxItem;
    const { findByText, getAllByRole, getByRole, queryByText } = screenWith([a, b]);
    await findByText("main avanzó 2 commits");
    fireEvent.click(getAllByRole("button", { name: "Cerrar" })[0]);
    expect(queryByText("primero")).toBeNull();
    expect(getByRole("button", { name: "Actualizar rama" })).toBeTruthy();
  });

  it("says how far the base moved and merges it in, with the result as a toast", async () => {
    baseStatus.mockResolvedValueOnce({ base: "origin/main", behind_by: 3 });
    updateBranch.mockResolvedValueOnce({ base: "origin/main", merged: 3 });
    const onChanged = vi.fn();
    const { getByText, findByText } = screenWith([stale], onChanged);
    await findByText("main avanzó 3 commits");
    fireEvent.click(getByText("Actualizar rama"));
    await waitFor(() => expect(updateBranch).toHaveBeenCalledWith("PROJ-1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() => expect(toastsText()).toContain("Rama actualizada: 3 commits de main integrados"));
  });

  it("shows the daemon's refusal as an error toast", async () => {
    baseStatus.mockResolvedValueOnce({ base: "origin/main", behind_by: 1 });
    updateBranch.mockRejectedValueOnce(new ApiError("la rama tiene cambios sin guardar", 409, false, "workspace-dirty"));
    const { getByText, findByText } = screenWith([stale]);
    await findByText("main avanzó 1 commit");
    fireEvent.click(getByText("Actualizar rama"));
    await waitFor(() => expect(toastsText()).toContain("la rama tiene cambios sin guardar"));
  });

  it("offers no update when the base has not moved", async () => {
    baseStatus.mockResolvedValueOnce({ base: "origin/main", behind_by: 0 });
    const { queryByText } = screenWith([stale]);
    await waitFor(() => expect(baseStatus).toHaveBeenCalled());
    expect(queryByText("Actualizar rama")).toBeNull();
  });

  it("has no banner without notices", () => {
    const { container } = screenWith([]);
    expect(container.querySelector(".base-stale")).toBeNull();
  });
});

describe("TaskScreen done date", () => {
  it("the header of a done task shows the task's finished_at, with no events call", () => {
    const h = head({ ...task({ type: "done" }), finished_at: "2020-01-01T00:00:00Z" });
    expect(h.querySelector(".th-when")!.textContent).not.toBe("");
  });
});

describe("TaskScreen editable title", () => {
  const edit = (t: Task) => {
    const h = head(t);
    fireEvent.click(h.querySelector("h1")!);
    return screen.getByLabelText("Título de la tarea") as HTMLInputElement;
  };

  it("saves the new title with Enter", () => {
    const input = edit(task({ type: "running" }));
    fireEvent.change(input, { target: { value: "Better name" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(updateTask).toHaveBeenCalledWith("PROJ-1", { title: "Better name" });
  });

  it("cancels with Escape", () => {
    const input = edit(task({ type: "running" }));
    fireEvent.change(input, { target: { value: "Other" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(updateTask).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Título de la tarea")).toBeNull();
    expect(document.querySelector("h1")!.textContent).toBe("A task");
  });

  it("refuses an empty title", () => {
    const input = edit(task({ type: "running" }));
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("offers to restore the previous title", () => {
    const h = head({ ...task({ type: "running" }), title_source: "spec", previous_title: "Old name" });
    expect(h.textContent).toContain("Antes: Old name");
    fireEvent.click(screen.getByText("Restaurar"));
    expect(updateTask).toHaveBeenCalledWith("PROJ-1", { title: "Old name" });
  });

  it("shows no restore without a previous title", () => {
    const h = head(task({ type: "running" }));
    expect(h.textContent).not.toContain("Antes:");
    expect(screen.queryByText("Restaurar")).toBeNull();
  });
});

describe("TaskScreen runtime switch", () => {
  const stream: Session = { effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id: "s1", task: "PROJ-1", kind: "claude", label: "Main", primary: true, closed: false, live: true, read_only: false, step: null, state: "waiting", conversation: false, runtime: "stream" };
  const screen1 = (t: Task, s: Session) => (
    <TaskScreen owner="PROJ-1" task={t} sessions={[s]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} />
  );
  const chatTask = { ...task({ type: "running" }), chat_mode: true };

  beforeEach(() => {
    sessionRuntime.calls.mockClear();
    sessionRuntime.result = () => Promise.resolve(null);
    sessionFor("PROJ-1").active = sessionTab("s1");
  });

  it("has no Probar modo chat button: the switch lives in the header", () => {
    const r = render(screen1(task({ type: "running" }), { ...stream, runtime: "pty" }));
    expect(r.queryByRole("button", { name: /Probar modo chat/ })).toBeNull();
    expect(r.container.querySelector(".th .svs")).not.toBeNull();
    expect(r.container.querySelector(".etabs .svs")).toBeNull();
  });

  it("is left out of the Tarea tab", () => {
    sessionFor("PROJ-1").active = "\0overview";
    const r = render(screen1(chatTask, stream));
    expect(r.container.querySelector(".svs")).toBeNull();
  });

  it("Terminal on a chat-mode session confirms, changes the session's runtime and shows the terminal", async () => {
    const r = render(screen1(chatTask, stream));
    fireEvent.click(r.getByRole("button", { name: /^Terminal$/ }));
    expect(sessionRuntime.calls).not.toHaveBeenCalled();
    fireEvent.click(r.getByRole("button", { name: "Cambiar" }));
    expect(sessionRuntime.calls).toHaveBeenCalledWith("s1", "terminal");
    await waitFor(() => expect(r.queryByText("Pasar a terminal")).toBeNull());
    r.rerender(screen1({ ...chatTask, chat_mode: false }, { ...stream, runtime: "pty" }));
    // The terminal is what shows, not the chat the session no longer has.
    expect(r.getByRole("button", { name: /^Terminal$/ }).getAttribute("aria-pressed")).toBe("true");
    expect(r.getByRole("button", { name: /^Chat/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("Chat on a chat-mode session does not switch anything", () => {
    const r = render(screen1(chatTask, stream));
    fireEvent.click(r.getByRole("button", { name: /^Chat/ }));
    expect(sessionRuntime.calls).not.toHaveBeenCalled();
  });

  it("Chat on a terminal session confirms and switches the runtime to chat", () => {
    const r = render(screen1(task({ type: "running" }), { ...stream, runtime: "pty" }));
    fireEvent.click(r.getByRole("button", { name: /^Chat/ }));
    expect(sessionRuntime.calls).not.toHaveBeenCalled();
    fireEvent.click(r.getByRole("button", { name: "Cambiar" }));
    expect(sessionRuntime.calls).toHaveBeenCalledWith("s1", "chat");
  });

  it("shows a refused switch in Spanish, never the daemon's English", async () => {
    sessionRuntime.result = () => Promise.reject(new ApiError("wait for the turn to end or press Detener", 409));
    const r = render(screen1(chatTask, stream));
    fireEvent.click(r.getByRole("button", { name: /^Terminal$/ }));
    fireEvent.click(r.getByRole("button", { name: "Cambiar" }));
    const alert = await r.findByRole("alert");
    expect(alert.textContent).toContain("Espera a que termine el turno");
    expect(alert.textContent).not.toContain("wait for the turn");
  });

  it("clears the refusal bar after a later successful switch", async () => {
    sessionRuntime.result = () => Promise.reject(new ApiError("wait for the turn to end or press Detener", 409));
    const r = render(screen1(chatTask, stream));
    fireEvent.click(r.getByRole("button", { name: /^Terminal$/ }));
    fireEvent.click(r.getByRole("button", { name: "Cambiar" }));
    await r.findByRole("alert");
    sessionRuntime.result = () => Promise.resolve(null);
    fireEvent.click(r.getByRole("button", { name: /^Terminal$/ }));
    fireEvent.click(r.getByRole("button", { name: "Cambiar" }));
    await waitFor(() => expect(r.queryByRole("alert")).toBeNull());
  });

  it("clears the bar when the tab changes", async () => {
    sessionRuntime.result = () => Promise.reject(new ApiError("wait for the turn to end or press Detener", 409));
    const r = render(screen1(chatTask, stream));
    fireEvent.click(r.getByRole("button", { name: /^Terminal$/ }));
    fireEvent.click(r.getByRole("button", { name: "Cambiar" }));
    await r.findByRole("alert");
    fireEvent.click(r.getByRole("tab", { name: "Tarea" }));
    await waitFor(() => expect(r.queryByRole("alert")).toBeNull());
  });
});

describe("TaskScreen at 1280 (tree hidden below 1300)", () => {
  const narrow = (rail: boolean) =>
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: rail && q.includes("1299"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  const screenFor = () =>
    render(<TaskScreen owner="@web" project={project} sessions={[]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} />);
  afterEach(() => vi.unstubAllGlobals());

  it("hides the file tree below the rail breakpoint", () => {
    narrow(true);
    expect(screenFor().container.querySelector(".tscreen")!.className).not.toContain("with-tree");
  });

  it("lets the user open it with the toggle", () => {
    narrow(true);
    const r = screenFor();
    act(() => {
      window.dispatchEvent(new Event("delilah:toggle-tree"));
    });
    expect(r.container.querySelector(".tscreen")!.className).toContain("with-tree");
  });

  it("leaves focus on the tree toggle when the tree hides with the resizer focused", () => {
    narrow(false);
    const r = screenFor();
    const handle = r.container.querySelector<HTMLElement>('[role="separator"]')!;
    handle.focus();
    expect(document.activeElement).toBe(handle);
    act(() => {
      window.dispatchEvent(new Event("delilah:toggle-tree"));
    });
    expect(r.container.querySelector(".tscreen")!.className).not.toContain("with-tree");
    expect(document.activeElement).toBe(r.getByRole("button", { name: "Árbol de archivos" }));
  });

  it("shows the tree on a wide window", () => {
    narrow(false);
    expect(screenFor().container.querySelector(".tscreen")!.className).toContain("with-tree");
  });
});

describe("TaskScreen Oficina view", () => {
  const mount = (over: Partial<React.ComponentProps<typeof TaskScreen>> = {}) =>
    render(<TaskScreen owner="PROJ-1" task={task({ type: "running" })} sessions={[]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} {...over} />);
  beforeEach(() => {
    localStorage.clear();
    sessionFor("PROJ-1").active = "\0overview";
    sessionFor("PROJ-1").tabs = [];
  });

  it("is not a tab", () => {
    mount();
    expect(screen.getAllByRole("tab").map((x) => x.textContent)).toEqual(["Tarea"]);
  });

  it("opens from ⋯ → Oficina de la tarea as a full view with Volver a la tarea", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Oficina de la tarea" }));
    expect(screen.getByTestId("office").dataset.owner).toBe("PROJ-1");
    fireEvent.click(screen.getByRole("button", { name: "Volver a la tarea" }));
    expect(screen.queryByTestId("office")).toBeNull();
    expect(screen.getByTestId("taskview")).not.toBeNull();
  });

  it("opens when the app's floor asks for it, and hands the app's connection state to it", () => {
    const shown = vi.fn();
    mount({ openOffice: true, onOfficeShown: shown, online: false });
    expect(screen.getByTestId("office").dataset.online).toBe("false");
    expect(shown).toHaveBeenCalled();
  });

  it("a character click opens that session's tab", () => {
    const s = { id: "s9", task: "PROJ-1", kind: "claude", label: "lead", primary: true, closed: false, live: true, read_only: false, conversation: false, state: "working", step: null, effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null } as Session;
    mount({ openOffice: true, sessions: [s] });
    fireEvent.click(screen.getByText("open-lead"));
    expect(screen.queryByTestId("office")).toBeNull();
    expect(screen.getByTestId("terminal")).not.toBeNull();
  });
});

describe("TaskScreen parent tasks", () => {
  const open = (t: Task) => {
    sessionFor(t.key).active = "\0overview";
    return render(<TaskScreen owner={t.key} task={t} sessions={[]} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} />);
  };

  it("lists the subtasks of a parent task on the Tarea tab and shows the progress in the header", () => {
    open({ ...task({ type: "running" }), kind: "parent_task", subtask_progress: { merged: 0, counted: 0, dropped: 0, ready: false } });
    expect(document.querySelector(".subtasks")).not.toBeNull();
    expect(document.querySelector(".th-progress")).not.toBeNull();
  });

  it("shows no subtask list on a normal task", () => {
    open(task({ type: "running" }));
    expect(document.querySelector(".subtasks")).toBeNull();
  });
});

describe("TaskScreen parent task and subtask layout", () => {
  const open = (t: Task, sessions: Session[] = [], extra: Partial<React.ComponentProps<typeof TaskScreen>> = {}) =>
    render(<TaskScreen owner={t.key} task={t} sessions={sessions} asks={[]} notices={[]} askPosition="right" onChanged={() => {}} {...extra} />);
  const parent = (over: Partial<Task> = {}): Task => ({ ...task({ type: "running" }), kind: "parent_task", branch: "parent/PROJ-1", subtask_progress: { merged: 0, counted: 1, dropped: 0, ready: false }, ...over });
  const sess = (id: string, over: Partial<Session> = {}): Session => ({
    effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id, task: "PROJ-1", kind: "claude", label: id, primary: false, closed: false, live: true, read_only: false, conversation: false, state: "waiting", step: null, ...over,
  });
  const labels = () => screen.getAllByRole("tab").map((x) => x.textContent);

  beforeEach(() => {
    openSession.mockClear();
    const s = sessionFor("PROJ-1");
    s.active = "\0overview";
    s.changesOpen = false;
    s.tabs = [];
  });
  afterEach(() => taskPrsApi.mockImplementation(() => new Promise(() => {})));

  it("a parent task with no session has the two-row header, Subtareas and PR, the tree and no agent controls", () => {
    open(parent());
    expect(document.querySelector(".th-r2 [role=tablist]")).not.toBeNull();
    expect(labels()).toEqual(["Subtareas", "PR"]);
    expect(document.querySelector(".th-agent")).toBeNull();
    expect(document.querySelector(".phase-btn")).toBeNull();
    expect(document.querySelector(".chain")).toBeNull();
    expect(document.querySelector(".cpanel")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Árbol de archivos" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Autopiloto" })).toBeNull();
    expect(screen.queryByTestId("taskview")).toBeNull();
  });

  it("a parent task opens Cambios as a tab with no session", () => {
    open(parent());
    fireEvent.click(screen.getByRole("button", { name: "Abrir cambios" }));
    expect(labels().map((l) => l?.replace(/\d+$/, ""))).toEqual(["Subtareas", "Cambios", "PR"]);
  });

  it("keeps the ended sessions of a parent task as tabs, with no session switch", () => {
    open(parent(), [sess("old", { label: "Old", live: false })]);
    expect(labels()).toEqual(["Subtareas", "Old", "PR"]);
    fireEvent.click(screen.getByRole("tab", { name: /^Old/ }));
    screen.getByText("Sesión terminada: solo lectura");
    expect(screen.queryByRole("button", { name: "Reabrir fase" })).toBeNull();
    expect(document.querySelector(".svs")).toBeNull();
  });

  it("offers no reopen in the chat view of a parent task's ended session", () => {
    open(parent(), [sess("old", { label: "Old", live: false, effective_runtime: "stream" })]);
    fireEvent.click(screen.getByRole("tab", { name: /^Old/ }));
    screen.getByTestId("conversation");
    expect(screen.queryByRole("button", { name: "reopen-hook" })).toBeNull();
  });

  it("still offers reopen in the chat view of a normal task's ended session", () => {
    sessionFor("PROJ-1").active = endedTab("old");
    open(task({ type: "running" }), [sess("old", { label: "Old", live: false, effective_runtime: "stream" })]);
    screen.getByRole("button", { name: "reopen-hook" });
  });

  it("gives the ended terminals of a parent task no permanent tab", () => {
    open(parent(), [sess("sh", { label: "Sh", kind: "shell", live: false }), sess("old", { label: "Old", live: false })]);
    expect(labels()).toEqual(["Subtareas", "Old", "PR"]);
  });

  it("closes the tab of a parent task's terminal that ended on screen", () => {
    sessionFor("PROJ-1").active = endedTab("sh");
    open(parent(), [sess("sh", { label: "Sh", kind: "shell", live: false })]);
    expect(labels()).toEqual(["Subtareas", "Sh", "PR"]);
    fireEvent.click(screen.getByRole("button", { name: /Cerrar.*Sh|Sh.*Cerrar/ }));
    expect(labels()).toEqual(["Subtareas", "PR"]);
  });

  it("starts a terminal on a parent task but never a Claude", async () => {
    open(parent());
    fireEvent.click(screen.getByRole("button", { name: "+ Sesión" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([expect.stringContaining("Terminal")]);
    act(() => {
      window.dispatchEvent(new CustomEvent("delilah:new-session", { detail: "claude" }));
    });
    await screen.findByText("La tarea padre no tiene agente: solo integra.");
    expect(openSession).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new CustomEvent("delilah:new-session", { detail: "shell" }));
    });
    expect(openSession).toHaveBeenCalledWith("PROJ-1", expect.objectContaining({ kind: "shell" }));
  });

  it("opens the PR tab from «Abrir PR (borrador)» once the PRs are known", async () => {
    taskPrsApi.mockResolvedValue({ account: null, problem: null, prs: [] });
    open(parent());
    fireEvent.click(await screen.findByRole("button", { name: "Abrir PR (borrador)" }));
    expect(screen.getByRole("tab", { name: "PR" }).getAttribute("aria-selected")).toBe("true");
  });

  it.each([{ type: "failed", reason: "boom" }, { type: "setup-failed", reason: "boom" }] as TaskStatus[])("keeps the recovery controls of a $type parent task", (status) => {
    open(parent({ status }));
    expect(screen.getByTestId("taskview")).not.toBeNull();
    expect(document.querySelector(".subtasks")).not.toBeNull();
  });

  it("a subtask is laid out like any task: live sessions only, Office in ⋯, plus the crumb", () => {
    const onOpenTask = vi.fn();
    open({ ...task({ type: "running" }), kind: "subtask", parent_task: "PROJ-0" }, [sess("a", { primary: true }), sess("old", { label: "Old", live: false })], { onOpenTask });
    expect(document.querySelector(".th-r2 [role=tablist]")).not.toBeNull();
    expect(labels()).toEqual(["Tarea", "Claude principal", "PR"]);
    expect(document.querySelector(".phase-btn")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Subtarea de PROJ-0" }));
    expect(onOpenTask).toHaveBeenCalledWith("PROJ-0");
    fireEvent.click(screen.getByRole("button", { name: "Más acciones" }));
    expect(screen.getByRole("menuitem", { name: "Oficina de la tarea" })).not.toBeNull();
  });
});

describe("TaskScreen Dividir", () => {
  const sess = (id: string, over: Partial<Session> = {}): Session => ({
    effective_runtime: "pty", runtime_override: null, last_activity_at: null, last_message: null, id, task: "PROJ-1", kind: "claude", label: id, primary: false, closed: false, live: true, read_only: false, conversation: false, state: "idle", step: null, runtime: "pty", ...over,
  } as Session);
  const Palette = () => <ul data-testid="palette">{useCommands().map((c) => <li key={c.id}>{c.label}</li>)}</ul>;
  const withProject: Project = { ...project, preview_command: "npm run dev" };
  const mount = () => {
    vi.stubGlobal("ResizeObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe() { this.cb([{ contentRect: { width: 1200 } }]); } disconnect() {} });
    sessionFor("PROJ-1").active = sessionTab("c1");
    return render(
      <>
        <Palette />
        <TaskScreen
          owner="PROJ-1"
          task={task({ type: "running" })}
          projects={[withProject]}
          sessions={[sess("c1", { primary: true, runtime: "stream", effective_runtime: "stream" }), sess("t1")]}
          asks={[]}
          notices={[]}
          askPosition="right"
          onChanged={() => {}}
        />
      </>,
    );
  };
  afterEach(() => {
    resetCommands();
    vi.unstubAllGlobals();
  });

  it("keeps ⌘K «Iniciar vista previa» while the screen is split (no side panel)", () => {
    mount();
    expect(screen.getByTestId("palette").textContent).toContain("Iniciar vista previa");
    fireEvent.click(screen.getByRole("button", { name: "Dividir" }));
    expect(document.querySelector(".cpanel")).toBeNull();
    expect(screen.getByTestId("palette").textContent).toContain("Iniciar vista previa");
  });

  it("keeps the right-hand terminal mounted (hidden) after leaving Dividir", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Dividir" }));
    expect(document.querySelectorAll(".ts-term:not(.off)").length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: /^Chat/ }));
    expect(document.querySelectorAll(".ts-term").length).toBe(2);
    expect(document.querySelectorAll(".ts-term.off").length).toBe(1);
  });
});
