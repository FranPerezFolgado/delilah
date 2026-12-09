import { useState } from "react";
import { api, ApiError, taskKind, type SpecPhase, type Task } from "../api";
import { t } from "../i18n";
import { Button, ConfirmDialog, IconButton, Menu, Notice, pushToast, type MenuItem } from "./ui";
import { DeleteTaskDialog } from "./DeleteTaskDialog";
import "./TaskMenu.css";

type ReopenPhase = Extract<SpecPhase, "implement" | "review">;

export interface TaskMenuProps {
  task: Task;
  /** Opens «Oficina de la tarea» (the caller owns where it shows). */
  onOpenOffice: () => void;
  /** Something changed on the daemon: reload the task. */
  onChanged: () => void;
  /** The task is gone (deleted for good). */
  onDeleted?: (key: string) => void;
  /** Ahorro on/off (the caller owns how it is saved). */
  onSavingMode?: (on: boolean) => void;
  /** The PR is already merged: «Marcar como hecha» then cannot be undone. */
  prMerged?: boolean;
  /** Reports an error the menu could not handle itself. */
  onError?: (message: string) => void;
}

const isDone = (task: Task) => task.status.type === "done";
const UNDO_MS = 8000;

/** Reopens a task into a phase with the existing daemon actions: reopen, then set the phase.
 *  A parent task has no agent and no phase: it is only reopened. */
export async function reopenInto(task: Pick<Task, "key" | "kind">, phase: SpecPhase) {
  await api.reopen(task.key);
  if (taskKind(task) !== "parent_task") await api.setPhase(task.key, phase);
}

/** Reopen targets offered for a task: only when it is done or already in a later phase. */
export function reopenTargets(task: Task): ReopenPhase[] {
  if (isDone(task)) return ["implement", "review"];
  if (task.phase === "review") return ["implement"];
  return [];
}

const PHASE_LABEL = (p: ReopenPhase) => (p === "implement" ? t("Reabrir tarea en Implementar") : t("Reabrir tarea en Revisión"));

/** The ⋯ menu of the task header. */
export function TaskMenu({ task, onOpenOffice, onChanged, onDeleted, onSavingMode, prMerged, onError }: TaskMenuProps) {
  const [deleting, setDeleting] = useState(false);
  const [keeps, setKeeps] = useState<string | null>(null);
  const autopilotOn = task.autopilot?.state === "running" || task.autopilot?.state === "paused";

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onChanged();
    } catch (e) {
      const message = e instanceof ApiError || e instanceof Error ? e.message : String(e);
      if (onError) onError(message);
      else pushToast({ text: message, kind: "error" });
    }
  };

  const markDone = () =>
    run(async () => {
      const previous = (task.phase as SpecPhase | null) ?? "implement";
      await api.done(task.key);
      if (prMerged) return;
      pushToast({
        text: t("{key} marcada como hecha", { key: task.key }),
        ttl: UNDO_MS,
        action: {
          label: t("Deshacer"),
          run: () => {
            reopenInto(task, previous)
              .then(onChanged)
              .catch(() => pushToast({ text: t("No se pudo deshacer: el workspace ya no está."), kind: "error" }));
          },
        },
      });
    });

  const archive = (force: boolean) =>
    run(async () => {
      try {
        await api.archive(task.key, force);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && !force && e.reason !== "live-subtasks") setKeeps(e.message);
        else throw e;
      }
    });

  const copyBranch = () => {
    if (task.branch) navigator.clipboard?.writeText(task.branch).catch(() => {});
  };

  const kind = taskKind(task);
  const parent = kind === "parent_task";
  // The daemon only moves tasks that have not started: shown disabled, saying why.
  const cannotMove = (label: string): MenuItem => ({
    label,
    disabled: true,
    shortcut: t("ya empezada"),
    title: t("Solo se puede mover una tarea que no ha empezado"),
    onSelect: () => {},
  });

  const items: MenuItem[] = [];
  if (!isDone(task)) items.push({ label: t("Marcar como hecha"), onSelect: markDone });
  if (parent) {
    if (isDone(task)) items.push({ label: t("Reabrir tarea"), onSelect: () => void run(() => api.reopen(task.key)) });
  } else {
    for (const p of reopenTargets(task)) items.push({ label: PHASE_LABEL(p), onSelect: () => void run(() => reopenInto(task, p)) });
    items.push({ label: t("Oficina de la tarea"), onSelect: onOpenOffice });
  }
  items.push({ label: t("Copiar nombre de rama"), onSelect: copyBranch, disabled: !task.branch });
  if (!parent) {
    items.push({
      label: t("Autopiloto"),
      shortcut: autopilotOn ? "✓" : undefined,
      onSelect: () => void run(() => api.setAutopilot(task.key, autopilotOn ? "off" : "on")),
    });
    items.push({
      label: t("Ahorro"),
      shortcut: task.saving_mode || autopilotOn ? "✓" : undefined,
      disabled: autopilotOn || !onSavingMode,
      title: autopilotOn ? t("Ahorro queda activado mientras el autopiloto está encendido") : undefined,
      onSelect: () => onSavingMode?.(!task.saving_mode),
    });
  }
  if (kind === "normal") {
    if (!isDone(task)) items.push({ label: t("Convertir en tarea padre"), onSelect: () => void run(() => api.makeParentTask(task.key)) });
    items.push(cannotMove(t("Adjuntar a tarea padre…")));
  }
  if (kind === "subtask" && task.parent_task) items.push(cannotMove(t("Separar de {key}", { key: task.parent_task })));
  items.push({ label: t("Archivar"), onSelect: () => void archive(false) });
  // Last, apart: the Menu has no separator, so the danger colour sets it off.
  items.push({ label: t("Eliminar tarea…"), danger: true, onSelect: () => setDeleting(true) });

  return (
    <>
      <Menu trigger={(p) => <IconButton icon="more" label={t("Más acciones")} {...p} />} items={items} />
      {deleting && (
        <DeleteTaskDialog
          task={task}
          onClose={() => setDeleting(false)}
          onDeleted={(key) => {
            setDeleting(false);
            onDeleted?.(key);
            onChanged();
          }}
        />
      )}
      {keeps && (
        <ConfirmDialog
          title={t("Archivar workspace")}
          body={keeps}
          action={t("Archivar igualmente (se pierde lo no subido)")}
          danger
          onClose={() => setKeeps(null)}
          onConfirm={() => {
            setKeeps(null);
            void archive(true);
          }}
        />
      )}
    </>
  );
}

/** «Tarea hecha» banner of a done task, with the two Reabrir actions (one for a parent task,
 *  which has no phases; `reopenInto` ignores the phase for it). */
export function TaskDoneBanner({ parent, onReopen, onClose }: { parent?: boolean; onReopen: (phase: ReopenPhase) => void; onClose: () => void }) {
  return (
    <Notice className="tmn-done" role="status" onClose={onClose}>
      <span className="tmn-done-t">{t("Tarea hecha")}</span>
      {parent ? (
        <Button variant="secondary" size={28} onClick={() => onReopen("implement")}>{t("Reabrir tarea")}</Button>
      ) : (
        <>
          <Button variant="secondary" size={28} onClick={() => onReopen("implement")}>{t("Reabrir en Implementar")}</Button>
          <Button variant="secondary" size={28} onClick={() => onReopen("review")}>{t("Reabrir en Revisión")}</Button>
        </>
      )}
    </Notice>
  );
}
