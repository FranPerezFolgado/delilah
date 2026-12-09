import { useCallback, useEffect, useRef, useState } from "react";
import { taskKind, type Autopilot, type SpecPhase, type PrSummary, type Project, type SpecSummary, type SubtaskProgress, type Task } from "../api";
import { BOARD_COLUMNS, COLUMNS, boardColumnOf, headerPhaseOf } from "../phases";
import { t, tn } from "../i18n";
import { relativeTime } from "../time";
import { tasksUnit, waitingTasks } from "../needsYou";
import { statusOf, type StatusTone } from "../vocab";
import { Button, Count, Icon, PhaseBars, PrChip, Segmented, Skeleton, StatusBadge } from "./ui";
import { FirstRun } from "./FirstRun";
import "./BoardView.css";

interface Props {
  tasks: Task[];
  prs?: PrSummary[];
  specs: Record<string, SpecSummary>;
  projects?: Project[];
  /** From the statusbar: only tasks whose status has this tone. */
  statusFilter?: StatusTone | null;
  onClearStatusFilter?: () => void;
  loading?: boolean;
  /** Task key -> the pending ask's text, for the one-line preview on «Te espera» cards. */
  asks?: Record<string, string>;
  /** Task key -> when it finished (RFC 3339), shown on «Hecha» cards. */
  finished?: Record<string, string>;
  onOpen: (key: string) => void;
  onNewTask: () => void;
  /** Goes to the Inbox; the attention banner shows its action only when given. */
  onOpenInbox?: () => void;
  onAddProject?: () => void;
  onConnectJira?: () => void;
}

const LIMIT = 12;

