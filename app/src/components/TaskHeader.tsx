import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, hhmm, DEFAULT_ANTIGRAVITY_PREFS, taskKind, AGENT_KINDS, type AgentKind, type AgentsStatus, type AntigravityPrefs, type PhaseAgents, type PrSnapshot, type SpecPhase, type Task } from "../api";
import { t } from "../i18n";
import { COLUMNS, phaseLabel, type HeaderPhase } from "../phases";
import { keyOf } from "../shortcuts";
import { relativeTime } from "../time";
import { COMPACT_MAIN, useContainerWidth } from "../useWidth";
import { AutopilotControls } from "./AutopilotControls";
import { PreviewControl } from "./PreviewControl";
import { Button, ConfirmDialog, IconButton, Menu, PhaseBars, PrChip, StatusBadge } from "./ui";
import { progressLabel } from "./SubtaskList";
import "./TaskHeader.css";

export interface TaskHeaderProps {
  task: Task;
  /** The phase for the bars (`headerPhaseOf`); null hides them. */
  phase: HeaderPhase | null;
  /** The key of the task that owns the workspace (preview, rename, phase, autopilot). */
  owner: string;
  hasWorkspace: boolean;
  showTree: boolean;
  onToggleTree: () => void;
  /** The SessionViewSwitch for the open session; the caller leaves it out on the Tarea tab and plain terminals. */
  sessionSwitch?: ReactNode;
  /** A request of the autopilot controls is in flight. */
  autopilotBusy?: boolean;
  onAutopilot: (action: "on" | "off" | "resume") => void;
  onSavingMode: (on: boolean) => void;
  /** Linked PR and when the task was marked done, for the done variant. */
  pr?: { number: number; snapshot?: PrSnapshot | null } | null;
  doneAt?: string | null;
  /** After a rename or phase change (the caller refreshes the task). */
  onChanged: () => void;
  onError: (message: string) => void;
  /** Goes to a task (a subtask's parent task). */
  onOpenTask?: (key: string) => void;
  /** The parent task's integration branch is not on the remote: offers to push it again. */
  branchMissing?: boolean;
}

const AGENT_NAMES: Record<AgentKind, string> = { claude: "Claude Code", antigravity: "Antigravity" };

const PHASE_AGENT_PHASES = ["plan", "implement", "review"] as const;

/** One agent select per phase of a saving-mode task; "Como la tarea" leaves the phase on the task's agent.
 *  `reasonFor` says why an agent cannot be picked (it stays selectable when already chosen). */
export function PhaseAgentSelectors({ value, taskAgent, reasonFor, onChange, disabled }: {
  value: PhaseAgents | undefined;
  taskAgent: AgentKind;
  reasonFor: (a: AgentKind) => string | null;
  onChange: (next: PhaseAgents) => void;
  disabled?: boolean;
}) {
  const label = (ph: (typeof PHASE_AGENT_PHASES)[number]) =>
    ph === "plan" ? t("Agente de plan") : ph === "implement" ? t("Agente de implementación") : t("Agente de revisión");
  return (
    <span className="th-phase-agents">
      {PHASE_AGENT_PHASES.map((ph) => (
        <select key={ph} className="input th-phase-agent" aria-label={label(ph)} title={label(ph)} disabled={disabled}
          value={value?.[ph] ?? ""}
          onChange={(e) => {
            const { [ph]: _drop, ...rest } = value ?? {};
            onChange(e.target.value ? { ...rest, [ph]: e.target.value as AgentKind } : rest);
          }}>
          <option value="">{t("Como la tarea ({agent})", { agent: AGENT_NAMES[taskAgent] })}</option>
          {AGENT_KINDS.map((a) => {
            const reason = reasonFor(a);
            return (
              <option key={a} value={a} disabled={!!reason && value?.[ph] !== a}>
                {AGENT_NAMES[a]}{reason ? ` (${reason})` : ""}
              </option>
            );
          })}
        </select>
      ))}
    </span>
  );
}

/** The task screen's header: key, editable title, status, phase, controls. Compact when the
 *  main area (not the window) is narrow. */
