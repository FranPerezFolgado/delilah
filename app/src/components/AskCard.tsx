import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, type AskQuestion, type PermissionAsk, type PermissionDecision } from "../api";
import { t } from "../i18n";
import { useDelayedAction, type PendingAction } from "../useDelayedAction";
import { Markdown } from "./Markdown";
import { ProposalCard, type ProposalProps } from "./ProposalCard";
import { Button, IconButton } from "./ui";
import "./AskCard.css";

export type AskVariant = "inbox" | "inline" | "chat";

/** How a permission card ended: the daemon recorded a decision, or it expired. */
export interface PermissionEnded {
  outcome: "answered" | "expired" | "withdrawn";
  decision?: PermissionDecision;
}

/** The 5 s cancel window an answer waits in before it is sent. A card brings its own; the
 *  Bandeja passes one kept above the card so a pending send outlives the selection. */
export interface Sender {
  pending: PendingAction | null;
  start: (label: string, run: () => Promise<unknown> | void) => void;
  cancel: () => void;
  /** Why the last send failed, when the owner shows it inside the card. */
  error?: string | null;
}

export interface AskCardProps {
  /** Pregunta: a question with options, or a task proposal. */
  ask?: { id: string; questions: AskQuestion[]; proposal?: { title: string; brief: string } | null };
  /** Permiso: the command to approve; `ended` turns it into a read-only record. */
  permission?: { sessionId: string; ask: PermissionAsk; ended?: PermissionEnded };
  /** Aviso: its text, its action and «Quitar» (only when it is not blocking). */
  notice?: { text: string; action?: { label: string; onClick: () => void }; onDismiss?: () => void };
  /** Where it sits: the Bandeja detail, the Tarea tab or the chat transcript. */
  variant?: AskVariant;
  /** «1 de N» when a task has several pending. */
  nav?: { index: number; total: number; onChange: (index: number) => void };
  /** Listens to 1–3 and ⌫ outside text fields, and says so in a hint line. */
  keys?: boolean;
  /** Settings of the project a proposal creates its task in (autopilot needs a phased workflow). */
  projectSettings?: ProposalProps["projectSettings"];
  /** Opens the task a proposal created. */
  onOpenTask?: (key: string) => void;
  /** Where the cancel window lives; by default the card keeps its own. */
  sender?: Sender;
  /** Called once answered or sent back to the terminal. */
  onDone?: () => void;
}

// One ask state for the whole screen (FR-028): the chat and the terminal's ask bar may both
// show the same question. The first card mounted for an ask owns it, any other shows nothing,
// and once it is answered (anywhere) it disappears everywhere and listeners refresh.
const answered = new Map<string, symbol>();
const owners = new Map<string, symbol[]>();
const answerListeners = new Set<(id: string) => void>();
const storeListeners = new Set<() => void>();
let storeVersion = 0;
const bump = () => {
  storeVersion++;
  storeListeners.forEach((l) => l());
};

/** Calls `cb` with the ask id every time an ask is answered (or sent to the terminal) from any card. */
export function onAskAnswered(cb: (id: string) => void): () => void {
  answerListeners.add(cb);
  return () => void answerListeners.delete(cb);
}

function markAnswered(id: string, by: symbol) {
  answered.set(id, by);
  bump();
  answerListeners.forEach((l) => l(id));
}

/** Whether this card is the one to show for `askId`: false once answered elsewhere or if another card owns it. */
function useAskSlot(askId: string | undefined): { visible: boolean; token: symbol } {
  const token = useRef(Symbol("ask-card")).current;
  useEffect(() => {
    if (!askId) return;
    const list = owners.get(askId) ?? [];
    owners.set(askId, [...list, token]);
    bump();
    return () => {
      const rest = (owners.get(askId) ?? []).filter((x) => x !== token);
      if (rest.length) owners.set(askId, rest);
      else {
        owners.delete(askId);
        // No card left for it: the daemon's state decides from here.
        answered.delete(askId);
      }
      bump();
    };
  }, [askId, token]);
  useSyncExternalStore(
    (l) => (storeListeners.add(l), () => void storeListeners.delete(l)),
    () => storeVersion,
  );
  if (!askId) return { visible: true, token };
  // The card that answered stays until its parent refreshes; every other one goes.
  if (answered.has(askId)) return { visible: answered.get(askId) === token, token };
  const list = owners.get(askId);
  // Not registered yet (first render): show; the effect registers and the first one wins.
  return { visible: !list || list[0] === token || !list.includes(token), token };
}