/** Every task on one board, in the column of its SpecKit phase. */
export function BoardView({
  tasks, prs = [], specs, projects = [], statusFilter, onClearStatusFilter, loading, asks = {}, finished = {},
  onOpen, onNewTask, onOpenInbox, onAddProject = () => {}, onConnectJira = () => {},
}: Props) {
  const [project, setProject] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  // Columns cut off at each edge of the scrolling area, and the waiting tasks inside them.
  const [hidden, setHidden] = useState({ left: 0, right: 0, leftWaiting: 0, rightWaiting: 0 });
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const names = [...new Set([...projects.map((p) => p.name), ...tasks.map((x) => x.project).filter((p): p is string => !!p)])];
  const shown = tasks.filter(
    (x) => (!project || x.project === project) && (!statusFilter || statusOf(x.status).tone === statusFilter),
  );
  const waiting = waitingTasks(tasks);
  const visible = waitingOnly ? shown.filter((x) => statusOf(x.status).tone === "wait") : shown;

  const measure = useCallback(() => {
    const el = boardRef.current;
    if (!el) return;
    const edge = el.scrollLeft + el.clientWidth + 1;
    const h = { left: 0, right: 0, leftWaiting: 0, rightWaiting: 0 };
    for (const c of el.querySelectorAll<HTMLElement>(".col")) {
      const w = Number(c.dataset.waiting ?? 0);
      if (c.offsetLeft + c.offsetWidth > edge) {
        h.right++;
        h.rightWaiting += w;
      } else if (el.scrollLeft > 0 && c.offsetLeft + c.offsetWidth <= el.scrollLeft) {
        h.left++;
        h.leftWaiting += w;
      }
    }
    setHidden((p) => (p.left === h.left && p.right === h.right && p.leftWaiting === h.leftWaiting && p.rightWaiting === h.rightWaiting ? p : h));
  }, []);
  useEffect(() => {
    measure();
    const el = boardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  return (
    <>
      <div className="view-head board-head" data-tauri-drag-region>
        <h1 data-tauri-drag-region>{t("Tareas")}</h1>
        {names.length > 0 && (
          <Segmented
            mode="radio"
            label={t("Filtrar por proyecto")}
            value={project}
            onChange={setProject}
            options={[{ value: "", label: t("Todos") }, ...names.map((n) => ({ value: n, label: n }))]}
          />
        )}
        {statusFilter && (
          <button className="board-chip" onClick={onClearStatusFilter} title={t("Quitar el filtro de estado")}>
            {t("Estado: {status}", { status: statusLabelOfTone(tasks, statusFilter) })}
            <Icon name="close" />
          </button>
        )}
        {waiting > 0 && (
          <button className="board-chip board-waiting" aria-pressed={waitingOnly} onClick={() => setWaitingOnly(!waitingOnly)}>
            {t("{n} esperan", { n: waiting })}
          </button>
        )}
        <span className="grow" />
        <span className="board-more">
        {hidden.left > 0 && (
          <button onClick={() => boardRef.current?.scrollBy({ left: -boardRef.current.clientWidth, behavior: "smooth" })}>
            ‹ {tn(hidden.left, "{n} columna más", "{n} columnas más")}
            {hidden.leftWaiting > 0 && <span className="board-edge-wait"> · {t("{n} esperan", { n: hidden.leftWaiting })}</span>}
          </button>
        )}
        {hidden.right > 0 && (
          <button onClick={() => boardRef.current?.scrollBy({ left: boardRef.current.clientWidth, behavior: "smooth" })}>
            {tn(hidden.right, "{n} columna más", "{n} columnas más")}
            {hidden.rightWaiting > 0 && <span className="board-edge-wait"> · {t("{n} esperan", { n: hidden.rightWaiting })}</span>}
            {" ›"}
          </button>
        )}
        </span>
        <Button variant="primary" icon="plus" onClick={onNewTask}>
          {t("Nueva tarea")}
        </Button>
      </div>
      {loading ? (
        <div className="board-skel" aria-label={t("Cargando las tareas")}>
          <Skeleton lines={4} width="60%" />
        </div>
      ) : (
        <>
          {projects.length === 0 && (
            <FirstRun projects={projects} tasks={tasks} onAddProject={onAddProject} onConnectJira={onConnectJira} onNewTask={onNewTask} />
          )}
          {waiting > 0 && (
            <div className="board-banner" role="status">
              <Icon name="inbox" />
              <span>{tasksUnit(waiting)}</span>
              {onOpenInbox && (
                <Button variant="secondary" size={28} onClick={onOpenInbox}>
                  {t("Ir a la Bandeja")}
                </Button>
              )}
            </div>
          )}
          {projects.length > 0 && tasks.length === 0 && (
            <div className="empty">
              <span>{t("Aún no hay tareas")}</span>
              <Button variant="secondary" size={28} onClick={onNewTask}>{t("Nueva tarea")}</Button>
              <Button variant="secondary" size={28} onClick={onConnectJira}>{t("Traer de Jira")}</Button>
            </div>
          )}
          {tasks.length > 0 && (
        <div className="board-wrap">
        <div className="board" ref={boardRef} onScroll={measure}>
          {BOARD_COLUMNS.map((col) => {
            const cards = visible.filter((x) => boardColumnOf(x, specs[x.key]) === col.id);
            const phase = col.id !== "backlog" && col.id !== "done";
            const folded = phase && cards.length === 0;
            const more = !expanded[col.id] && cards.length > LIMIT ? cards.length - LIMIT : 0;
            return (
              <section className={folded ? "col folded" : "col"} key={col.id} data-waiting={tasks.filter((x) => boardColumnOf(x, specs[x.key]) === col.id && statusOf(x.status).tone === "wait").length} aria-label={t(col.label)}>
                <div className="col-head">
                  <b>{t(col.label)}</b>
                  <Count n={cards.length} showZero={!folded} />
                </div>
                {!folded && (
                  <div className="col-body">
                    {cards.slice(0, more ? LIMIT : undefined).map((x) => (
                      <Card
                        key={x.key}
                        task={x}
                        spec={specs[x.key]}
                        pr={prs.find((p) => p.task === x.key)}
                        ask={asks[x.key]}
                        finishedAt={finished[x.key]}
                        onOpen={onOpen}
                      />
                    ))}
                    {more > 0 && (
                      <button className="col-more" onClick={() => setExpanded({ ...expanded, [col.id]: true })}>
                        {t("{n} más", { n: more })}
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
        {hidden.left > 0 && <div className="board-edge left" aria-hidden="true" />}
        {hidden.right > 0 && <div className="board-edge right" aria-hidden="true" />}
        </div>
          )}
        </>
      )}
    </>
  );
}

const statusLabelOfTone = (tasks: Task[], tone: StatusTone) =>
  statusOf(tasks.find((x) => statusOf(x.status).tone === tone)?.status ?? "backlog").label;

function AutopilotIcon({ autopilot }: { autopilot?: Autopilot | null }) {
  if (!autopilot) return null;
  const label =
    autopilot.state === "paused" ? t("Autopiloto en pausa") : autopilot.state === "done" ? t("PR abierta por autopiloto") : t("Autopiloto");
  const title = autopilot.state === "paused" && autopilot.reason ? `${label}: ${autopilot.reason}` : label;
  return (
    <span className={`kcard-ap ${autopilot.state}`} title={title} role="img" aria-label={title}>
      <Icon name="autopilot" />
    </span>
  );
}

/** A parent task's pill: how many of its counted subtasks are merged. */
function parentText({ merged, counted }: SubtaskProgress): string {
  if (counted === 0) return t("Tarea padre · 0 subtareas");
  const vars = { merged, n: counted };
  return counted === 1 ? t("Tarea padre · {merged}/{n} integrada", vars) : t("Tarea padre · {merged}/{n} integradas", vars);
}

function Card({
  task, spec, pr, ask, finishedAt, onOpen,
}: { task: Task; spec?: SpecSummary; pr?: PrSummary; ask?: string; finishedAt?: string; onOpen: (key: string) => void }) {
  const col = boardColumnOf(task, spec);
  // A parent task has no agent, so no phases to show.
  const bars = col !== "backlog" && col !== "done" && taskKind(task) !== "parent_task";
  const open = () => onOpen(task.key);
  const progress = taskKind(task) === "parent_task" ? task.subtask_progress : undefined;
  const failed = task.status.type === "failed" || task.status.type === "setup-failed";
  const parentOf = task.parent_task ? t("Subtarea de {key}", { key: task.parent_task }) : null;
  return (
    <article className="kcard" aria-label={`${task.key} ${task.title}`}>
      <span className="kcard-top">
        {parentOf && (
          // Above the card's click overlay so the tooltip shows; a click still opens the task.
          <span className="kcard-parent-key" role="img" aria-label={parentOf} title={parentOf} onClick={open}>
            ↳ {task.parent_task!.replace(/^LIBRE-/, "")}
          </span>
        )}
        <span className="kcard-key">{task.key}</span>
        <span className="grow" />
        <AutopilotIcon autopilot={task.autopilot} />
      </span>
      <button className="kcard-open" aria-label={`${task.key} ${task.title}`} title={task.title} onClick={open}>
        <span className="kcard-title">{task.title}</span>
      </button>
      {task.project && <span className="kcard-meta">{task.project}</span>}
      {pr && <PrChip pr={{ number: pr.number, state: pr.state === "merged" ? "merged" : pr.draft ? "draft" : pr.ci === "failure" ? "failing" : "open" }} />}
      {task.status.type === "waiting-for-user" && (
        <span className="kcard-ask">
          {ask && <span className="preview">{ask}</span>}
          <Button
            variant="secondary"
            size={28}
            onClick={open}
          >
            {t("Responder")}
          </Button>
        </span>
      )}
      {col === "done" && finishedAt && <span className="kcard-meta">{relativeTime(finishedAt)}</span>}
      <span className="kcard-foot">
        {progress && <span className="kcard-parent">{parentText(progress)}</span>}
        {(!progress || failed) && <StatusBadge status={task.status} />}
        {bars && <PhaseBars mini labelInTooltip phase={headerPhaseOf(task, spec) ?? (bars && task.status.type !== "setup-failed" ? { column: col as SpecPhase, step: COLUMNS.findIndex((c) => c.id === col) + 1 } : null)} status={task.status} />}
      </span>
    </article>
  );
}
