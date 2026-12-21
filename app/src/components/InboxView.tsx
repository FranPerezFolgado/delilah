import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type RefObject } from "react";
import { api, ApiError, hhmm, type Handoff, type InboxItem, type Project, type Task, projectOfKey } from "../api";
import { agentOf } from "../agents";
import { HandoffActions } from "./HandoffActions";
import { AgentMark, Button, Count, Icon, InboxKind, pushToast, Row, Skeleton } from "./ui";
import { focusProgrammatically } from "./ui/focus";
import { useDelayedActions } from "../useDelayedAction";
import { AskCard, type Sender } from "./AskCard";
import { locale, t } from "../i18n";
import { isSendKey } from "../keys";
import { on } from "../live";
import { openExternal } from "../platform";
import { relativeTime } from "../time";
import { useBreakpoints } from "../useWidth";
import { itemsUnit, needsYou } from "../needsYou";
import { kindOf } from "../vocab";
import "./InboxView.css";

// Where the webview cannot size a textarea to its text, it is done by hand.
const SIZES_ITSELF = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

/** Notices that stay Spanish keys because the daemon sends the kind. */
const NOTICE_TITLE: Partial<Record<InboxItem["kind"], string>> = {
  error: "Error en el turno",
  review: "Lista para revisar",
  handoff: "Siguiente paso",
  "suggest-review": "¿Pasar a revisión?",
  paused: "Pausada por límite",
  failed: "Fallida",
  "pr-failed": "CI falló en la PR",
  "pr-review": "Comentarios en la PR",
  "pr-blocked": "No se pudo archivar",
  "pr-autofix": "El autofix de CI se detuvo",
  "base-stale": "Rama posiblemente atrasada",
  branch: "Rama sin crear",
  autopilot: "Autopiloto en pausa",
  "turn-done": "Terminó su turno",
  "pr-opened": "PR abierta",
  waiting: "Te espera",
  question: "Te pregunta",
  permission: "Necesita un permiso",
};

