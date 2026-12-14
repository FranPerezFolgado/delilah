import { useRef, useState, type ReactNode } from "react";
import { api, taskKind, type PrSnapshot, type Session, type SpecPhase, type SpecSummary, type Task } from "../api";
import { t } from "../i18n";
import { keyOf } from "../shortcuts";
import { relativeTime } from "../time";
import { COMPACT_MAIN, useContainerWidth } from "../useWidth";
import { AutopilotChip } from "./AutopilotChip";
import { PhaseIndicator } from "./PhaseIndicator";
import { reopenInto, TaskDoneBanner, TaskMenu } from "./TaskMenu";
import { Button, IconButton, PrChip, StatusBadge } from "./ui";
import "./TaskHeader.css";

export interface TaskHeaderProps {
  task: Task;
  /** The task's spec, for the phase shown in the indicator. */
  spec?: SpecSummary;
  /** The task's sessions: the phase popover lists them. */
  sessions?: Session[];
  /** The key of the task that owns the workspace (rename, phase, autopilot). */
  owner: string;
  hasWorkspace: boolean;
  showTree: boolean;
  onToggleTree: () => void;
  /** Row 2, left: the tab strip. */
  tabs?: ReactNode;
  /** The SessionViewSwitch for the open session; the caller leaves it out on the Tarea tab and plain terminals. */
  sessionSwitch?: ReactNode;
  /** Shows a live session's tab / a finished session's read-only tab. */
  onOpenSession?: (sessionId: string) => void;
  onViewSession?: (sessionId: string) => void;
  /** ⋯ → «Oficina de la tarea». */
  onOpenOffice?: () => void;
  onSavingMode: (on: boolean) => void;
  /** Linked PR and when the task was marked done, for the done variant. */
  pr?: { number: number; snapshot?: PrSnapshot | null } | null;
  doneAt?: string | null;
  /** After a rename or phase change (the caller refreshes the task). */
  onChanged: () => void;
  onDeleted?: (key: string) => void;
  onError: (message: string) => void;
  /** Goes to a task (a subtask's parent task). */
  onOpenTask?: (key: string) => void;
  /** The parent task's integration branch is not on the remote: offers to push it again. */
  branchMissing?: boolean;
}

/** The task screen's header, in two rows. Row 1: key, one-line title, status, agent, phase,
 *  Autopilot chip and the ⋯ menu; a subtask adds the way to its parent task, and a parent task
 *  shows its progress instead of the agent's controls. Row 2: the tabs and, fixed to the right, the session switch
 *  and the context-panel toggle. Compact when the main area (not the window) is narrow. */
