// One task: a tab strip over Conversación (default), Terminal (only when its session has one),
// Cambios, Historial and Detalles. The terminal and the changes load on demand, so xterm and the
// diff code stay out of the phone's first load.
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api, type Session, type Task as TaskT } from "../../api";
import { t } from "../../i18n";
import { Conversation } from "../components/Conversation";
import { Details } from "../components/Details";
import { HistoryTab } from "../components/HistoryTab";
import type { Live } from "../live";
import { navigate } from "../router";

const TerminalTab = lazy(() => import("../components/TerminalTab"));
const ChangesTab = lazy(() => import("../components/ChangesTab").then((m) => ({ default: m.ChangesTab })));

type Tab = "conversation" | "terminal" | "changes" | "history" | "details";

/** The session the screen talks to: the primary Claude that is still open, else any open Claude. */
const pickSession = (all: Session[], key: string): Session | null => {
  const mine = all.filter((s) => s.task === key && s.kind === "claude" && !s.closed);
  return mine.find((s) => s.primary) ?? mine[0] ?? null;
};

/** Whether the session has a terminal to look at (a running PTY, not a chat-mode agent). */
const hasTerminal = (s: Session | null) => !!s && s.live && (s.runtime ?? s.effective_runtime) === "pty";

export function Task({ taskKey, live }: { taskKey: string; live: Live | null }) {
  const [task, setTask] = useState<TaskT | null | undefined>(undefined);
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>("conversation");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [tasks, sessions] = await Promise.all([api.tasks(), api.sessions()]);
      setTask(tasks.find((x) => x.key === taskKey) ?? null);
      setSession(pickSession(sessions, taskKey));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [taskKey]);

  useEffect(() => {
    setTask(undefined);
    void load();
    return live?.onEvent((type) => {
      if (type === "tasks" || type === "sessions" || type === "resync") void load();
    });
  }, [live, load]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "conversation", label: t("Conversación") },
    ...(hasTerminal(session) ? [{ id: "terminal" as const, label: t("Terminal") }] : []),
    { id: "changes", label: t("Cambios") },
    { id: "history", label: t("Historial") },
    { id: "details", label: t("Detalles") },
  ];
  // The terminal tab may go away (the agent stopped): fall back to the conversation.
  const current = tabs.some((x) => x.id === tab) ? tab : "conversation";

  const back = (
    <button type="button" className="btn" onClick={() => navigate({ name: "tasks" })}>
      {t("Volver a Tareas")}
    </button>
  );
  if (task === null)
    return (
      <section className="m-task-screen">
        {back}
        <p className="m-empty">{t("Esta tarea ya no existe.")}</p>
      </section>
    );

  return (
    <section className="m-task-screen">
      {back}
      {error && <p className="m-error" role="alert">{error}</p>}
      {task && <h2>{task.title}</h2>}
      <div className="m-tabstrip" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={current === x.id} onClick={() => setTab(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <Suspense fallback={<p className="m-muted">{t("Cargando…")}</p>}>
        {current === "conversation" &&
          (session ? <Conversation session={session} live={live} /> : <p className="m-empty">{t("Aún no hay mensajes.")}</p>)}
        {current === "terminal" && session && <TerminalTab sessionId={session.id} />}
        {current === "changes" && <ChangesTab taskKey={taskKey} />}
        {current === "history" && <HistoryTab taskKey={taskKey} />}
        {current === "details" && task && <Details task={task} session={session} onChanged={() => void load()} />}
      </Suspense>
    </section>
  );
}
