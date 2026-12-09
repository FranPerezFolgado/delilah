import { useEffect, useId, useState } from "react";
import { api, type JiraImportPreview, type JiraImportRow, type PullRequest, type SubtaskSummary, type Task } from "../api";
import { t, tn } from "../i18n";
import { Button, Notice, StatusBadge, useDismissal } from "./ui";
import { JiraImportDialog } from "./JiraImportDialog";
import "./SubtaskList.css";

interface Props {
  /** The parent task. */
  task: Task;
  /** Opens a subtask. */
  onOpenTask?: (key: string) => void;
  /** «Nueva subtarea»: opens the new task dialog for this parent task. */
  onNewSubtask?: (parent: Task) => void;
  onError?: (e: unknown) => void;
  /** Goes to the Jira view's connect form. */
  onConnectJira?: () => void;
  /** The parent task's PRs; undefined until they are loaded. */
  prs?: PullRequest[];
  /** Shows the PR tab. */
  onOpenPr?: () => void;
  /** Opens the Changes of the integration branch. */
  onViewChanges?: () => void;
  /** After a PR is marked ready (the caller refreshes). */
  onChanged?: () => void;
}

const prLabel = (state: NonNullable<SubtaskSummary["pr"]>["state"]) =>
  state === "merged" ? t("PR integrado") : state === "closed" ? t("PR cerrado") : state === "draft" ? t("PR en borrador") : t("PR abierto");

/** "N de M subtareas integradas", or "0 subtareas" when none counts. */
export function progressLabel(task: Pick<Task, "subtask_progress">): string {
  const p = task.subtask_progress;
  return !p || p.counted === 0 ? t("0 subtareas") : t("{merged} de {counted} subtareas integradas", { merged: p.merged, counted: p.counted });
}

/** A parent task's own screen: the summary of what it integrates, its actions, and its subtasks
 *  (state, PR state and the ones dropped, archived unmerged). */
