// Tareas: every task with its live status, filtered by phase. A parent task expands to its
// subtasks; the phase can be moved after a confirmation. Follows the live feed.
import { useCallback, useEffect, useState } from "react";
import { api, type SpecPhase, type Task, type TaskStatus } from "../../api";
import { t } from "../../i18n";
import { COLUMNS, columnOf, phaseLabel, type Column } from "../../phases";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { useActionsEnabled, type Live } from "../live";
import { navigate } from "../router";

const STATUS: Record<TaskStatus["type"], () => string> = {
  queued: () => t("En cola"),
  "preparing-workspace": () => t("Preparando"),
  running: () => t("En marcha"),
  "waiting-for-user": () => t("Espera tu respuesta"),
  "paused-by-limit": () => t("En pausa por el límite"),
  done: () => t("Hecha"),
  failed: () => t("Fallida"),
  "setup-failed": () => t("Falló el setup"),
};

const PHASES: SpecPhase[] = ["specify", "plan", "implement", "review"];
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Tasks({ live }: { live: Live | null }) {
  const enabled = useActionsEnabled();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [filter, setFilter] = useState<Column | "all">("all");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<Task | null>(null);

  const load = useCallback(async () => {
    try {
      setTasks(await api.tasks());
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, []);

  useEffect(() => {
    void load();
    return live?.onEvent((type) => {
      if (type === "tasks" || type === "sessions" || type === "resync") void load();
    });
  }, [live, load]);

  const all = tasks ?? [];
  const keys = new Set(all.map((x) => x.key));
  const top = all.filter((x) => !x.parent_task || !keys.has(x.parent_task));
  const shown = top.filter((x) => filter === "all" || columnOf(x) === filter);
  const subs = (key: string) => all.filter((x) => x.parent_task === key);

  const row = (task: Task, sub = false) => (
    <li key={task.key} className={`m-task${sub ? " sub" : ""}`}>
      <button type="button" className="m-task-open" onClick={() => navigate({ name: "task", key: task.key })}>
        <strong>{task.title}</strong>
        <span className="m-muted">
          {task.key} · <span className="m-status">{STATUS[task.status.type]()}</span> · {phaseLabel(columnOf(task))}
        </span>
      </button>
      <div className="m-actions">
        {task.status.type !== "queued" && task.status.type !== "done" && (
          <button type="button" className="btn" disabled={!enabled} onClick={() => setMoving(task)}>
            {t("Cambiar fase")}
          </button>
        )}
        {task.kind === "parent_task" && (
          <button
            type="button"
            className="btn"
            aria-expanded={open.has(task.key)}
            onClick={() =>
              setOpen((s) => {
                const n = new Set(s);
                if (!n.delete(task.key)) n.add(task.key);
                return n;
              })
            }
          >
            {t("Subtareas")} ({subs(task.key).length})
          </button>
        )}
      </div>
      {open.has(task.key) && <ul className="m-list">{subs(task.key).map((s) => row(s, true))}</ul>}
    </li>
  );

  return (
    <section className="m-tasks">
      <div className="m-filter" role="group" aria-label={t("Filtro")}>
        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
          {t("Todo")}
        </button>
        {COLUMNS.map((c) => (
          <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
            {phaseLabel(c.id)}
          </button>
        ))}
      </div>
      {error && <p className="m-error" role="alert">{error}</p>}
      {tasks && shown.length === 0 && <p className="m-empty">{t("No hay tareas.")}</p>}
      <ul className="m-list">{shown.map((x) => row(x))}</ul>
      {moving && (
        <PhaseSheet
          task={moving}
          enabled={enabled}
          onClose={() => setMoving(null)}
          onMoved={() => {
            setMoving(null);
            void load();
          }}
        />
      )}
    </section>
  );
}

function PhaseSheet({ task, enabled, onClose, onMoved }: { task: Task; enabled: boolean; onClose: () => void; onMoved: () => void }) {
  const [phase, setPhase] = useState<SpecPhase | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const move = async () => {
    if (!phase || busy) return;
    setBusy(true);
    try {
      await api.setPhase(task.key, phase);
      onMoved();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  return (
    <ConfirmSheet
      title={t("Mover {key} a otra fase", { key: task.key })}
      confirmLabel={t("Mover")}
      onConfirm={() => void move()}
      onCancel={onClose}
      busy={busy}
      disabled={!enabled || !phase}
      error={error}
    >
      <div className="m-choices">
        {PHASES.map((p) => (
          <label key={p}>
            <input type="radio" name="phase" checked={phase === p} onChange={() => setPhase(p)} />
            {phaseLabel(p)}
          </label>
        ))}
      </div>
    </ConfirmSheet>
  );
}
