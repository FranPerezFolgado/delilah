// The Detalles tab: PR and CI, autopilot, saving mode, the Jira ticket (read-only), mark done /
// reopen with an Undo, and stopping the agent behind a confirmation.
import { useEffect, useState } from "react";
import { api, type PullRequest, type Session, type Task } from "../../api";
import { t } from "../../i18n";
import { useActionsEnabled } from "../live";
import { ConfirmSheet } from "./ConfirmSheet";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/;

const CI: Record<string, () => string> = {
  success: () => t("CI correcto"),
  failure: () => t("CI fallando"),
  pending: () => t("CI en curso"),
  none: () => t("Sin CI"),
};
const PR_STATE: Record<string, () => string> = {
  open: () => t("Abierta"),
  merged: () => t("Fusionada"),
  closed: () => t("Cerrada"),
};

interface Props {
  task: Task;
  /** The task's primary Claude session, if it has one. */
  session: Session | null;
  /** Called with the task the daemon returned after a change. */
  onChanged: (task?: Task) => void;
}

export function Details({ task, session, onChanged }: Props) {
  const enabled = useActionsEnabled();
  const [prs, setPrs] = useState<PullRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<{ text: string; run: () => Promise<Task> } | null>(null);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    api.taskPrs(task.key).then(
      (r) => setPrs(r.prs),
      () => setPrs([]),
    );
  }, [task.key]);

  const act = async (run: () => Promise<Task>, then?: { text: string; undo: () => Promise<Task> }) => {
    if (busy) return;
    setBusy(true);
    setUndo(null);
    try {
      const next = await run();
      setError(null);
      if (then) setUndo({ text: then.text, run: then.undo });
      onChanged(next);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const isDone = task.status.type === "done";
  const key = task.key;
  const ap = task.autopilot ?? null;
  const off = !enabled || busy;

  return (
    <section className="m-details">
      {error && <p className="m-error" role="alert">{error}</p>}
      {undo && (
        <p className="m-toast" role="status">
          {undo.text}{" "}
          <button type="button" className="btn" disabled={off} onClick={() => void act(undo.run)}>
            {t("Deshacer")}
          </button>
        </p>
      )}

      <h3>{t("PR y CI")}</h3>
      {prs && prs.length === 0 && <p className="m-muted">{t("Sin PR todavía.")}</p>}
      <ul className="m-list">
        {prs?.map((p) => (
          <li key={p.id}>
            <a href={p.url} target="_blank" rel="noopener noreferrer">
              {p.repo === "." ? "" : `${p.repo} `}#{p.number}
            </a>
            {p.snapshot && (
              <span className="m-muted">
                {" "}
                {PR_STATE[p.snapshot.state]?.() ?? p.snapshot.state} · {CI[p.snapshot.ci]?.() ?? p.snapshot.ci}
              </span>
            )}
          </li>
        ))}
      </ul>

      <h3>{t("Ajustes")}</h3>
      <label className="m-switch">
        <input
          type="checkbox"
          checked={!!ap && ap.state !== "done"}
          disabled={off}
          onChange={(e) => void act(() => api.setAutopilot(key, e.target.checked ? "on" : "off"))}
        />
        {t("Autopiloto")}
      </label>
      {ap?.state === "paused" && (
        <p className="m-muted">
          {t("Autopiloto en pausa")}
          {ap.reason ? `: ${ap.reason}` : ""}{" "}
          <button type="button" className="btn" disabled={off} onClick={() => void act(() => api.setAutopilot(key, "resume"))}>
            {t("Reanudar autopiloto")}
          </button>
        </p>
      )}
      <label className="m-switch">
        <input
          type="checkbox"
          checked={task.saving_mode}
          disabled={off}
          onChange={(e) => void act(() => api.setSavingMode(key, e.target.checked))}
        />
        {t("Modo ahorro")}
      </label>

      {JIRA_KEY.test(key) && (
        <>
          <h3>{t("Ticket de Jira")}</h3>
          <p>
            <strong>{key}</strong> {task.title}
          </p>
          {task.notes && <p className="m-muted">{task.notes}</p>}
        </>
      )}

      <div className="m-actions">
        {isDone ? (
          <button type="button" className="btn" disabled={off} onClick={() => void act(() => api.reopen(key), { text: t("Tarea reabierta."), undo: () => api.done(key) })}>
            {t("Reabrir")}
          </button>
        ) : (
          <button type="button" className="btn" disabled={off} onClick={() => void act(() => api.done(key), { text: t("Tarea marcada como hecha."), undo: () => api.reopen(key) })}>
            {t("Marcar como hecha")}
          </button>
        )}
        {session && session.live && (
          <button type="button" className="btn m-danger" disabled={off} onClick={() => setStopping(true)}>
            {t("Parar el agente")}
          </button>
        )}
      </div>

      {stopping && session && (
        <StopSheet
          session={session}
          enabled={enabled}
          onClose={() => setStopping(false)}
          onStopped={() => {
            setStopping(false);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function StopSheet({ session, enabled, onClose, onStopped }: { session: Session; enabled: boolean; onClose: () => void; onStopped: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = async () => {
    setBusy(true);
    try {
      await api.stopSession(session.id);
      onStopped();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  return (
    <ConfirmSheet
      title={t("¿Parar el agente?")}
      confirmLabel={t("Parar")}
      onConfirm={() => void stop()}
      onCancel={onClose}
      busy={busy}
      disabled={!enabled}
      error={error}
    >
      <p>{t("El agente deja de trabajar en esta tarea. Podrás volver a escribirle.")}</p>
    </ConfirmSheet>
  );
}