export function TaskHeader(p: TaskHeaderProps) {
  const { task, phase, owner } = p;
  const root = useRef<HTMLDivElement>(null);
  const compact = useContainerWidth(root) <= COMPACT_MAIN;
  const [editing, setEditing] = useState<string | null>(null);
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
  const setPhase = (column: SpecPhase) => api.setPhase(owner, column).then(p.onChanged).catch(fail);

  // Agent badge and "Cambiar de agente…": the CLIs and the Antigravity opt-in are read once per header.
  const agent: AgentKind = task.agent ?? "claude";
  const [agents, setAgents] = useState<AgentsStatus | null>(null);
  const [agy, setAgy] = useState<AntigravityPrefs>(DEFAULT_ANTIGRAVITY_PREFS);
  const [switching, setSwitching] = useState<AgentKind | null>(null);
  useEffect(() => {
    if (done) return;
    Promise.all([api.getAgents(), api.preference<Partial<AntigravityPrefs>>("antigravity")])
      .then(([list, prefs]) => {
        setAgents(list);
        setAgy({ ...DEFAULT_ANTIGRAVITY_PREFS, ...(prefs && typeof prefs === "object" ? prefs : {}) });
      })
      .catch(() => {});
  }, [done]);
  // Why the task cannot change agent now (the daemon refuses these too), else null.
  const busyReason =
    task.status.type === "running" ? t("Está trabajando: espera a que termine el turno")
    : task.status.type === "waiting-for-user" ? t("Espera una respuesta tuya")
    : task.handoff && (task.handoff.stage === "saving" || task.handoff.stage === "starting") ? t("Está pasando a la sesión siguiente")
    : null;
  const setPhaseAgents = (next: PhaseAgents) => api.updateTask(owner, { phase_agents: next }).then(p.onChanged).catch(fail);
  const reasonFor = (target: AgentKind): string | null => {
    if (busyReason) return busyReason;
    const st = agents?.find((a) => a.agent === target);
    if (st && !st.available) return t("No disponible: {reason}", { reason: st.reason ?? t("no se encontró") });
    if (target === "antigravity" && !agy.allow_unattended) return t("Actívalo en Ajustes (Agentes)");
    return null;
  };
  const availability = (target: AgentKind): string | null => {
    const st = agents?.find((a) => a.agent === target);
    if (st && !st.available) return t("No disponible: {reason}", { reason: st.reason ?? t("no se encontró") });
    if (target === "antigravity" && !agy.allow_unattended) return t("Actívalo en Ajustes (Agentes)");
    return null;
  };
  const switchAgent = async () => {
    const target = switching;
    setSwitching(null);
    if (!target) return;
    try {
      await api.setTaskAgent(owner, target);
      p.onChanged();
    } catch (e) {
      fail(e);
    }
  };

  const kind = taskKind(task);
  // The parent task whose branch would be pushed: this task, or a subtask's parent task.
  const parentKey = kind === "parent_task" ? task.key : task.parent_task;
  const pushBranch = () => {
    if (parentKey) api.pushBranch(parentKey).then(p.onChanged).catch(fail);
  };

  const makeParent = () => api.makeParentTask(task.key).then(p.onChanged).catch(fail);

  const bars = <PhaseBars phase={phase} status={task.status} labelInTooltip={compact} />;
  const phases = COLUMNS.filter((c) => c.id !== "done");

  return (
    <div className={`th${compact ? " compact" : ""}`} ref={root} data-tauri-drag-region role="group" aria-label={t("Cabecera de la tarea")}>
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
      {agent === "antigravity" && task.status.type === "paused-by-limit" && (
        <span className="muted trunc th-quota">
          {t("Antigravity agotó su cuota; se reanuda a las {time}", { time: hhmm(task.status.resume_at) })}
        </span>
      )}
      {kind !== "parent_task" && (
        done ? (
          <span className="badge neutral th-agent">{AGENT_NAMES[agent]}</span>
        ) : (
          <Menu
            trigger={(m) => (
              <button type="button" className="badge neutral th-agent" aria-label={t("Agente: {agent}", { agent: AGENT_NAMES[agent] })}
                title={t("Cambiar de agente…")} {...m}>
                {AGENT_NAMES[agent]}
              </button>
            )}
            items={(["claude", "antigravity"] as const).filter((a) => a !== agent).map((a) => {
              const reason = reasonFor(a);
              return {
                label: t("Cambiar a {agent}…", { agent: AGENT_NAMES[a] }) + (reason ? ` — ${reason}` : ""),
                title: reason ?? undefined,
                disabled: !!reason,
                onSelect: () => setSwitching(a),
              };
            })}
          />
        )
      )}
      {task.saving_mode && kind !== "parent_task" && !done && (
        <PhaseAgentSelectors value={task.phase_agents} taskAgent={agent} reasonFor={availability} onChange={setPhaseAgents} />
      )}
      {kind === "normal" && !done && (
        <Menu
          trigger={(m) => (
            <button type="button" className="th-link" aria-label={t("Tarea padre")} title={t("Tarea padre")} {...m}>⋯</button>
          )}
          items={[{ label: t("Convertir en tarea padre"), onSelect: makeParent }]}
        />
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
      {!done && (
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
      {switching && (
        <ConfirmDialog
          title={t("Cambiar a {agent}", { agent: AGENT_NAMES[switching] })}
          body={t("La sesión actual guarda sus notas y termina; {agent} continúa desde ellas en una sesión nueva.", { agent: AGENT_NAMES[switching] })}
          action={t("Cambiar de agente")}
          onClose={() => setSwitching(null)}
          onConfirm={switchAgent}
        />
      )}
    </div>
  );
}
