// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { api, ApiError } from "../api";
import { setLanguage } from "../i18n";
import { AskCard, onAskAnswered } from "./AskCard";

beforeEach(() => {
  setLanguage("es");
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Lets the 5 s cancel window run out and the send settle. */
const windowEnds = () => act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
const confirm = (name = "Enviar") => fireEvent.click(btn(name));

const withPreview = {
  id: "a1",
  questions: [
    {
      question: "Which?",
      options: [
        { label: "One", preview: "**first-preview**" },
        { label: "Two", preview: "**second-preview**" },
      ],
    },
  ],
};

const proposal = {
  id: "a2",
  questions: [{ question: "¿Creo la tarea?", options: [{ label: "Crear" }, { label: "Cambiar algo" }, { label: "Descartar" }] }],
  proposal: { title: "Reintentos", brief: "El **brief** completo" },
};

const single = { id: "a3", questions: [{ question: "¿Cuál?", options: [{ label: "Uno" }, { label: "Dos" }, { label: "Tres" }] }] };
const permission = { id: "p1", tool: "Bash", summary: "npm test", suggestion: null, rule: "Bash(npm test)" };
const btn = (name: string) => screen.getByText(name).closest("button") as HTMLButtonElement;

describe("AskCard: Pregunta", () => {
  it("shows the first option's preview before any pick, then the picked one", () => {
    const { container, getByText } = render(<AskCard ask={{ ...withPreview, questions: [{ ...withPreview.questions[0], multiSelect: true }] }} />);
    expect(container.querySelector(".ac-preview strong")?.textContent).toBe("first-preview");
    fireEvent.click(getByText("Two"));
    expect(container.querySelector(".ac-preview strong")?.textContent).toBe("second-preview");
  });

  it("renders a proposal through ProposalCard", () => {
    const { getByRole, getByText } = render(<AskCard ask={proposal} />);
    expect(getByRole("heading").textContent).toBe("Reintentos");
    for (const b of ["Crear", "Cambiar algo", "Descartar"]) expect(getByText(b)).toBeTruthy();
  });

  it("numbers the options; a click only arms the choice and nothing is sent", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    const { container } = render(<AskCard ask={single} />);
    expect([...container.querySelectorAll(".ac-num")].map((n) => n.textContent)).toEqual(["1", "2", "3"]);
    fireEvent.click(screen.getByText("Dos"));
    expect(screen.getByText("Dos").closest("button")?.classList.contains("on")).toBe(true);
    await windowEnds();
    expect(spy).not.toHaveBeenCalled();
  });

  it("confirming starts a 5 s window with a countdown, then sends and calls onDone", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    const done = vi.fn();
    render(<AskCard ask={single} onDone={done} />);
    fireEvent.click(screen.getByText("Dos"));
    confirm();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByText(/Se envía «Dos» en 5 s/)).toBeTruthy();
    await act(async () => void (await vi.advanceTimersByTimeAsync(2100)));
    expect(screen.getByText(/en 3 s/)).toBeTruthy();
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("a3", { "¿Cuál?": "Dos" });
    expect(done).toHaveBeenCalled();
    expect(screen.queryByText("Deshacer")).toBeNull();
  });

  it("Cancelar sends nothing and brings the choice back", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    render(<AskCard ask={single} />);
    fireEvent.click(screen.getByText("Dos"));
    confirm();
    fireEvent.click(screen.getByText("Cancelar"));
    await windowEnds();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Se envía/)).toBeNull();
    expect(btn("Enviar").disabled).toBe(false);
  });

  it("sends a free reply with Enviar and with ⌘↵, after the window", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    render(<AskCard ask={single} />);
    expect(btn("Enviar").disabled).toBe(true);
    const input = screen.getByLabelText("Tu respuesta a: ¿Cuál?");
    fireEvent.change(input, { target: { value: "otra cosa" } });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(spy).not.toHaveBeenCalled();
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("a3", { "¿Cuál?": "otra cosa" });
  });

  it("shows the error inline and the way out to the terminal", async () => {
    vi.spyOn(api, "answerAsk").mockRejectedValue(new Error("daemon down"));
    render(<AskCard ask={single} />);
    fireEvent.click(screen.getByText("Uno"));
    confirm();
    await windowEnds();
    expect(screen.getByText("daemon down")).toBeTruthy();
    expect(screen.getByText("Responder en la terminal")).toBeTruthy();
  });

  it("keys 1-3 only arm an option, but not while typing, and the hint says so", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    render(<AskCard ask={single} keys />);
    expect(screen.getByText(/fuera de los campos de texto/)).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText("Tu respuesta a: ¿Cuál?"), { key: "2" });
    expect(screen.getByText("Dos").closest("button")?.classList.contains("on")).toBe(false);
    fireEvent.keyDown(document.body, { key: "3" });
    expect(screen.getByText("Tres").closest("button")?.classList.contains("on")).toBe(true);
    await windowEnds();
    expect(spy).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("a3", { "¿Cuál?": "Tres" });
  });

  it("does not listen to keys unless asked", () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    render(<AskCard ask={single} />);
    fireEvent.keyDown(document.body, { key: "1" });
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByText(/fuera de los campos de texto/)).toBeNull();
  });
});

