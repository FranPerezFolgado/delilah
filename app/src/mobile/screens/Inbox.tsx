// The Bandeja: what waits on you, answerable in place. "Esperan" is what blocks an agent,
// "Todo" is everything. The list follows the live feed; an ask answered elsewhere disappears on
// its own. While the feed is stale the cards and rows disable their actions.
import { useCallback, useEffect, useRef, useState } from "react";
import { BLOCKING, api, type Digest, type InboxItem, type Project, type Session } from "../../api";
import { t, tn } from "../../i18n";
import { relativeTime } from "../../time";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { DoneCard } from "../components/cards/DoneCard";
import { PermissionCard } from "../components/cards/PermissionCard";
import { PlanCard } from "../components/cards/PlanCard";
import { QuestionCard } from "../components/cards/QuestionCard";
import { useActionsEnabled, type Live } from "../live";

type Filter = "waiting" | "all";

/** What an item waits for: the kinds that block an agent, and the next step offered. */
const waits = (i: InboxItem) => BLOCKING.includes(i.kind) || i.kind === "handoff";

/** The sessions `POST /sessions/stop-all` stops: Claude agents in the middle of a turn. */
const working = (s: Session) => s.live && s.kind === "claude" && s.state === "working";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Inbox({ live }: { live: Live | null }) {
  const enabled = useActionsEnabled();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [working_, setWorking] = useState(0);
  const [filter, setFilter] = useState<Filter>("waiting");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Answered here: kept as a result line in "Todo" after the daemon drops them.
  const [settled, setSettled] = useState<Record<string, { item: InboxItem; result: string }>>({});
  const itemsRef = useRef<InboxItem[] | null>(null);
  itemsRef.current = items;
  const [sheet, setSheet] = useState<"idea" | "stop" | null>(null);
  const [digest, setDigest] = useState<Digest | null>(null);
  // When the agents last did something, for the empty state; worked out from the same sessions.
  const [last, setLast] = useState<{ task: string; text: string | null; at: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [inbox, sessions] = await Promise.all([api.inbox(), api.sessions()]);
      setItems(inbox);
      setWorking(sessions.filter(working).length);
      const newest = sessions
        .filter((s) => s.last_activity_at)
        .sort((a, b) => Date.parse(b.last_activity_at!) - Date.parse(a.last_activity_at!))[0];
      setLast(newest ? { task: newest.task, text: newest.last_message ?? null, at: newest.last_activity_at! } : null);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, []);

  // What happened while this phone was away; best effort, the Bandeja works without it.
  useEffect(() => {
    let alive = true;
    api
      .digest()
      .then((d) => alive && setDigest(d.items.length ? d : null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const digestSeen = async () => {
    setDigest(null);
    try {
      await api.digestSeen();
    } catch (e) {
      setError(message(e));
    }
  };

  useEffect(() => {
    void load();
    return live?.onEvent((type) => {
      if (type === "inbox" || type === "sessions" || type === "resync") void load();
    });
  }, [live, load]);

  const onSettled = (id: string, result: string) => {
    const item = itemsRef.current?.find((i) => i.id === id);
    if (item) setSettled((s) => ({ ...s, [id]: { item, result } }));
    void load();
  };

  const dismiss = async (id: string) => {
    try {
      await api.dismissInbox(id);
      setItems((l) => l?.filter((i) => i.id !== id) ?? l);
      void load();
    } catch (e) {
      setError(message(e));
    }
  };

  const present = new Set((items ?? []).map((i) => i.id));
  const gone = Object.values(settled).filter((s) => !present.has(s.item.id));
  const shown = (items ?? []).filter((i) => filter === "all" || waits(i));
  const waitingCount = (items ?? []).filter(waits).length;

  const card = (i: InboxItem) => {
    const common = { item: i, enabled, onSettled };
    if (i.kind === "permission") return <PermissionCard key={i.id} {...common} />;
    if (i.kind === "question" && i.ask) return <QuestionCard key={i.id} {...common} />;
    if (i.kind === "handoff") return <PlanCard key={i.id} {...common} />;
    return <DoneCard key={i.id} item={i} enabled={enabled} onDismiss={dismiss} />;
  };

  return (
    <section className="m-inbox">
      <div className="m-filter" role="group" aria-label={t("Filtro")}>
        <button type="button" aria-pressed={filter === "waiting"} onClick={() => setFilter("waiting")}>
          {t("Esperan")} ({waitingCount})
        </button>
        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
          {t("Todo")}
        </button>
        <button type="button" disabled={!enabled} onClick={() => setSheet("idea")}>
          {t("+ Idea")}
        </button>
      </div>
      {error && (
        <div className="m-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn" onClick={() => void load()}>
            {t("Reintentar")}
          </button>
        </div>
      )}
      {digest && (
        <div className="m-card m-digest">
          <h2>{t("Mientras no estabas")}</h2>
          <ul>
            {digest.items.map((d, n) => (
              <li key={`${d.task}:${d.at}:${n}`}>
                {d.task} · {d.title} · {t(d.outcome === "failed" ? "falló" : d.outcome === "waiting" ? "espera respuesta" : d.outcome === "progress" ? "en curso" : "terminada")}
              </li>
            ))}
          </ul>
          <button type="button" className="btn" onClick={digestSeen}>
            {t("Entendido")}
          </button>
        </div>
      )}
      {notice && <p className="m-muted" role="status">{notice}</p>}
      {items && shown.length === 0 && (filter === "waiting" || gone.length === 0) && (
        <div className="m-empty">
          <p>{t("Nada espera tu respuesta.")}</p>
          {last && (
            <p className="m-muted">
              {t("Última actividad: {task}{text} · {time}", {
                task: last.task,
                text: last.text ? " · " + last.text.slice(0, 120) : "",
                time: relativeTime(last.at),
              })}
            </p>
          )}
        </div>
      )}
      {shown.map(card)}
      {filter === "all" &&
        gone.map((s) => (
          <p key={s.item.id} className="m-muted">
            {s.item.title} · {s.result}
          </p>
        ))}
      {working_ > 0 && (
        <button type="button" className="btn m-stop-all" disabled={!enabled} onClick={() => setSheet("stop")}>
          {t("Parar todo")} ({working_})
        </button>
      )}
      {sheet === "stop" && (
        <StopAllSheet
          count={working_}
          enabled={enabled}
          onClose={() => setSheet(null)}
          onStopped={(n) => {
            setSheet(null);
            setNotice(tn(n, "{n} agente parado", "{n} agentes parados"));
            void load();
          }}
        />
      )}
      {sheet === "idea" && (
        <IdeaSheet
          enabled={enabled}
          onClose={() => setSheet(null)}
          onSaved={(project) => {
            setSheet(null);
            setNotice(t("Idea guardada en {project}", { project }));
          }}
        />
      )}
    </section>
  );
}

function StopAllSheet({ count, enabled, onClose, onStopped }: { count: number; enabled: boolean; onClose: () => void; onStopped: (n: number) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      onStopped((await api.stopAll()).stopped);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  return (
    <ConfirmSheet
      title={tn(count, "Parar {n} agente", "Parar {n} agentes")}
      confirmLabel={t("Parar todo")}
      onConfirm={confirm}
      onCancel={onClose}
      busy={busy}
      disabled={!enabled}
      error={error}
    >
      <p>{t("Cada agente en marcha se detiene en su turno actual. Lo que está en cola se conserva.")}</p>
    </ConfirmSheet>
  );
}

/** A title only: it lands in the project's backlog and no agent starts. */
function IdeaSheet({ enabled, onClose, onSaved }: { enabled: boolean; onClose: () => void; onSaved: (project: string) => void }) {
  const [title, setTitle] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .projects()
      .then((ps) => {
        if (!alive) return;
        setProjects(ps);
        setProject((p) => p || ps[0]?.name || "");
      })
      .catch((e) => alive && setError(message(e)));
    return () => {
      alive = false;
    };
  }, []);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.createTask({ title: title.trim(), project, free: true });
      onSaved(project);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  return (
    <ConfirmSheet
      title={t("Idea rápida")}
      confirmLabel={t("Guardar en backlog")}
      onConfirm={save}
      onCancel={onClose}
      busy={busy}
      disabled={!enabled || !title.trim() || !project}
      error={error}
    >
      <label>
        {t("Título")}
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      {projects.length > 1 && (
        <label>
          {t("Proyecto")}
          <select value={project} onChange={(e) => setProject(e.target.value)}>
            {projects.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </ConfirmSheet>
  );
}
