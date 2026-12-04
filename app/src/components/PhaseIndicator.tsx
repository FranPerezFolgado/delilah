import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { type Session, type SpecSummary, type Task } from "../api";
import { sessionName } from "../chain";
import { t } from "../i18n";
import { columnOf, COLUMNS, headerPhaseOf, phaseLabel, type Column } from "../phases";
import { Icon } from "./ui";
import { SessionChain } from "./SessionChain";
import "./PhaseIndicator.css";

interface Props {
  task: Task;
  spec?: SpecSummary;
  sessions: Session[];
  /** Shows a live session's tab. */
  onOpenSession: (sessionId: string) => void;
  /** Shows a finished session's read-only tab. */
  onViewSession: (sessionId: string) => void;
  onChanged: () => void;
}

const STATES = { done: "terminada", current: "en curso", pending: "pendiente" } as const;
const MARKS = { done: "✓", current: "●", pending: "○" } as const;

/** The saving-mode step whose session belongs to a phase (Spec y plan covers the plan). */
const STEP_OF: Partial<Record<Column, Session["step"]>> = { plan: "plan", implement: "implement", review: "review" };

/** "Fase · n/5" in the task header; its popover lists the phases and their sessions, the live
 *  ones to open and the finished ones (which have no tab) to view read-only. */
export function PhaseIndicator({ task, spec, sessions, onOpenSession, onViewSession, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const current = columnOf(task, spec);
  const at = COLUMNS.findIndex((c) => c.id === current);
  // Without a spec the phase is still known from the task (specify = 1/5); only a queued task has none.
  const n = headerPhaseOf(task, spec)?.step ?? (current === "done" ? COLUMNS.length : task.status.type === "queued" ? null : at + 1);
  const saving = !!task.saving_mode;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    button.current?.focus();
  };

  const act = (fn: (sid: string) => void) => (sid: string) => {
    setOpen(false);
    fn(sid);
  };

  const button_ = (s: Session) =>
    s.live ? (
      <button type="button" className="btn btn-ghost" onClick={() => act(onOpenSession)(s.id)}>
        {t("Abrir")}
      </button>
    ) : (
      <button type="button" className="btn btn-ghost" onClick={() => act(onViewSession)(s.id)}>
        {t("Ver sesión")}
      </button>
    );

  // Without saving mode sessions carry no step: the finished ones are listed after the phases.
  const loose = saving ? [] : sessions.filter((s) => !s.step && !s.live && s.kind === "claude" && !s.conversation);

  return (
    <div className="phase-ind" ref={wrap} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="phase-btn"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {t("Fase · {n}/{total}", { n: n ?? "–", total: COLUMNS.length })}
        <Icon name="chevron" />
      </button>
      {open && (
        <div className="phase-pop" id={id} role="group" aria-label={t("Fases de la tarea")}>
          <div className="phase-list" role="list">
            {COLUMNS.map((c, i) => {
              const state = i < at || current === "done" ? "done" : i === at ? "current" : "pending";
              const step = STEP_OF[c.id];
              const s = !saving && step ? sessions.find((x) => x.step === step && !x.conversation) : undefined;
              return (
                <div
                  key={c.id}
                  className={`phase-row is-${state}`}
                  role="listitem"
                  aria-label={`${phaseLabel(c.id)}, ${t(STATES[state])}`}
                >
                  <span className="phase-mark" aria-hidden="true">{MARKS[state]}</span>
                  <span className="phase-name">{phaseLabel(c.id)}</span>
                  {s && button_(s)}
                </div>
              );
            })}
          </div>
          {loose.length > 0 && (
            <div className="phase-list" role="list" aria-label={t("Sesiones terminadas")}>
              {loose.map((s) => (
                <div key={s.id} className="phase-row" role="listitem" aria-label={sessionName(s)}>
                  <span className="phase-name">{sessionName(s)}</span>
                  {button_(s)}
                </div>
              ))}
            </div>
          )}
          {saving && (
            <SessionChain
              task={task}
              sessions={sessions}
              onOpenSession={act(onOpenSession)}
              onChanged={onChanged}
            />
          )}
        </div>
      )}
    </div>
  );
}