describe("AskCard: Permiso", () => {
  const card = (extra: object = {}) => <AskCard permission={{ sessionId: "s1", ask: permission }} {...extra} />;

  it("shows the command in mono as plain text and no text field", () => {
    const { container } = render(<AskCard permission={{ sessionId: "s1", ask: { ...permission, summary: "<b>x</b>" } }} />);
    expect(screen.getByText("Bash")).toBeTruthy();
    expect(container.querySelector("pre.ac-cmd")?.textContent).toBe("<b>x</b>");
    expect(container.querySelector("input, textarea")).toBeNull();
  });

  it("allows once only after arming it and confirming, then waiting out the window", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    const done = vi.fn();
    render(card({ onDone: done }));
    expect(btn("Confirmar").disabled).toBe(true);
    fireEvent.click(screen.getByText("Permitir una vez"));
    expect(btn("Permitir una vez").getAttribute("aria-pressed")).toBe("true");
    expect(spy).not.toHaveBeenCalled();
    confirm("Confirmar");
    expect(screen.getByText(/Se envía «Permitir una vez» en 5 s/)).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("s1", "p1", "allow_once", undefined);
    expect(done).toHaveBeenCalled();
  });

  it("announces the armed choice and how to confirm it, politely", () => {
    render(card());
    const live = () => document.querySelector(".ac-armed[aria-live='polite']");
    expect(live()?.textContent ?? "").toBe("");
    fireEvent.click(screen.getByText("Permitir una vez"));
    expect(live()?.textContent).toBe("Permitir una vez · pulsa ⌘↵ para confirmar");
    fireEvent.click(screen.getByText("Denegar"));
    expect(live()?.textContent).toBe("Denegar · pulsa ⌘↵ para confirmar");
  });

  it("shows the rule that Permitir siempre saves, and arms it like the others", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(card());
    expect(screen.getByText("Bash(npm test)")).toBeTruthy();
    fireEvent.click(screen.getByText("Permitir siempre en esta tarea"));
    confirm("Confirmar");
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("s1", "p1", "allow_always", undefined);
  });

  it("disables Permitir siempre with the reason when there is no rule", () => {
    render(<AskCard permission={{ sessionId: "s1", ask: { ...permission, rule: null } }} />);
    expect(btn("Permitir siempre en esta tarea").disabled).toBe(true);
    expect(screen.getByText("No hay una regla acotada que guardar")).toBeTruthy();
    expect(screen.getByText("Permitir una vez")).toBeTruthy();
    expect(screen.getByText("Denegar")).toBeTruthy();
  });

  it("denies, and Cancelar sends nothing", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(card());
    fireEvent.click(screen.getByText("Denegar"));
    confirm("Confirmar");
    fireEvent.click(screen.getByText("Cancelar"));
    await windowEnds();
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Denegar"));
    confirm("Confirmar");
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("s1", "p1", "deny", "");
  });

  it("shows the error inline and re-enables the buttons", async () => {
    vi.spyOn(api, "answerPermission").mockRejectedValue(new ApiError("no rule to remember for this request", 400));
    const done = vi.fn();
    render(card({ onDone: done }));
    fireEvent.click(screen.getByText("Permitir siempre en esta tarea"));
    confirm("Confirmar");
    await windowEnds();
    expect(screen.getByText("no rule to remember for this request")).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
    expect(btn("Denegar").disabled).toBe(false);
  });

  it("keys 1-3, A and D only arm; ⌘↵ confirms", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(card({ keys: true }));
    fireEvent.keyDown(document.body, { key: "3" });
    expect(btn("Denegar").getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(document.body, { key: "a" });
    expect(btn("Permitir una vez").getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(document.body, { key: "d" });
    expect(btn("Denegar").getAttribute("aria-pressed")).toBe("true");
    await windowEnds();
    expect(spy).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    await windowEnds();
    expect(spy).toHaveBeenCalledWith("s1", "p1", "deny", "");
  });

  it("clears the armed choice on confirm, so ⌘↵ and key repeat never re-send the decision", async () => {
    const spy = vi.spyOn(api, "answerPermission").mockResolvedValue(null);
    render(card({ keys: true }));
    fireEvent.keyDown(document.body, { key: "d" });
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true, repeat: true });
    await windowEnds();
    expect(spy).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true, repeat: true });
    await windowEnds();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(btn("Denegar").getAttribute("aria-pressed")).toBe("false");
    expect(btn("Confirmar").disabled).toBe(true);
  });

  it("an ended card keeps the command and says how it ended, without buttons", () => {
    const ended = (e: object) => ({ sessionId: "s1", ask: permission, ended: e as never });
    const { rerender, container } = render(<AskCard permission={ended({ outcome: "expired" })} />);
    expect(screen.getByText("Caducada · se respondió en la terminal")).toBeTruthy();
    expect(container.querySelector("button")).toBeNull();
    expect(screen.getByText("npm test")).toBeTruthy();
    rerender(<AskCard permission={ended({ outcome: "answered", decision: "allow_always" })} />);
    expect(screen.getByText("Permitida siempre en esta tarea")).toBeTruthy();
    rerender(<AskCard permission={ended({ outcome: "answered", decision: "deny" })} />);
    expect(screen.getByText("Denegada")).toBeTruthy();
  });
});