const isTextTarget = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  return !!e && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable);
};

interface CardKeys {
  /** 1–3: arm the nth choice. */
  pick: (n: number) => void;
  /** A letter: arm a choice. */
  letter?: (key: string) => void;
  /** ⌫ */
  remove?: () => void;
  /** ⌘↵: start the cancel window. */
  confirm?: () => void;
}

/** 1–3 and letters arm a choice, ⌫ removes, ⌘↵ confirms; the first three never while typing
 *  in a field. No single key sends anything. */
function useCardKeys(enabled: boolean | undefined, keys: CardKeys) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    if (!enabled) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.altKey) return void latest.current.confirm?.();
      if (isTextTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= "1" && e.key <= "3") latest.current.pick(Number(e.key) - 1);
      else if (e.key === "Backspace" && latest.current.remove) latest.current.remove();
      else if (e.key.length === 1) latest.current.letter?.(e.key.toLowerCase());
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [enabled]);
}

/** One card for everything that waits on the user, by kind: Pregunta, Permiso, Aviso.
 *  The Bandeja, the Tarea tab and the chat all use it. */
export function AskCard(props: AskCardProps) {
  const { visible, token } = useAskSlot(props.ask?.id);
  if (!visible) return null;
  const onDone = props.ask
    ? () => {
        markAnswered(props.ask!.id, token);
        props.onDone?.();
      }
    : props.onDone;
  return <AskCardView {...props} onDone={onDone} />;
}

function AskCardView(props: AskCardProps) {
  const { ask, permission, notice, variant = "inline", nav, keys, onDone, onOpenTask, projectSettings } = props;
  const [localError, setLocalError] = useState<string | null>(null);
  const own = useDelayedAction((m) => setLocalError(m));
  const sender: Sender = props.sender ?? { ...own, error: localError };
  if (ask?.proposal) return <ProposalCard ask={{ ...ask, proposal: ask.proposal }} projectSettings={projectSettings} onDone={onDone} onOpenTask={onOpenTask} />;
  const hint = keys && !permission?.ended ? <p className="ac-hint">{t("Teclas 1–3 y ⌫: solo funcionan fuera de los campos de texto.")}</p> : null;
  return (
    <div className={`ac ac-${variant} ask`}>
      {nav && nav.total > 1 && (
        <div className="ac-nav">
          <IconButton label={t("Anterior")} icon="back" disabled={nav.index <= 0} onClick={() => nav.onChange(nav.index - 1)} />
          <span>{t("{n} de {total}", { n: nav.index + 1, total: nav.total })}</span>
          <IconButton
            label={t("Siguiente")}
            icon="back"
            className="ac-next"
            disabled={nav.index >= nav.total - 1}
            onClick={() => nav.onChange(nav.index + 1)}
          />
        </div>
      )}
      {ask ? (
        <QuestionBody ask={ask} keys={keys} sender={sender} onDone={onDone} />
      ) : permission ? (
        <PermissionBody sessionId={permission.sessionId} ask={permission.ask} ended={permission.ended} keys={keys} sender={sender} onDone={onDone} />
      ) : notice ? (
        <NoticeBody notice={notice} keys={keys} />
      ) : null}
      {hint}
    </div>
  );
}

/** Runs an async action with a busy flag and an inline error. */
function useAct(onDone?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, act };
}

const Err = ({ error }: { error: string | null }): ReactNode =>
  error && (
    <div className="ac-err selectable" role="alert">
      {error}
    </div>
  );

