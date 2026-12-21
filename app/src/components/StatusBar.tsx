import { useEffect, useRef, useState, type ReactNode } from "react";
import { usageSegments } from "../agents";
import type { AgentUsage, InboxItem, Task, UsageWindow } from "../api";
import type { ConnectionStatus } from "../connection";
import { t } from "../i18n";
import { itemsUnit, needsYou, tasksUnit } from "../needsYou";
import { statusOf, type StatusTone } from "../vocab";
import { StatusDot } from "./ui";
import "./StatusBar.css";

/** The task groups the statusbar counts; clicking one filters the board by it. */
export type StatusFilter = Extract<StatusTone, "run" | "wait" | "pause" | "err">;

const NAMES: Record<string, string> = { five_hour: "5 h", seven_day: "Semana" };
const nameOf = (n: string) => (NAMES[n] ? t(NAMES[n]) : n);

const COUNTED: StatusFilter[] = ["run", "wait", "pause", "err"];

/** `resets_at` arrives in epoch seconds; tolerate milliseconds. */
const clock = (at: number) =>
  new Date(at < 1e12 ? at * 1000 : at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** More agents with data than this fold into one button. */
const FOLD_OVER = 2;

const level = (w: UsageWindow) => {
  const used = Math.round(w.used_percentage ?? 0);
  return used >= 100 ? "sb-full" : used >= 80 ? "sb-hot" : undefined;
};

/** One usage window of one agent: «Claude 5 h 82 %», hot from 80 %, full with the time it resumes. */
function Segment({ label, name, w }: { label: string; name: string; w: UsageWindow }) {
  const used = Math.round(w.used_percentage ?? 0);
  const cls = level(w);
  return (
    <span className={cls} title={used >= 80 ? t("Quedan pocas peticiones en esta ventana de uso") : undefined}>
      {label} {nameOf(name)} <span className="mono">{used} %</span>
      {used >= 100 && w.resets_at ? ` · ${t("vuelve a las {time}", { time: clock(w.resets_at) })}` : null}
    </span>
  );
}

/** «Uso de N agentes»: the segments of every agent in a popover, so the bar does not grow with the adapters. */
function UsageFold({ agents }: { agents: ReturnType<typeof usageSegments> }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const away = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", away);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("mousedown", away);
    };
  }, [open]);
  const worst = agents.flatMap((a) => Object.values(a.windows)).map(level).reduce<string | undefined>((m, c) => (c === "sb-full" || (c && !m) ? c : m), undefined);
  return (
    <span className="sb-fold" ref={root}>
      <button type="button" className={["sb-btn", worst].filter(Boolean).join(" ")} aria-expanded={open} onClick={() => setOpen(!open)}>
        {t("Uso de {n} agentes", { n: agents.length })}
      </button>
      {open && (
        <ul className="sb-foldlist" aria-label={t("Uso por agente")}>
          {agents.flatMap((a) =>
            Object.entries(a.windows).map(([name, w]) => (
              <li key={`${a.agent}:${name}`}>
                <Segment label={a.label} name={name} w={w} />
              </li>
            )),
          )}
        </ul>
      )}
    </span>
  );
}

export interface StatusBarProps {
  status: ConnectionStatus;
  /** No answer from the daemon yet: neither connected nor down. */
  connecting?: boolean;
  /** Offered while disconnected, so it is there once the banner is closed. */
  onRetry?: () => void;
  tasks: Task[];
  /** The Inbox: its needs-you count shows apart from the tasks, in its own unit. */
  inbox?: InboxItem[];
  /** One entry per agent (`GET /usage`); null before the first reading. */
  usage: AgentUsage[] | null;
  onFilter: (status: StatusFilter) => void;
  onLogs: () => void;
  /** Opens Settings; with it the pinned group keeps Settings next to Logs. */
  onSettings?: () => void;
  /** Autopilot pauses are Inbox items: their count opens it. */
  onOpenInbox: () => void;
  /** Shown next to Logs (the update pill). */
  children?: ReactNode;
}

export function StatusBar({ status, connecting, onRetry, tasks, inbox = [], usage, onFilter, onLogs, onSettings, onOpenInbox, children }: StatusBarProps) {
  const up = status === "up";
  const counts: Record<StatusFilter, number> = { run: 0, wait: 0, pause: 0, err: 0 };
  for (const task of tasks) {
    const tone = statusOf(task.status).tone;
    if ((COUNTED as string[]).includes(tone)) counts[tone as StatusFilter]++;
  }
  const label: Record<StatusFilter, string> = {
    run: t("{n} trabajando", { n: counts.run }),
    wait: tasksUnit(counts.wait),
    pause: t("{n} en pausa", { n: counts.pause }),
    err: t("{n} con error", { n: counts.err }),
  };
  const segments = usageSegments(usage);
  const pending = needsYou(inbox);
  const autopilot = tasks.filter((k) => k.autopilot?.state === "paused").length;

  return (
    <footer className="statusbar">
      <span className="sb-conn" role="status">
        <StatusDot
          tone={!up ? "err" : connecting ? "neutral" : "ok"}
          className={!up ? "dot sb-down" : connecting ? "dot sb-wait" : "dot sb-ok"}
        />
        {!up ? t("Sin conexión con delilahd · reintentando…") : connecting ? t("Conectando…") : t("Conectado")}
      </span>
      {!up && onRetry && (
        <button type="button" className="sb-btn" onClick={onRetry}>{t("Reintentar")}</button>
      )}
      {up && (
        <span className="sb-counts">
          {COUNTED.filter((k) => counts[k] > 0).map((k) => (
            <button key={k} type="button" className={k === "err" ? "sb-btn sb-err" : "sb-btn"} onClick={() => onFilter(k)}>
              {label[k]}
            </button>
          ))}
          {pending > 0 && (
            <button type="button" className="sb-btn" onClick={onOpenInbox}>
              {itemsUnit(pending)}
            </button>
          )}
          {autopilot > 0 && (
            <button type="button" className="sb-btn sb-pause" onClick={onOpenInbox}>
              {t("{n} con el autopiloto en pausa", { n: autopilot })}
            </button>
          )}
        </span>
      )}
      <span className="sb-usage">
        {segments.length === 0 ? (
          <span>{t("Uso de Claude: llega con el primer turno de un agente")}</span>
        ) : segments.length > FOLD_OVER ? (
          <UsageFold agents={segments} />
        ) : (
          segments.flatMap((a) =>
            Object.entries(a.windows).map(([name, w]) => <Segment key={`${a.agent}:${name}`} label={a.label} name={name} w={w} />),
          )
        )}
      </span>
      <span className="sb-pinned">
        {children}
        <button type="button" className="sb-btn" onClick={onLogs}>{t("Logs")}</button>
        {onSettings && <button type="button" className="sb-btn" onClick={onSettings}>{t("Ajustes")}</button>}
      </span>
    </footer>
  );
}