export function TaskHeader(p: TaskHeaderProps) {
  const { task, owner } = p;
  const root = useRef<HTMLDivElement>(null);
  const compact = useContainerWidth(root) <= COMPACT_MAIN;
  const [editing, setEditing] = useState<string | null>(null);
  // The «Tarea hecha» banner is closed for this task until it is done again.
  const [bannerClosed, setBannerClosed] = useState<string | null>(null);
  const done = task.status.type === "done";
  const fail = (e: unknown) => p.onError(e instanceof Error ? e.message : String(e));

  const save = () => {
    const title = (editing ?? "").trim();
    setEditing(null);
    if (!title || title === task.title) return;
    api.updateTask(owner, { title }).then(p.onChanged).catch(fail);
  };
  const restore = () => {
    if (task.previous_title) api.updateTask(owner, { title: task.previous_title }).then(p.onChanged).catch(fail);
  };

  const kind = taskKind(task);
  const parent = kind === "parent_task";
  // The parent task whose branch would be pushed: this task, or a subtask's parent task.
  const parentKey = parent ? task.key : task.parent_task;
  const pushBranch = () => {
    if (parentKey) api.pushBranch(parentKey).then(p.onChanged).catch(fail);
  };

  // A technical reason (git paths and the like) goes behind a disclosure, not into the header.
  const reason = task.status.type === "failed" || task.status.type === "setup-failed" ? task.status.reason : null;

  return (
    <div className={`th${compact ? " compact" : ""}`} ref={root} data-tauri-drag-region role="group" aria-label={t("Cabecera de la tarea")}>
      <div className="th-r1" data-tauri-drag-region>
        {kind === "subtask" && task.parent_task && (
          <span className="th-parent">
            <button
              type="button"
              className="th-link mono"
              aria-label={t("Subtarea de {key}", { key: task.parent_task })}
              title={t("Subtarea de {key}", { key: task.parent_task })}
              onClick={() => p.onOpenTask?.(task.parent_task!)}
            >
              ↳ {task.parent_task}
            </button>
          </span>
        )}
        <span className="th-key mono">{task.key}</span>
        {editing === null ? (
          <h1 className="th-title" data-tauri-drag-region title={`${task.title}\n${t("Clic para renombrar")}`} onClick={() => setEditing(task.title)}>
            {task.title}
          </h1>
        ) : (
          <input
            className="th-edit"
            autoFocus
            aria-label={t("Título de la tarea")}
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            onBlur={() => setEditing(null)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              else if (e.key === "Escape") setEditing(null);
            }}
          />
        )}
        {task.previous_title && (
          <span className="th-before">
            <span className="th-before-text" title={task.previous_title}>{t("Antes: {title}", { title: task.previous_title })}</span>
            <span className="th-before-sep" aria-hidden="true">·</span>
            <button type="button" className="th-link" title={task.previous_title} onClick={restore}>{t("Restaurar")}</button>
          </span>
        )}
        {parent ? (
          <span className="badge neutral th-progress">
            {task.subtask_progress?.counted
              ? t("Tarea padre · {merged}/{counted}", { merged: task.subtask_progress.merged, counted: task.subtask_progress.counted })
              : t("Tarea padre · 0 subtareas")}
          </span>
        ) : (
          <StatusBadge status={task.status} />
        )}
        {reason && (
          <details className="th-reason">
            <summary>{t("Detalles")}</summary>
            <pre className="selectable">{reason}</pre>
          </details>
        )}
        {!parent && <span className="th-agent muted" title={t("Agente")}>{t("Claude")}</span>}
        {p.branchMissing && parentKey && (
          <Button variant="secondary" size={28} onClick={pushBranch}>{t("Volver a subir la rama")}</Button>
        )}
        {done && (
          <>
            {p.pr && <PrChip pr={p.pr} />}
            {p.doneAt && <span className="th-when">{relativeTime(p.doneAt)}</span>}
          </>
        )}
        {!parent && (
          <>
            <PhaseIndicator
              task={task}
              spec={p.spec}
              sessions={p.sessions ?? []}
              onOpenSession={(id) => p.onOpenSession?.(id)}
              onViewSession={(id) => p.onViewSession?.(id)}
              onChanged={p.onChanged}
            />
            <AutopilotChip task={task} onChanged={p.onChanged} />
          </>
        )}
        <TaskMenu
          task={task}
          onOpenOffice={() => p.onOpenOffice?.()}
          onChanged={p.onChanged}
          onDeleted={p.onDeleted}
          onSavingMode={p.onSavingMode}
          prMerged={p.pr?.snapshot?.state === "merged"}
          onError={p.onError}
        />
      </div>
      <div className="th-r2">
        <div className="th-tabs">{p.tabs}</div>
        <div className="th-end">
          {!parent && p.sessionSwitch}
          {p.hasWorkspace && (
            <IconButton
              label={t("Árbol de archivos")}
              title={t("Árbol de archivos ({key})", { key: keyOf("toggle-tree") })}
              icon="sidebar"
              pressed={p.showTree}
              onClick={p.onToggleTree}
            />
          )}
        </div>
      </div>
      {done && bannerClosed !== task.key && (
        <TaskDoneBanner
          parent={parent}
          onClose={() => setBannerClosed(task.key)}
          onReopen={(phase: SpecPhase) => void reopenInto(task, phase).then(p.onChanged).catch(fail)}
        />
      )}
    </div>
  );
}