export function SubtaskList({ task, onOpenTask, onNewSubtask, onError, prs, onOpenPr, onViewChanges, onChanged, onConnectJira }: Props) {
  const whyNotReady = useId();
  const [subtasks, setSubtasks] = useState<SubtaskSummary[] | null>(null);
  // Reload when the parent task changes (its progress moves when a subtask merges or is added).
  const p = task.subtask_progress;
  const [preview, setPreview] = useState<JiraImportPreview | null>(null);
  const [adding, setAdding] = useState(false);
  const [check, setCheck] = useState(0);
  const stamp = p ? `${p.merged}/${p.counted}/${p.dropped}` : "";
  useEffect(() => {
    let stale = false;
    api
      .subtasks(task.key)
      .then((list) => !stale && setSubtasks(list))
      .catch((e) => !stale && onError?.(e));
    return () => {
      stale = true;
    };
  }, [task.key, stamp]);

  // The Jira preview never blocks the list; failures are silent (the list is the truth).
  useEffect(() => {
    let stale = false;
    api
      .jiraImportPreview(task.key)
      .then((p) => !stale && setPreview(p))
      .catch(() => !stale && setPreview(null));
    return () => {
      stale = true;
    };
  }, [task.key, stamp, check]);

  const rows: JiraImportRow[] = preview?.linked ? preview.subtasks : [];
  const fresh = rows.filter((r) => (r.action === "create" || r.action === "attach") && !r.skipped).length;
  const [bannerHidden, closeBanner] = useDismissal(fresh > 0 ? String(fresh) : null);
  const jiraStatus = new Map(rows.filter((r) => r.action === "linked").map((r) => [r.key, r.status]));
  const gone = new Set(preview?.linked ? preview.gone.map((g) => g.key) : []);
  const skipped = rows.filter((r) => (r.action === "create" || r.action === "attach") && r.skipped);
  const undo = (key: string) =>
    api
      .jiraImport(task.key, { add: [], skip: [], unskip: [key] })
      .then(() => setCheck((n) => n + 1))
      .catch((e) => onError?.(e));

  const drafts = (prs ?? []).filter((pr) => pr.snapshot?.draft && pr.snapshot.state === "open");
  const ready = !!p?.ready;
  // One draft is marked here; with several, the PR tab is where each one is chosen.
  const markReady = () => {
    if (drafts.length > 1) onOpenPr?.();
    else api.markReady(task.key, drafts[0].id).then(() => onChanged?.()).catch((e) => onError?.(e));
  };

  return (
    <section className="subtasks" aria-label={t("Subtareas")}>
      <div className="subtasks-card">
        <strong>{progressLabel(task)}</strong>
        <span className="muted">{t("Sin agente: la tarea padre solo integra")}</span>
        {task.branch && <span className="mono selectable subtasks-branch">{task.branch}</span>}
        <progress
          className="subtasks-bar"
          aria-label={progressLabel(task)}
          aria-valuemin={0}
          aria-valuenow={p?.merged ?? 0}
          aria-valuemax={p?.counted ?? 0}
          value={p?.merged ?? 0}
          max={p?.counted || 1}
        />
        <div className="subtasks-actions">
          <Button variant="secondary" size={28} onClick={() => onNewSubtask?.(task)} disabled={!onNewSubtask}>{t("Nueva subtarea")}</Button>
          {prs && prs.length === 0 && onOpenPr && (
            <Button variant="secondary" size={28} onClick={onOpenPr}>{t("Abrir PR (borrador)")}</Button>
          )}
          {drafts.length > 0 && (
            <Button variant="secondary" size={28} disabled={!ready} aria-describedby={ready ? undefined : whyNotReady} onClick={markReady}>
              {t("Marcar PR como lista")}
            </Button>
          )}
          {onViewChanges && (
            <Button variant="ghost" size={28} icon="diff" onClick={onViewChanges}>{t("Abrir cambios")}</Button>
          )}
        </div>
        {drafts.length > 0 && !ready && (
          <span id={whyNotReady} className="muted">{t("Disponible cuando todas las subtareas estén integradas.")}</span>
        )}
      </div>
      <header className="subtasks-hd">
        <h2 className="sec">{t("Subtareas")}</h2>
        <span className="subtasks-grow" />
        <Button variant="secondary" size={28} onClick={() => setCheck((n) => n + 1)}>{t("Comprobar Jira")}</Button>
      </header>
      {fresh > 0 && !bannerHidden && (
        <Notice className="subtasks-banner" role="status" onClose={closeBanner}>
          <span>{tn(fresh, "{n} subtarea nueva de Jira", "{n} subtareas nuevas de Jira")}</span>
          <Button variant="secondary" size={28} onClick={() => setAdding(true)}>{t("Añadir")}</Button>
        </Notice>
      )}
      {preview && !preview.linked && preview.reason === "not-connected" && <p className="muted subtasks-note">{t("Jira no está conectado.")}</p>}
      {subtasks && subtasks.length === 0 && <p className="muted">{t("Aún no hay subtareas.")}</p>}
      <ul className="subtasks-list">
        {(subtasks ?? []).map((s) => (
          <li key={s.key} className={`subtask${s.dropped ? " dropped" : ""}`}>
            <button type="button" className="th-link mono" onClick={() => onOpenTask?.(s.key)}>{s.key}</button>
            <span className="trunc subtasks-title">{s.title}</span>
            {s.dropped ? <span className="badge neutral">{t("descartada")}</span> : <StatusBadge status={s.status} />}
            {jiraStatus.has(s.key) && <span className="badge neutral subtasks-jira">{jiraStatus.get(s.key)}</span>}
            {gone.has(s.key) && <span className="badge neutral subtasks-jira">{t("ya no está en Jira")}</span>}
            {s.pr && (
              <a className="muted" href={s.pr.url} target="_blank" rel="noreferrer">{prLabel(s.pr.state)}</a>
            )}
          </li>
        ))}
      </ul>
      {skipped.length > 0 && (
        <div className="subtasks-skipped">
          <p className="muted">{t("Omitidas ({n})", { n: skipped.length })}</p>
          <ul className="subtasks-list">
            {skipped.map((r) => (
              <li key={r.key} className="subtask">
                <span className="mono">{r.key}</span>
                <span className="trunc subtasks-title">{r.title}</span>
                <Button variant="secondary" size={28} aria-label={t("Deshacer {key}", { key: r.key })} onClick={() => undo(r.key)}>{t("Deshacer")}</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {adding && (
        <JiraImportDialog
          issueKey={task.key}
          mode="add"
          onClose={() => setAdding(false)}
          onDone={() => setCheck((n) => n + 1)}
          onConnectJira={onConnectJira}
        />
      )}
    </section>
  );
}