/** Time left until `at` as «30 min», «5 h» or «2 d». */
function remaining(at: string): string {
  const ms = Math.max(0, Date.parse(at) - Date.now());
  if (ms < 3_600_000) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)} h`;
  return `${Math.floor(ms / 86_400_000)} d`;
}

const idOf = (i: InboxItem) => i.id ?? `${i.kind}:${i.task}:${i.session?.id ?? ""}`;

interface Props {
  items: InboxItem[];
  /** True until the first fetch of the inbox came back. */
  loading?: boolean;
  /** Opens the task, on one session's tab if given. */
  onOpenTask: (task: string, sessionId?: string) => void;
  onOpenChanges: (task: string) => void;
  onChanged: () => void;
  /** Opens the board, from the empty state. */
  onOpenBoard?: () => void;
  /** The projects, for the settings a proposal needs (autopilot only with a phased workflow). */
  projects?: Project[];
  /** The tasks, to tell which agent each item belongs to (absent: Claude). */
  tasks?: Task[];
}

interface Group {
  task: string;
  title: string;
  items: InboxItem[];
}

/** Keeps focus inside a keyed list across refreshes: if the focused `[data-key]` row goes away, focus moves to the next row, else the previous, else `root`. */
function useKeptFocus(root: RefObject<HTMLElement | null>) {
  const seen = useRef<{ keys: string[]; focused: string | null }>({ keys: [], focused: null });
  useLayoutEffect(() => {
    const el = root.current;
    const rows = [...(el?.querySelectorAll<HTMLElement>("[data-key]") ?? [])];
    const keys = rows.map((r) => r.dataset.key!);
    const s = seen.current;
    const lost = s.focused !== null && !keys.includes(s.focused);
    if (lost && (!document.activeElement || document.activeElement === document.body)) {
      const at = s.keys.indexOf(s.focused!);
      const near = s.keys.slice(at + 1).find((k) => keys.includes(k)) ?? s.keys.slice(0, at).reverse().find((k) => keys.includes(k));
      // The list itself is gone when the last row went (empty state): `main` is what is left.
      const target = rows.find((r) => r.dataset.key === near) ?? el ?? document.querySelector<HTMLElement>("main");
      if (target) focusProgrammatically(target);
    }
    if (lost) s.focused = null;
    s.keys = keys;
  });
  return {
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const key = (e.target as HTMLElement).closest<HTMLElement>("[data-key]")?.dataset.key;
      if (key) seen.current.focused = key;
    },
    // A real blur (focus went elsewhere) forgets the row; a removed row fires none.
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).isConnected && e.relatedTarget) seen.current.focused = null;
    },
  };
}

const isTextTarget = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  return !!e && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable);
};

/** Everything that waits on you, from every task: a list grouped by task and the detail of one. */
export function InboxView({ items, projects = [], loading, onOpenTask, onOpenChanges, onChanged, onOpenBoard, tasks = [] }: Props) {
  const agentIdOf = (key: string) => agentOf(tasks.find((x) => x.key === key)?.agent).id;
  const listRef = useRef<HTMLDivElement>(null);
  const keptFocus = useKeptFocus(listRef);
  const [selected, setSelected] = useState<string | null>(null);
  // Below 1200 px the detail is an overlay that only opens when a row is chosen.
  const { overlays } = useBreakpoints();
  const [detailOpen, setDetailOpen] = useState(false);
  const groups = useMemo(() => {
    const by = new Map<string, Group>();
    for (const i of items) {
      const g = by.get(i.task) ?? { task: i.task, title: i.title, items: [] };
      g.items.push(i);
      by.set(i.task, g);
    }
    return [...by.values()];
  }, [items]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  // Answers waiting in their cancel window live here, by item, so they outlive the selection.
  const delayed = useDelayedActions((_, message) => pushToast({ kind: "error", text: message }));
  // When the selected item is gone (resolved), the selection moves to the next one, else the previous.
  const prevIds = useRef<string[]>([]);
  const current = flat.find((i) => idOf(i) === selected) ?? (selected ? neighbour(prevIds.current, selected, flat) : undefined) ?? flat[0];
  const currentId = current ? idOf(current) : null;
  const group = groups.find((g) => g.task === current?.task);
  const detailRef = useRef<HTMLDivElement>(null);
  const detailHasFocus = useRef(false);
  const pendingEnter = useRef(false);
  // «Resuelto» lines: what vanished since the last render, for a few seconds.
  const prevTasks = useRef<Map<string, InboxItem>>(new Map());
  const [resolved, setResolved] = useState<{ key: string; task: string }[]>([]);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const focusRow = (id: string | null) => {
    const row = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])].find((r) => r.dataset.key === id);
    if (row) focusProgrammatically(row);
  };
  useLayoutEffect(() => {
    const ids = new Set(flat.map(idOf));
    // Only what the person's answer or action resolved: notices (dismissed, cleared) and lapsed items just vanish.
    const now = Date.now();
    const gone = [...prevTasks.current].filter(
      ([k, it]) => !ids.has(k) && !kindOf(it.kind).clearable && !(it.expires_at && Date.parse(it.expires_at) <= now),
    );
    if (gone.length && flat.length) {
      const lines = gone.map(([key, it]) => ({ key, task: it.task }));
      setResolved((r) => [...r, ...lines]);
      timers.current.push(
        window.setTimeout(() => setResolved((r) => r.filter((l) => !lines.some((x) => x.key === l.key))), 4000),
      );
    }
    if (selected && !ids.has(selected) && current) {
      setSelected(idOf(current));
      // Focus was in the detail that just went away: it follows the selection.
      if (detailHasFocus.current && (!document.activeElement || document.activeElement === document.body)) focusRow(idOf(current));
    }
    if (selected && !ids.has(selected)) detailHasFocus.current = false;
    prevIds.current = flat.map(idOf);
    prevTasks.current = new Map(flat.map((i) => [idOf(i), i]));
  });

  const showOverlay = overlays && detailOpen && !!current;
  useEffect(() => {
    if (detailOpen && selected && !flat.some((i) => idOf(i) === selected)) setDetailOpen(false);
  }, [flat, selected, detailOpen]);
  useEffect(() => {
    if (!showOverlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showOverlay]);

  useEffect(() => {
    if (pendingEnter.current && detailRef.current) {
      pendingEnter.current = false;
      focusPrimary(detailRef.current);
    }
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (e.key === "Escape") {
        if (detailRef.current?.contains(target) && currentId) focusRow(currentId);
        return;
      }
      if (e.key === "Enter") {
        const onRow = !!target?.closest?.("[role=option]");
        if (!onRow && target !== document.body) return;
        if (!current) return;
        e.preventDefault();
        const key = target?.closest<HTMLElement>("[data-key]")?.dataset.key;
        pendingEnter.current = true;
        if (key && key !== currentId) setSelected(key);
        if (overlays) setDetailOpen(true);
        return;
      }
      if (isTextTarget(target)) return;
      const down = e.key === "ArrowDown" || e.key === "j" || e.key === "J";
      const up = e.key === "ArrowUp" || e.key === "k" || e.key === "K";
      if (!down && !up) return;
      const at = flat.findIndex((i) => idOf(i) === currentId);
      const next = flat[Math.min(flat.length - 1, Math.max(0, at + (down ? 1 : -1)))];
      if (next) {
        e.preventDefault();
        setSelected(idOf(next));
        focusRow(idOf(next));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const clearable = items.filter((i) => kindOf(i.kind).clearable && i.id);
  const clear = async () => {
    try {
      const { ids } = await api.clearInbox();
      onChanged();
      if (ids.length === 0) return;
      pushToast({
        text: ids.length === 1 ? t("1 aviso quitado") : t("{n} avisos quitados", { n: ids.length }),
        action: {
          label: t("Deshacer"),
          run: () =>
            api
              .restoreInbox(ids)
              .then(onChanged)
              .catch((e) => pushToast({ kind: "error", text: (e as Error).message })),
        },
      });
    } catch (e) {
      pushToast({ kind: "error", text: (e as Error).message });
    }
  };

  return (
    <>
      <div className="view-head" data-tauri-drag-region>
        <h1 data-tauri-drag-region>{t("Bandeja")}</h1>
        <span className="muted ib-sub">{t("lo que te espera, de todas las tareas")}</span>
        {needsYou(items) > 0 && <span className="tag ib-pill">{itemsUnit(needsYou(items))}</span>}
      </div>
      {loading && items.length === 0 ? (
        <div className="ib-loading">
          <Skeleton lines={4} />
        </div>
      ) : items.length === 0 ? (
        <>
          <Empty onOpenBoard={onOpenBoard} />
          <div className="ib-list">
            <Expired />
          </div>
        </>
      ) : (
        <div className={`ib-root ${overlays ? "ib-narrow" : ""}`}>
          <div className="ib-list" role="listbox" aria-label={t("Bandeja")} ref={listRef} {...keptFocus}>
          <div className="ib-nhead">
            <span>{t("Avisos")}</span>
            <Count n={clearable.length} showZero />
            <Button
              variant="secondary"
              size={28}
              className="ib-clear"
              disabled={clearable.length === 0}
              title={clearable.length === 0 ? t("Solo quedan elementos que esperan una respuesta tuya.") : undefined}
              onClick={clear}
            >
              {t("Limpiar avisos")}
            </Button>
          </div>
            {groups.map((g) => (
              <div key={g.task} className="ib-group" role="group" aria-label={g.task}>
                <div className="ib-ghead">
                  <span className="mono">{g.task}</span>
                  <span className="trunc">{g.title}</span>
                  <Count n={g.items.length} showZero />
                </div>
                {g.items.map((i) => (
                  <Row
                    key={idOf(i)}
                    data-key={idOf(i)}
                    role="option"
                    selected={idOf(i) === currentId}
                    title={<InboxKind kind={i.kind} />}
                    sub={<span className="trunc"><span>{i.title}</span> · <span>{i.text ?? t(NOTICE_TITLE[i.kind] ?? "Aviso")}</span></span>}
                    trailing={
                      <>
                        <AgentMark agent={agentIdOf(i.task)} />
                        {delayed.pending[idOf(i)] && <PendingStrip n={delayed.pending[idOf(i)].remaining} onCancel={() => delayed.cancel(idOf(i))} />}
                        {i.expires_at && kindOf(i.kind).clearable && <span className="ib-expiry">{t("caduca en {time}", { time: remaining(i.expires_at) })}</span>}
                        {i.since && i.kind !== "paused" && <span className="ib-when">{relativeTime(i.since)}</span>}
                        {i.id && kindOf(i.kind).clearable && <DismissX id={i.id} onChanged={onChanged} />}
                      </>
                    }
                    onClick={() => {
                      setSelected(idOf(i));
                      setDetailOpen(true);
                    }}
                  />
                ))}
                {resolved.filter((r) => r.task === g.task).map((r) => (
                  <ResolvedLine key={r.key} />
                ))}
              </div>
            ))}
            {resolved.filter((r) => !groups.some((g) => g.task === r.task)).map((r) => (
              <ResolvedLine key={r.key} />
            ))}
            <Expired />
          </div>
          {(!overlays || showOverlay) && (
            <>
              {overlays && <div className="ib-scrim" onClick={() => setDetailOpen(false)} />}
              <div
                className={`ib-detail ${overlays ? "ib-overlay" : ""}`}
                role={overlays ? "dialog" : undefined}
                aria-label={overlays ? t("Detalle del aviso") : undefined}
                ref={detailRef}
                onFocus={() => (detailHasFocus.current = true)}
                onBlur={(e) => {
                  if (e.relatedTarget) detailHasFocus.current = false;
                }}
              >
                {overlays && (
                  <div className="ib-close">
                    <Button variant="secondary" size={28} onClick={() => setDetailOpen(false)}>
                      {t("Cerrar")}
                    </Button>
                  </div>
                )}
                {current && (
                  <Item
                    key={idOf(current)}
                    item={current}
                    agentId={agentIdOf(current.task)}
                    projects={projects}
                    sender={{
                      pending: delayed.pending[idOf(current)] ?? null,
                      start: (label, run) => delayed.start(idOf(current), label, run),
                      cancel: () => delayed.cancel(idOf(current)),
                    }}
                    nav={
                      group && group.items.length > 1
                        ? { index: group.items.indexOf(current), total: group.items.length, onChange: (n) => setSelected(idOf(group.items[n])) }
                        : undefined
                    }
                    onOpenTask={onOpenTask}
                    onOpenChanges={onOpenChanges}
                    onChanged={onChanged}
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** The one line an item leaves behind when it is resolved. */
function ResolvedLine() {
  return (
    <div className="ib-resolved" role="status">
      {t("Resuelto")}
    </div>
  );
}

/** Where the selection goes when `selected` left `items`: the next item that survived, else the previous. */
function neighbour(prev: string[], selected: string, items: InboxItem[]): InboxItem | undefined {
  const at = prev.indexOf(selected);
  if (at < 0) return undefined;
  const alive = (id: string) => items.find((i) => idOf(i) === id);
  for (const id of prev.slice(at + 1)) if (alive(id)) return alive(id);
  for (const id of prev.slice(0, at).reverse()) if (alive(id)) return alive(id);
  return undefined;
}

/** Enter from the list: the detail's primary control, else its first control. */
function focusPrimary(detail: HTMLElement) {
  const el =
    detail.querySelector<HTMLElement>(".ib-actions .btn-p:not(:disabled)") ??
    detail.querySelector<HTMLElement>(".ac button:not(:disabled), .ac [tabindex]") ??
    detail.querySelector<HTMLElement>(".ib-actions button:not(:disabled)") ??
    detail.querySelector<HTMLElement>(".ib-task");
  if (el) focusProgrammatically(el);
}

/** Dismisses one notice and offers to bring it back, like «Limpiar avisos». */
function dismissWithUndo(id: string, onChanged: () => void): Promise<void> {
  return api.dismissInbox(id).then(() => {
    onChanged();
    pushToast({
      text: t("1 aviso quitado"),
      action: {
        label: t("Deshacer"),
        run: () =>
          api
            .restoreInbox([id])
            .then(onChanged)
            .catch((e) => pushToast({ kind: "error", text: (e as Error).message })),
      },
    });
  });
}

/** The cancel window of an answer, on its row, so it stays visible and cancellable after
 *  another item is selected. Not a button, because the row is one. */
function PendingStrip({ n, onCancel }: { n: number; onCancel: () => void }) {
  return (
    <span className="ib-pending">
      <span>{t("Enviando en {n} s", { n })}</span>
      <span
        role="button"
        tabIndex={0}
        className="ib-pending-cancel"
        onClick={(e) => {
          e.stopPropagation();
          onCancel();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
      >
        {t("Cancelar envío")}
      </span>
    </span>
  );
}

/** The ✕ of a notice's row: not a button, because the row is one. */
function DismissX({ id, onChanged }: { id: string; onChanged: () => void }) {
  const go = () =>
    dismissWithUndo(id, onChanged).catch((e) => pushToast({ kind: "error", text: (e as Error).message }));
  return (
    <span
      role="button"
      tabIndex={0}
      className="ib-x"
      aria-label={t("Quitar aviso")}
      onClick={(e) => {
        e.stopPropagation();
        go();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          go();
        }
      }}
    >
      ✕
    </span>
  );
}

/** Notices that lapsed in the last 7 days: collapsed, fetched when opened, and counted nowhere. */
function Expired() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<InboxItem[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    api
      .inbox(true)
      .then((all) => live && setRows(all.filter((i) => i.expires_at && Date.parse(i.expires_at) <= Date.now())))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [open]);
  return (
    <div className="ib-expired">
      <button type="button" className="ib-expired-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden>{open ? "▾" : "▸"}</span>
        {t("Caducados")}
      </button>
      {open && rows && rows.length === 0 && <div className="muted ib-expired-empty">{t("Nada ha caducado en los últimos 7 días.")}</div>}
      {open &&
        rows?.map((i) => (
          <Row
            key={idOf(i)}
            title={<InboxKind kind={i.kind} />}
            sub={<span className="trunc">{i.text ?? t(NOTICE_TITLE[i.kind] ?? "Aviso")}</span>}
            trailing={i.since ? <span className="ib-when">{relativeTime(i.since)}</span> : undefined}
          />
        ))}
    </div>
  );
}

/** «Nada te espera» and when the agents last did something, worked out here from sessions and events. */
function Empty({ onOpenBoard }: { onOpenBoard?: () => void }) {
  const [last, setLast] = useState<{ task: string; text: string | null; at: string } | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const sessions = await api.sessions();
        const newest = sessions
          .filter((s) => s.last_activity_at)
          .sort((a, b) => Date.parse(b.last_activity_at!) - Date.parse(a.last_activity_at!))[0];
        if (newest) return live && setLast({ task: newest.task, text: newest.last_message ?? null, at: newest.last_activity_at! });
        const tasks = await api.tasks();
        let best: { task: string; text: string | null; at: string } | null = null;
        for (const task of tasks.slice(0, 5)) {
          const ev = (await api.events(task.key)).at(-1);
          if (ev && (!best || Date.parse(ev.at) > Date.parse(best.at))) best = { task: task.key, text: null, at: ev.at };
        }
        if (live) setLast(best);
      } catch {
        /* no line without data */
      }
    };
    load();
    const off = [on("sessions", load), on("tasks", load)];
    return () => {
      live = false;
      off.forEach((f) => f());
    };
  }, []);
  return (
    <div className="empty ib-empty">
      <Icon name="done" className="c-done" />
      <b>{t("Nada te espera")}</b>
      {last && (
        <span className="muted ib-last">
          {t("Última actividad: {task}{text} · {time}", {
            task: last.task,
            text: last.text ? ` · ${last.text.slice(0, 120)}` : "",
            time: relativeTime(last.at),
          })}
        </span>
      )}
      {onOpenBoard && (
        <Button variant="secondary" size={28} onClick={onOpenBoard}>
          {t("Ir al tablero")}
        </Button>
      )}
    </div>
  );
}

function Item({ item, agentId, nav, sender, projects, onOpenTask, onOpenChanges, onChanged }: { item: InboxItem; nav?: NonNullable<Parameters<typeof AskCard>[0]["nav"]>; sender: Sender; agentId: string } & Omit<Props, "items" | "loading" | "projects" | "tasks"> & { projects: Project[] }) {
  const [reply, setReply] = useState("");
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [confirming, setConfirming] = useState(false);
  useLayoutEffect(() => {
    const el = replyRef.current;
    if (!el || SIZES_ITSELF) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [reply]);
  // The item carries no task: the stage of its handoff decides the buttons.
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  useEffect(() => {
    if (item.kind !== "handoff") return;
    let live = true;
    api
      .tasks()
      .then((ts) => live && setHandoff(ts.find((x) => x.key === item.task)?.handoff ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [item.kind, item.task, item.text]);
  const projectSettings = projects.find((p) => p.name === projectOfKey(item.task))?.settings;
  const view = kindOf(item.kind);
  const s = item.session;
  const canReply = (item.kind === "question" || item.kind === "waiting") && s?.live && !item.ask;

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.resumeAt && item.pr) setPaused(true);
      setError((e as Error).message);
      // The branch item is stale (task gone, or already on its branch): let the list refresh.
      if (item.kind === "branch" && e instanceof ApiError && (e.status === 404 || e.status === 409)) onChanged();
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    if (!s || !reply.trim()) return;
    act(async () => {
      await api.reply(s.id, reply);
      setReply("");
    });
  };

  return (
    <article className="ib-item">
      <header className="ib-head">
        <InboxKind kind={item.kind} />
        <b className="ib-what">{t(NOTICE_TITLE[item.kind] ?? "Aviso")}</b>
        <button type="button" className="ib-task" onClick={() => onOpenTask(item.task, s?.id)}>
          <span className="mono muted">{item.task}</span>
          <span className="trunc">{item.title}</span>
        </button>
        <AgentMark agent={agentId} name />
        {s && !s.primary && <span className="tag">{s.label}</span>}
        {item.since && item.kind !== "paused" && (
          <span className="muted ib-when" title={new Date(item.since).toLocaleString(locale())}>
            {relativeTime(item.since)}
          </span>
        )}
      </header>

      {(item.kind === "review" || item.kind === "suggest-review") && (
        // No green check: the item does not carry the PR's checks, so their state is unknown here.
        // Follow-up: carry the CI state on the item, then show the check only for success.
        // item.text is the daemon-generated summary.
        <div className="ib-ready">
          <b>{t("Listo para revisar")}</b>
        </div>
      )}

      {item.ask ? (
        <AskCard variant="inbox" keys nav={nav} sender={sender} ask={item.ask} projectSettings={projectSettings} onDone={onChanged} onOpenTask={(key) => onOpenTask(key)} />
      ) : item.permission && s ? (
        <AskCard variant="inbox" keys nav={nav} sender={sender} permission={{ sessionId: s.id, ask: item.permission }} onDone={onChanged} />
      ) : (
        item.text && (
          <AskCard
            variant="inbox"
            keys
            nav={nav}
            notice={{
              text: item.kind === "branch" ? t("No se pudo crear la rama: {text}", { text: item.text }) : item.text,
              onDismiss: view.clearable && item.id ? () => act(() => dismissWithUndo(item.id!, onChanged)) : undefined,
            }}
          />
        )
      )}
      {item.kind === "paused" && item.since && (
        <div className="muted">
          {t("Se reanuda sola a las {time}.", { time: hhmm(item.since) })}
        </div>
      )}

      {canReply && (
        <form
          className="ib-reply"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={replyRef}
            className="input"
            rows={1}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => {
              if (isSendKey(e.nativeEvent)) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={t("Responder… (Enter envía, ⇧Enter nueva línea)")}
            aria-label={t("Responder a {task}", { task: item.task })}
            disabled={busy}
          />
          <button className="btn btn-p" disabled={busy || !reply.trim()}>{t("Enviar")}</button>
        </form>
      )}

      <div className="ib-actions">
        {/* A chat-mode ask has no terminal: its card is the way to answer. */}
        {s && s.live && !item.permission && (
          <button className={`btn ${item.kind === "permission" ? "btn-p" : ""}`} onClick={() => onOpenTask(item.task, s.id)}>
            <Icon name="console" /> {item.kind === "permission" ? t("Responder en su terminal") : t("Abrir la sesión")}
          </button>
        )}
        {s && !s.live && (
          <>
            <span className="muted">{t("La sesión está parada.")}</span>
            <button
              className="btn btn-p"
              disabled={busy}
              onClick={() => act(async () => (await api.reopenSession(s.id), onOpenTask(item.task, s.id)))}
            >
              {t("Reabrir y responder")}
            </button>
          </>
        )}
        {item.kind === "waiting" && !s && (
          <button className="btn" onClick={() => onOpenTask(item.task)}>
            <Icon name="console" /> {t("Abrir la tarea")}
          </button>
        )}
        {item.kind === "review" && (
          <>
            <button className="btn btn-p" onClick={() => onOpenChanges(item.task)}>
              <Icon name="diff" /> {t("Abrir cambios")}
            </button>
            <button className="btn" onClick={() => onOpenTask(item.task)}>{t("Abrir la tarea")}</button>
          </>
        )}
        {item.kind === "suggest-review" && (
          <>
            <button className="btn btn-p" disabled={busy} onClick={() => act(() => api.setPhase(item.task, "review"))}>
              <Icon name="review" /> {t("Pasar a revisión")}
            </button>
            <button className="btn" onClick={() => onOpenChanges(item.task)}>
              <Icon name="diff" /> {t("Abrir cambios")}
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => api.dismissReviewHint(item.task))}>
              {t("Todavía no")}
            </button>
          </>
        )}
        {item.kind === "paused" && (
          <button className="btn" disabled={busy} onClick={() => act(() => api.resume(item.task))}>
            {t("Reanudar ahora")}
          </button>
        )}
        {item.kind === "autopilot" && (
          <>
            <button className="btn btn-p" disabled={busy} onClick={() => act(() => api.setAutopilot(item.task, "resume"))}>
              {t("Reanudar autopiloto")}
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => api.setAutopilot(item.task, "off"))}>
              {t("Seguir a mano")}
            </button>
          </>
        )}
        {item.kind === "handoff" && (
          <HandoffActions
            task={item.task}
            handoff={handoff}
            onDone={onChanged}
            hideError={!!handoff?.error && !!item.text?.includes(handoff.error)}
          />
        )}
        {(item.kind === "pr-failed" || item.kind === "pr-review") && item.pr && (
          <>
            <button className="btn btn-p" disabled={busy || paused} onClick={() => act(() => api.forwardNotice(item.pr!.notice))}>
              {t("Pedir al agente que lo arregle")}
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => api.dismissNotice(item.pr!.notice))}>
              {t("Descartar")}
            </button>
          </>
        )}
        {item.kind === "pr-blocked" && item.pr && !confirming && (
          <>
            <button className="btn btn-p" disabled={busy} onClick={() => setConfirming(true)}>
              {t("Archivar igualmente")}
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => api.dismissNotice(item.pr!.notice))}>
              {t("Descartar")}
            </button>
          </>
        )}
        {item.kind === "pr-blocked" && item.pr && confirming && (
          <>
            <span className="muted">{t("Se quitará el workspace y las ramas locales que queden. Lo no subido se perderá si lo hay. ¿Archivar igualmente?")}</span>
            <button
              className="btn btn-p"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await api.archive(item.task, true);
                  await api.dismissNotice(item.pr!.notice);
                })
              }
            >
              {t("Sí, archivar")}
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>
              {t("Cancelar")}
            </button>
          </>
        )}
        {item.kind === "pr-autofix" && (
          <>
            <button className="btn btn-p" disabled={busy || paused} onClick={() => act(async () => {
                  // Two PRs can share a repo: pick the one the item is about, by URL.
                  const { prs } = item.pr_url ? await api.taskPrs(item.task) : { prs: [] };
                  const target = prs.find((p) => p.url === item.pr_url);
                  return target ? api.setAutofix(item.task, "retry", undefined, target.id) : api.setAutofix(item.task, "retry", item.repo);
                })}>
              {t("Reintentar autofix")}
            </button>
            {item.notice != null && (
              <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => api.dismissNotice(item.notice!))}>
                {t("Descartar")}
              </button>
            )}
          </>
        )}
        {item.kind === "base-stale" && item.notice != null && (
          <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => api.dismissNotice(item.notice!))}>
            {t("Descartar")}
          </button>
        )}
        {item.pr && (
          <button className="btn" onClick={() => openExternal(item.pr!.url).catch(() => {})}>
            {t("Abrir PR")}
          </button>
        )}
        {item.kind === "branch" && (
          <button className="btn btn-p" disabled={busy} onClick={() => act(() => api.retryBranch(item.task))}>
            {t("Reintentar")}
          </button>
        )}
        {item.kind === "turn-done" && (
          <button className="btn" onClick={() => onOpenTask(item.task)}>{t("Abrir la tarea")}</button>
        )}
        {item.kind === "failed" && (
          <button className="btn" onClick={() => onOpenTask(item.task)}>{t("Abrir la tarea")}</button>
        )}
      </div>
      {error && <div className="error selectable">{error}</div>}
    </article>
  );
}
