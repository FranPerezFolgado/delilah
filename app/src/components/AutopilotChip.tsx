import { useEffect, useRef, useState } from "react";
import { api, type SpecPhase, type Task } from "../api";
import { t } from "../i18n";
import { Button, pushToast } from "./ui";
import "./AutopilotChip.css";

const STEPS: SpecPhase[] = ["specify", "plan", "implement", "review"];
const LABEL: Record<SpecPhase, () => string> = {
  specify: () => t("Especificar"),
  plan: () => t("Planificar"),
  implement: () => t("Implementar"),
  review: () => t("Revisión"),
};

export interface AutopilotChipProps {
  task: Task;
  /** When each step finished (RFC 3339), if the caller has it; steps without a time show none. */
  times?: Partial<Record<SpecPhase, string>>;
  onChanged?: () => void;
}

const clock = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

/** «Autopiloto · n/4» chip with the trail popover. Hidden when autopilot is off. */
export function AutopilotChip({ task, times, onChanged }: AutopilotChipProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const ap = task.autopilot;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!ap || (ap.state !== "running" && ap.state !== "paused")) return null;
  const paused = ap.state === "paused";
  const at = Math.max(0, STEPS.indexOf((task.phase ?? "") as SpecPhase));
  const act = async (action: "off" | "resume") => {
    setBusy(true);
    try {
      await api.setAutopilot(task.key, action);
      setOpen(false);
      if (action === "off") pushToast({ text: t("Autopiloto pausado: decides tú el siguiente paso.") });
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="apchip-wrap" ref={wrap}>
      <button
        type="button"
        className={`apchip${paused ? " paused" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {paused ? t("Autopiloto en pausa") : t("Autopiloto · {n}/4", { n: at + 1 })}
      </button>
      {open && (
        <div className="apchip-pop" role="group" aria-label={t("Autopiloto")}>
          <ol className="apchip-trail">
            {STEPS.map((s, i) => {
              const state = i < at ? "done" : i === at ? "current" : "pending";
              return (
                <li key={s} data-state={state}>
                  <span className="apchip-step">{LABEL[s]()}</span>
                  {state === "done" && times?.[s] && <time dateTime={times[s]}>{clock(times[s])}</time>}
                </li>
              );
            })}
          </ol>
          {paused && ap.reason && <p className="apchip-reason">{ap.reason}</p>}
          <p className="apchip-stop">{t("Se detiene si falla la CI, hay una pregunta sin respuesta o al abrir la PR.")}</p>
          {paused ? (
            <Button variant="secondary" size={28} icon="pause" disabled={busy} onClick={() => act("resume")}>{t("Reanudar")}</Button>
          ) : (
            <Button variant="secondary" size={28} icon="pause" disabled={busy} onClick={() => act("off")}>{t("Pausar autopiloto")}</Button>
          )}
        </div>
      )}
    </span>
  );
}
