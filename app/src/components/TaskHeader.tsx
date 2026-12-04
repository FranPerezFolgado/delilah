import { useRef, useState, type ReactNode } from "react";
import { api, taskKind, type PrSnapshot, type Session, type SpecPhase, type SpecSummary, type Task } from "../api";
import { t } from "../i18n";
import { keyOf } from "../shortcuts";
import { COLUMNS, phaseLabel, type HeaderPhase } from "../phases";
import { relativeTime } from "../time";
import { COMPACT_MAIN, useContainerWidth } from "../useWidth";
import { AutopilotControls } from "./AutopilotControls";
import { PreviewControl } from "./PreviewControl";
import { AutopilotChip } from "./AutopilotChip";
import { PhaseIndicator } from "./PhaseIndicator";
import { reopenInto, TaskDoneBanner, TaskMenu } from "./TaskMenu";
import { Button, IconButton, Menu, PhaseBars, PrChip, StatusBadge } from "./ui";
import { progressLabel } from "./SubtaskList";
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
  /** A parent task or a subtask: the one-row header as it was, until spec I. */
  legacy?: boolean;
  /** Legacy only: the phase for the bars, and the Autopilot controls. */
  phase?: HeaderPhase | null;
  autopilotBusy?: boolean;
  onAutopilot?: (action: "on" | "off" | "resume") => void;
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
 *  Autopilot chip and the ⋯ menu. Row 2: the tabs and, fixed to the right, the session switch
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
  // The parent task whose branch would be pushed: this task, or a subtask's parent task.
  const parentKey = kind === "parent_task" ? task.key : task.parent_task;
  const pushBranch = () => {
    if (parentKey) api.pushBranch(parentKey).then(p.onChanged).catch(fail);
  };

  const makeParent = () => api.makeParentTask(task.key).then(p.onChanged).catch(fail);
  // A technical reason (git paths and the like) goes behind a disclosure, not into the header.
  const reason = task.status.type === "failed" || task.status.type === "setup-failed" ? task.status.reason : null;

  if (p.legacy) {
    const phase = p.phase ?? null;
    const bars = <PhaseBars phase={phase} status={task.status} labelInTooltip={compact} />;
    const phases = COLUMNS.filter((c) => c.id !== "done");
    const setPhase = (column: SpecPhase) => api.setPhase(owner, column).then(p.onChanged).catch(fail);
    return (
      <div className={`th th-legacy${compact ? " compact" : ""}`} ref={root} data-tauri-drag-region role="group" aria-label={t("Cabecera de la tarea")}>
        <div className="th-r1" data-tauri-drag-region>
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
          {kind === "subtask" && task.parent_task && (
            <span className="th-parent">
              {t("Subtarea de")}{" "}
              <button type="button" className="th-link mono" onClick={() => p.onOpenTask?.(task.parent_task!)}>{task.parent_task}</button>
            </span>
          )}
          {kind === "parent_task" ? (
            <span className="badge neutral th-progress" title={t("Tarea padre")}>{progressLabel(task)}</span>
          ) : (
            <StatusBadge status={task.status} />
          )}
          {p.branchMissing && parentKey && (
            <Button variant="secondary" size={28} onClick={pushBranch}>{t("Volver a subir la rama")}</Button>
          )}
          {done ? (
            <>
              {p.pr && <PrChip pr={p.pr} />}
              {p.doneAt && <span className="th-when">{relativeTime(p.doneAt)}</span>}
            </>
          ) : phase ? (
            <Menu
              trigger={(m) => (
                <button type="button" className="th-phase" aria-label={t("Cambiar de fase")} {...m}>
                  {bars}
                </button>
              )}
              items={phases.map((c) => ({
                label: `${c.id === phase.column ? "✓ " : ""}${phaseLabel(c.id)}`,
                onSelect: () => setPhase(c.id as SpecPhase),
              }))}
            />
          ) : (
            bars
          )}
          <span className="th-spacer" />
          {p.sessionSwitch}
          {!done && p.onAutopilot && (
            <AutopilotControls
              autopilot={task.autopilot}
              savingMode={task.saving_mode}
              onAutopilot={p.onAutopilot}
              onSavingMode={p.onSavingMode}
              busy={p.autopilotBusy}
              iconOnly={compact}
            />
          )}
          <PreviewControl taskKey={owner} project={task.project} status={task.status} iconOnly={compact} />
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
    );
  }

  return (
    <div className={`th${compact ? " compact" : ""}`} ref={root} data-tauri-drag-region role="group" aria-label={t("Cabecera de la tarea")}>
      <div className="th-r1" data-tauri-drag-region>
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
        {kind === "subtask" && task.parent_task && (
          <span className="th-parent">
            {t("Subtarea de")}{" "}
            <button type="button" className="th-link mono" onClick={() => p.onOpenTask?.(task.parent_task!)}>{task.parent_task}</button>
          </span>
        )}
        {kind === "parent_task" ? (
          <span className="badge neutral th-progress" title={t("Tarea padre")}>{progressLabel(task)}</span>
        ) : (
          <StatusBadge status={task.status} />
        )}
        {reason && (
          <details className="th-reason">
            <summary>{t("Detalles")}</summary>
            <pre className="selectable">{reason}</pre>
          </details>
        )}
        <span className="th-agent muted" title={t("Agente")}>{t("Claude")}</span>
        {kind === "normal" && !done && (
          <Menu
            trigger={(m) => (
              <button type="button" className="th-link" aria-label={t("Tarea padre")} title={t("Tarea padre")} {...m}>⑂</button>
            )}
            items={[{ label: t("Convertir en tarea padre"), onSelect: makeParent }]}
          />
        )}
        {p.branchMissing && parentKey && (
          <Button variant="secondary" size={28} onClick={pushBranch}>{t("Volver a subir la rama")}</Button>
        )}
        {done && (
          <>
            {p.pr && <PrChip pr={p.pr} />}
            {p.doneAt && <span className="th-when">{relativeTime(p.doneAt)}</span>}
          </>
        )}
        <PhaseIndicator
          task={task}
          spec={p.spec}
          sessions={p.sessions ?? []}
          onOpenSession={(id) => p.onOpenSession?.(id)}
          onViewSession={(id) => p.onViewSession?.(id)}
          onChanged={p.onChanged}
        />
        <AutopilotChip task={task} onChanged={p.onChanged} />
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
          {p.sessionSwitch}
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
          onClose={() => setBannerClosed(task.key)}
          onReopen={(phase: SpecPhase) => void reopenInto(task.key, phase).then(p.onChanged).catch(fail)}
        />
      )}
    </div>
  );
}