/** The cancel window: what will be sent, the seconds left and the way out. */
function PendingSend({ sender }: { sender: Sender }) {
  const p = sender.pending;
  if (!p) return null;
  return (
    <div className="ac-actions ac-pending" role="status">
      <span className="selectable">{t("Se envía «{label}» en {n} s", { label: p.label, n: p.remaining })}</span>
      <Button variant="secondary" onClick={sender.cancel}>
        {t("Cancelar")}
      </Button>
    </div>
  );
}

function QuestionBody({ ask, keys, sender, onDone }: { ask: NonNullable<AskCardProps["ask"]>; keys?: boolean; sender: Sender; onDone?: () => void }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const { busy: releasing, error: releaseError, act } = useAct(onDone);
  const busy = releasing || !!sender.pending;
  const error = sender.error ?? releaseError;
  const instant = ask.questions.length === 1 && !ask.questions[0].multiSelect;

  const answerOf = (q: AskQuestion) => own[q.question]?.trim() || (picked[q.question] ?? []).join(", ");
  const complete = ask.questions.every((q) => answerOf(q));
  // Sending always waits in the cancel window; the answers are read when it ends.
  const send = (answers: Record<string, string>) =>
    sender.start(Object.values(answers).join(" · "), async () => {
      const res = await api.answerAsk(ask.id, answers);
      if (res?.error) throw new Error(res.error);
      onDone?.();
    });
  const sendAll = () => {
    if (complete && !busy) send(Object.fromEntries(ask.questions.map((q) => [q.question, answerOf(q)])));
  };

  const choose = (q: AskQuestion, label: string) => {
    if (busy) return;
    setPicked((p) => {
      const now = p[q.question] ?? [];
      const next = q.multiSelect ? (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]) : [label];
      return { ...p, [q.question]: next };
    });
  };

  useCardKeys(keys, {
    pick: (n) => {
      const q = ask.questions[0];
      const o = q?.options[n];
      if (q && o) choose(q, o.label);
    },
    confirm: sendAll,
  });

  return (
    <div
      className="ac-body"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) sendAll();
      }}
    >
      {ask.questions.map((q, qi) => {
        const shown = (picked[q.question] ?? [])[0] ?? q.options[0]?.label;
        const preview = q.options.find((o) => o.label === shown)?.preview;
        return (
          <fieldset key={q.question} className="ac-q" disabled={busy}>
            <legend>
              {q.header && <span className="ac-tag">{q.header}</span>}
              <span className="selectable">{q.question}</span>
              {q.multiSelect && <span className="ac-muted"> · {t("varias")}</span>}
            </legend>
            <div className="ac-options">
              {q.options.map((o, i) => {
                const on = (picked[q.question] ?? []).includes(o.label);
                return (
                  <button key={o.label} type="button" className={`ac-opt${on ? " on" : ""}`} onClick={() => choose(q, o.label)}>
                    {qi === 0 && i < 3 && <kbd className="ac-num">{i + 1}</kbd>}
                    <span className="ac-opt-text">
                      <b>{o.label}</b>
                      {o.description && <span className="ac-muted">{o.description}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
            {preview && (
              <div className="ac-preview">
                <Markdown text={preview} remoteImages="click" />
              </div>
            )}
            <input
              className="ac-reply"
              placeholder={t("O escribe tu propia respuesta…")}
              aria-label={t("Tu respuesta a: {question}", { question: q.question })}
              value={own[q.question] ?? ""}
              onChange={(e) => setOwn((o) => ({ ...o, [q.question]: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && instant && e.currentTarget.value.trim() && !busy) send({ [q.question]: e.currentTarget.value.trim() });
              }}
            />
          </fieldset>
        );
      })}
      {sender.pending ? (
        <PendingSend sender={sender} />
      ) : (
        <div className="ac-actions">
          <Button variant="primary" disabled={busy || !complete} onClick={sendAll}>
            {t("Enviar")} <span className="ac-key">⌘↵</span>
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => act(() => api.releaseAsk(ask.id))}>
            {t("Responder en la terminal")}
          </Button>
        </div>
      )}
      <Err error={error} />
    </div>
  );
}

function endedText(e: PermissionEnded): string {
  if (e.outcome === "expired") return t("Caducada · se respondió en la terminal");
  if (e.outcome === "withdrawn") return t("Retirada");
  if (e.decision === "allow_always") return t("Permitida siempre en esta tarea");
  if (e.decision === "allow_once") return t("Permitida una vez");
  return t("Denegada");
}

/** The command to approve, in mono. A choice is armed first (click, 1–3, A, D) and ⌘↵ or
 *  «Confirmar» starts the cancel window. "Always" needs the exact rule the daemon would
 *  remember: it is shown next to it, and the option is disabled when there is none. */
function PermissionBody(p: { sessionId: string; ask: PermissionAsk; ended?: PermissionEnded; keys?: boolean; sender: Sender; onDone?: () => void }) {
  const [armed, setArmed] = useState<PermissionDecision | null>(null);
  /** Id of the ask already answered: nothing more is sent for it until the card goes. */
  const sent = useRef<string | null>(null);
  const { sender } = p;
  const busy = !!sender.pending;
  const decisions: PermissionDecision[] = p.ask.rule ? ["allow_once", "allow_always", "deny"] : ["allow_once", "deny"];
  const labels: Record<PermissionDecision, string> = {
    allow_once: t("Permitir una vez"),
    allow_always: t("Permitir siempre en esta tarea"),
    deny: t("Denegar"),
  };
  const arm = (d: PermissionDecision | undefined) => {
    if (d && !busy) setArmed(d);
  };
  const confirm = () => {
    if (!armed || busy || sent.current === p.ask.id) return;
    const d = armed;
    setArmed(null);
    sender.start(labels[d], async () => {
      await api.answerPermission(p.sessionId, p.ask.id, d, d === "deny" ? "" : undefined);
      sent.current = p.ask.id;
      p.onDone?.();
    });
  };
  useCardKeys(p.keys && !p.ended, {
    pick: (n) => arm(decisions[n]),
    letter: (k) => arm(k === "a" ? "allow_once" : k === "d" ? "deny" : undefined),
    confirm,
  });
  const choice = (d: PermissionDecision, variant: "secondary" | "danger") => (
    <Button variant={armed === d ? "primary" : variant} aria-pressed={armed === d} disabled={busy} onClick={() => arm(d)}>
      {labels[d]}
    </Button>
  );

  return (
    <div className="ac-body">
      <div className="ac-what selectable">
        <span className="ac-tag">{p.ask.tool}</span>
        <pre className="ac-cmd">{p.ask.summary}</pre>
      </div>
      {p.ended ? (
        <p className="ac-ended">{endedText(p.ended)}</p>
      ) : sender.pending ? (
        <PendingSend sender={sender} />
      ) : (
        <div className="ac-actions">
          {choice("allow_once", "secondary")}
          {p.ask.rule ? (
            <>
              {choice("allow_always", "secondary")}
              <code className="ac-rule selectable">{p.ask.rule}</code>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled>
                {labels.allow_always}
              </Button>
              <span className="ac-muted">{t("No hay una regla acotada que guardar")}</span>
            </>
          )}
          {choice("deny", "danger")}
          <Button variant="primary" disabled={!armed} onClick={confirm}>
            {t("Confirmar")} <span className="ac-key">⌘↵</span>
          </Button>
          <span className="ac-armed ac-muted" aria-live="polite">
            {armed ? t("{label} · pulsa ⌘↵ para confirmar", { label: labels[armed] }) : ""}
          </span>
        </div>
      )}
      <Err error={sender.error ?? null} />
    </div>
  );
}

function NoticeBody({ notice, keys }: { notice: NonNullable<AskCardProps["notice"]>; keys?: boolean }) {
  useCardKeys(keys, { pick: () => {}, remove: notice.onDismiss });
  return (
    <div className="ac-body">
      <p className="ac-text selectable">{notice.text}</p>
      {(notice.action || notice.onDismiss) && (
        <div className="ac-actions">
          {notice.action && (
            <Button variant="secondary" onClick={notice.action.onClick}>
              {notice.action.label}
            </Button>
          )}
          {notice.onDismiss && (
            <Button variant="ghost" onClick={notice.onDismiss}>
              {t("Quitar")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