describe("AskCard: Aviso", () => {
  it("shows its action and Quitar", () => {
    const action = vi.fn();
    const dismiss = vi.fn();
    render(<AskCard notice={{ text: "PR abierta", action: { label: "Abrir PR", onClick: action }, onDismiss: dismiss }} />);
    fireEvent.click(screen.getByText("Abrir PR"));
    fireEvent.click(screen.getByText("Quitar"));
    expect(action).toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalled();
  });

  it("has no Quitar when it is blocking (no onDismiss)", () => {
    render(<AskCard notice={{ text: "Algo", action: { label: "Abrir la tarea", onClick: () => {} } }} />);
    expect(screen.queryByText("Quitar")).toBeNull();
  });

  it("⌫ removes it outside text fields", () => {
    const dismiss = vi.fn();
    render(<AskCard keys notice={{ text: "x", onDismiss: dismiss }} />);
    fireEvent.keyDown(document.body, { key: "Backspace" });
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});

describe("AskCard: shared", () => {
  it("navigates between several pending asks with «1 de N»", () => {
    const go = vi.fn();
    render(<AskCard ask={single} nav={{ index: 0, total: 3, onChange: go }} />);
    expect(screen.getByText("1 de 3")).toBeTruthy();
    expect((screen.getByLabelText("Anterior") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Siguiente"));
    expect(go).toHaveBeenCalledWith(1);
  });

  it("has no navigation for a single ask and carries its variant", () => {
    const { container } = render(<AskCard ask={single} variant="chat" />);
    expect(screen.queryByText(/ de /)).toBeNull();
    expect(container.querySelector(".ac-chat")).toBeTruthy();
  });

  it("translates", () => {
    setLanguage("en");
    render(<AskCard permission={{ sessionId: "s1", ask: permission }} />);
    expect(screen.getByText("Allow once")).toBeTruthy();
  });
});

describe("AskCard: shared ask state (FR-028)", () => {
  it("answering in one card clears every other card of the same ask and notifies listeners", async () => {
    vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    const seen: string[] = [];
    const off = onAskAnswered((id) => seen.push(id));
    const first = vi.fn();
    const second = vi.fn();
    const { container } = render(
      <>
        <div data-testid="a"><AskCard ask={single} onDone={first} /></div>
        <div data-testid="b"><AskCard ask={single} onDone={second} /></div>
      </>,
    );
    // Only one card shows for the same ask.
    expect(container.querySelectorAll(".ac").length).toBe(1);
    fireEvent.click(screen.getByText("Dos"));
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(first).toHaveBeenCalled();
    expect(seen).toEqual(["a3"]);
    // The answering card stays until its parent refreshes; no other one comes back.
    expect(container.querySelectorAll(".ac").length).toBe(1);
    expect(second).not.toHaveBeenCalled();
    off();
  });

  it("a card of another ask is not affected", async () => {
    const spy = vi.spyOn(api, "answerAsk").mockResolvedValue(null as never);
    const other = { id: "a9", questions: [{ question: "¿Otra?", options: [{ label: "Sí" }] }] };
    const { container } = render(
      <>
        <AskCard ask={single} />
        <AskCard ask={other} />
      </>,
    );
    expect(container.querySelectorAll(".ac").length).toBe(2);
    fireEvent.click(screen.getByText("Dos"));
    fireEvent.click(screen.getAllByRole("button", { name: /Enviar/ })[0]);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(spy).toHaveBeenCalled();
    expect(container.querySelectorAll(".ac").length).toBe(2);
  });
});
