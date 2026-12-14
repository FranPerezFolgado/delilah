import { useEffect, useState } from "react";
import { api, type Session, type Task } from "../api";
import { chainOf, stepLabel, type ChainState, type ChainStep } from "../chain";
import { t } from "../i18n";
import { HandoffActions } from "./HandoffActions";
import "./SessionChain.css";

const MARKS: Record<ChainState, string> = { done: "✓", active: "●", pending: "○", waiting: "⏳" };
const STATES: Record<ChainState, string> = {
  done: "terminada",
  active: "en curso",
  pending: "pendiente",
  waiting: "esperando",
};

interface Props {
  task: Task;
  sessions: Session[];
  /** Shows a session's tab. */
  onOpenSession: (sessionId: string) => void;
  onChanged: () => void;
}

/** One step of the chain: its mark, name and Abrir/Reabrir. Also the rows of the phase popover. */
export function SessionChainRow({
  chain: c,
  first = false,
  onOpen,
  onReopen,
}: {
  chain: ChainStep;
  first?: boolean;
  onOpen: (sessionId: string) => void;
  onReopen: (s: Session) => void;
}) {
  const label = stepLabel(c.step);
  const s = c.session;
  return (
    <div className={`chain-step is-${c.state}`} role="listitem" aria-label={`${label}, ${t(STATES[c.state])}`}>
      {!first && <span className="chain-arrow" aria-hidden="true">→</span>}
      <span className="chain-mark" aria-hidden="true">{MARKS[c.state]}</span>
      <span className="chain-name">{label}</span>
      {c.state === "active" && s && (
        <button className="btn btn-ghost" onClick={() => onOpen(s.id)}>
          {t("Abrir")}
        </button>
      )}
      {c.state === "done" && s && (
        <button className="btn btn-ghost" onClick={() => (s.live ? onOpen(s.id) : onReopen(s))}>
          {s.live ? t("Abrir") : t("Reabrir")}
        </button>
      )}
    </div>
  );
}

/** The steps of a saving-mode task, each in its own session: done, current, waiting for
 *  the handoff, or still to come. Renders nothing without saving mode. */
export function SessionChain({ task, sessions, onOpenSession, onChanged }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [hasPreview, setHasPreview] = useState(false);
  const [prLinked, setPrLinked] = useState(false);
  const autopilot = !!task.autopilot;
  const done = task.autopilot?.state === "done";

  // The preview step exists only if the project has a command; the PR step is done once linked.
  useEffect(() => {
    if (!autopilot || !task.saving_mode) return;
    let live = true;
    api.projects().then((ps) => live && setHasPreview(!!ps.find((p) => p.name === task.project)?.preview_command)).catch(() => {});
    api.taskPrs(task.key).then((r) => live && setPrLinked(r.prs.some((p) => p.replaced_by == null))).catch(() => {});
    return () => {
      live = false;
    };
  }, [autopilot, done, task.saving_mode, task.project, task.key]);

  const chain = chainOf(task, sessions, { hasPreview, prLinked });
  if (!chain) return null;

  const reopen = async (s: Session) => {
    setError(null);
    try {
      await api.reopenSession(s.id);
      onChanged();
      onOpenSession(s.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="chain" role="list" aria-label={t("Modo ahorro")}>
      {chain.map((c, i) => (
        <SessionChainRow key={c.step} chain={c} first={i === 0} onOpen={onOpenSession} onReopen={reopen} />
      ))}
      {/* In a row of its own, so the banner doesn't break the steps' line; chainOf leaves one step waiting. */}
      {chain.some((c) => c.state === "waiting") && (
        <div className="chain-actions">
          <HandoffActions task={task.key} handoff={task.handoff} autopilot={task.autopilot} onDone={onChanged} />
        </div>
      )}
      {error && <div className="error selectable">{error}</div>}
    </div>
  );
}
