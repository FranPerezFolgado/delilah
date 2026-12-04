import { useEffect, useState, type ReactNode } from "react";
import { api, type ChangeKind, type PreviewView, type Task } from "../api";
import { registerCommand } from "../commands";
import { t } from "../i18n";
import { on } from "../live";
import { openExternal } from "../platform";
import { keyOf } from "../shortcuts";
import { AutopilotControls } from "./AutopilotControls";
import { DetailSwitch } from "./ConversationView";
import { FileTree } from "./FileTree";
import { PreviewControl } from "./PreviewControl";
import { TreeResizer } from "./TreeResizer";
import { Button, Icon, pushToast } from "./ui";
import "./ContextPanel.css";

export interface ContextPanelProps {
  /** The element id (the resizer and the toggle point at it). */
  id: string;
  owner: string;
  /** The task, when the owner is one: it brings the Autopilot / Ahorro switches and the preview. */
  task?: Task;
  width: number;
  onWidth: (width: number) => void;
  changed: Map<string, ChangeKind>;
  /** The file shown in the editor, to mark it in the tree. */
  active: string | null;
  expanded: Set<string>;
  refresh: number;
  onRefresh: () => void;
  onOpen: (path: string) => void;
  onFind: () => void;
  onClose: () => void;
  autopilotBusy?: boolean;
  onAutopilot: (action: "on" | "off" | "resume") => void;
  onSavingMode: (on: boolean) => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="cpanel-sec">
      <div className="sec">{title}</div>
      {children}
    </section>
  );
}

/** Registers «Iniciar vista previa» in ⌘K while the task has a preview command. */
function usePreviewCommand(task: Task | undefined) {
  const key = task?.key;
  const project = task?.project;
  useEffect(() => {
    if (!key || !project) return;
    let alive = true;
    let off: (() => void) | null = null;
    api
      .projects()
      .then((ps) => {
        if (!alive || !ps.find((p) => p.name === project)?.preview_command) return;
        off = registerCommand({
          id: "preview-start",
          label: t("Iniciar vista previa"),
          keywords: ["vista previa", "preview"],
          run: () => {
            api.startPreview(key).catch((e) => pushToast({ text: e instanceof Error ? e.message : String(e), kind: "error" }));
          },
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
      off?.();
    };
  }, [key, project]);
}

/** The right-hand panel of a task: the workspace tree and the switches that shape the screen
 *  (chat detail, Autopilot, Ahorro, preview). Not shown while the screen is split. */
export function ContextPanel(p: ContextPanelProps) {
  const { task } = p;
  const done = task?.status.type === "done";
  usePreviewCommand(task);
  return (
    <aside id={p.id} className="tpanel cpanel" aria-label={t("Archivos del workspace")}>
      <TreeResizer width={p.width} controls={p.id} onChange={p.onWidth} />
      <div className="tpanel-head">
        <span className="sec">{t("Archivos")}</span>
        <button className="btn btn-ghost icon-btn mono" onClick={p.onFind} title={t("Abrir un archivo por su nombre")}>
          {keyOf("quick-open")}
        </button>
        <button className="btn btn-ghost icon-btn" onClick={p.onRefresh} title={t("Recargar")} aria-label={t("Actualizar el árbol")}>
          <Icon name="refresh" />
        </button>
        <button className="btn btn-ghost icon-btn" onClick={p.onClose} title={t("Ocultar ({key})", { key: keyOf("toggle-tree") })} aria-label={t("Ocultar el árbol")}>
          <Icon name="close" />
        </button>
      </div>
      <div className="cpanel-tree">
        <FileTree taskKey={p.owner} changed={p.changed} active={p.active} expanded={p.expanded} refresh={p.refresh} onOpen={p.onOpen} />
      </div>
      <div className="cpanel-more">
        <Section title={t("Detalle del chat")}>
          <DetailSwitch />
        </Section>
        {task && !done && (
          <Section title={t("Agente")}>
            <AutopilotControls
              autopilot={task.autopilot}
              savingMode={task.saving_mode}
              onAutopilot={p.onAutopilot}
              onSavingMode={p.onSavingMode}
              busy={p.autopilotBusy}
            />
          </Section>
        )}
        {task && (
          <Section title={t("Vista previa")}>
            <PreviewControl taskKey={p.owner} project={task.project} status={task.status} layout="panel" />
          </Section>
        )}
      </div>
    </aside>
  );
}

/** Whether a preview of the task is up, for the Preview tab (kept fresh by the change feed). */
export function usePreviewRunning(owner: string, enabled: boolean): { preview: PreviewView | null; reload: () => void } {
  const [preview, setPreview] = useState<PreviewView | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setPreview(null);
    if (!enabled) return;
    let alive = true;
    const load = () =>
      api
        .getPreview(owner)
        .then((v) => alive && setPreview(v?.state === "running" ? v : null))
        .catch(() => {});
    load();
    const off = on("tasks", load);
    return () => {
      alive = false;
      off();
    };
  }, [owner, enabled, n]);
  return { preview, reload: () => setN((x) => x + 1) };
}

/** The Preview tab's body: where it runs, with Abrir and Detener. */
export function PreviewPane({ owner, preview, onStopped }: { owner: string; preview: PreviewView; onStopped: () => void }) {
  const [busy, setBusy] = useState(false);
  const stop = () => {
    setBusy(true);
    api
      .stopPreview(owner)
      .then(onStopped)
      .catch((e) => pushToast({ text: e instanceof Error ? e.message : String(e), kind: "error" }))
      .finally(() => setBusy(false));
  };
  return (
    <div className="cpanel-preview">
      <span className="preview-dot" aria-hidden="true" />
      <span className="mono selectable">{preview.url ?? t("Preview")}</span>
      <Button variant="secondary" size={28} icon="external" disabled={!preview.url} onClick={() => preview.url && openExternal(preview.url)}>
        {t("Abrir")}
      </Button>
      <Button variant="secondary" size={28} disabled={busy} onClick={stop}>{t("Detener")}</Button>
    </div>
  );
}
