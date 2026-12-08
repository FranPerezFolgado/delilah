import { useCallback, useEffect, useRef, useState } from "react";
import { api, type InboxItem, type SpecSummary, type Task, type UsageReport } from "../api";
import { AskCard } from "../components/AskCard";
import { IconButton } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { PhaseBars } from "../components/ui/PhaseBars";
import { StatusDot } from "../components/ui/StatusDot";
import { locale, t } from "../i18n";
import { SAYS } from "../inboxSays";
import { connect, on } from "../live";
import { headerPhaseOf } from "../phases";
import { hideTrayOnBlur, isDesktop, onTrayPeek, requestTrayPick, setTrayPopUp, trayPopUpOn, type TrayPick } from "../platform";
import { relativeTime } from "../time";
import { MAX_LINES, trayPanel } from "../trayPanel";
import "./TrayWindow.css";

const USAGE_NAMES: Record<string, string> = { five_hour: "5 h", seven_day: "Semana" };
const hhmm = (at: string | number) =>
  new Date(typeof at === "number" && at < 1e12 ? at * 1000 : at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

/** Popped up by itself and left alone, it goes back after this long (the icon still says it). */
const PEEK_MS = 45_000;
/** Once its last card is answered elsewhere, it lingers this long before going. */
const DONE_MS = 1200;

const hide = () => {
  if (isDesktop) void import("@tauri-apps/api/window").then((w) => w.getCurrentWindow().hide());
};

/** The popover under the menu bar icon (decision 110): what waits on you, with the
 *  permissions and questions answerable right there, what is working and what is paused,
 *  and the usage. Any other click opens the main window on it. It opens its own
 *  connection to the daemon, like the playground window. A new permission or question
 *  pops it up while you are elsewhere (alerts.ts); it does not take the keyboard. */
export function TrayWindow() {
  const [online, setOnline] = useState(true);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [specs, setSpecs] = useState<Record<string, SpecSummary>>({});
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const [popUp, setPopUp] = useState(trayPopUpOn);
  const hovered = useRef(false);

  const loadInbox = useCallback(() => void api.inbox().then(setInbox).catch(() => {}), []);
  useEffect(() => {
    const offs = [
      on("inbox", loadInbox),
      on("tasks", () => void api.tasks().then(setTasks).catch(() => {})),
      on("specs", () => void api.specs().then(setSpecs).catch(() => {})),
      on("usage", () => void api.usage().then(setUsage).catch(() => {})),
    ];
    // Subscribed first: connecting notifies every topic, which loads them all.
    const stop = connect(setOnline);
    return () => {
      stop();
      offs.forEach((off) => off());
    };
  }, [loadInbox]);

  useEffect(() => {
    const offs: (() => void)[] = [];
    let live = true;
    const keep = (p: Promise<() => void>) => void p.then((f) => (live ? offs.push(f) : f()));
    keep(hideTrayOnBlur());
    // Popped up, not opened: left alone, it goes back by itself.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const peeked = () => {
      clearTimeout(timer);
      timer = setTimeout(function check() {
        if (document.hasFocus() || hovered.current) timer = setTimeout(check, PEEK_MS / 3);
        else hide();
      }, PEEK_MS);
    };
    keep(onTrayPeek(peeked));
    if (!document.hasFocus()) peeked();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", esc);
    return () => {
      live = false;
      clearTimeout(timer);
      offs.forEach((off) => off());
      document.removeEventListener("keydown", esc);
    };
  }, []);

  const panel = trayPanel(inbox, tasks);

  // Its last card answered somewhere else while it waited on top: nothing left to say.
  const cardCount = useRef(0);
  useEffect(() => {
    const before = cardCount.current;
    cardCount.current = panel.cards.length;
    if (before > 0 && panel.cards.length === 0 && !document.hasFocus()) {
      const id = setTimeout(hide, DONE_MS);
      return () => clearTimeout(id);
    }
  }, [panel.cards.length]);

  const pick = (p: TrayPick) => void requestTrayPick(p).catch(() => {});
  const nothing = !panel.cards.length && !panel.waiting.length && !panel.working.length && !panel.paused.length;
  const stats = [
    { tone: "wait", n: panel.cards.length + panel.waiting.length, label: t("Te esperan") },
    { tone: "run", n: panel.working.length, label: t("Trabajando") },
    { tone: "pause", n: panel.paused.length, label: t("En pausa") },
  ];

  return (
    <div
      className={`tp${isDesktop ? " tp-glass" : ""}`}
      onMouseEnter={() => (hovered.current = true)}
      onMouseLeave={() => (hovered.current = false)}
    >
      <header className="tp-head">
        <span className="tp-logo" aria-hidden="true">
          D
        </span>
        <div className="tp-title">
          <b>Delilah</b>
          <span className={`tp-status${online ? "" : " off"}`}>
            <StatusDot tone={online ? "neutral" : "err"} />
            {online ? panel.headline : t("Sin conexión con el daemon")}
          </span>
        </div>
        <IconButton icon="open" label={t("Abrir Delilah")} title={t("Abrir Delilah")} onClick={() => pick({})} />
      </header>

      <div className="tp-stats">
        {stats.map((s) => (
          <div key={s.tone} className={`tp-stat ${s.tone}${s.n ? "" : " zero"}`}>
            <b>{s.n}</b>
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      <div className="tp-body">
        {panel.cards.map((item) => (
          <section key={item.id} className={`tp-card ${item.kind === "permission" ? "perm" : "ask"}`}>
            <button type="button" className="tp-card-head" onClick={() => pick({ item: item.id })}>
              <span className="tp-badge">{item.kind === "permission" ? t("Permiso") : t("Pregunta")}</span>
              <span className="mono">{item.task}</span>
              {item.since && <span className="tp-when">{relativeTime(item.since)}</span>}
            </button>
            <p className="tp-card-title trunc">{item.title}</p>
            {item.ask ? (
              <AskCard variant="inbox" ask={item.ask} onDone={loadInbox} onOpenTask={(key) => pick({ task: key })} />
            ) : (
              item.permission &&
              item.session && <AskCard variant="inbox" permission={{ sessionId: item.session.id, ask: item.permission }} onDone={loadInbox} />
            )}
          </section>
        ))}

        <Lines title={t("Te esperan")} count={panel.waiting.length} onMore={() => pick({})}>
          {panel.waiting.slice(0, MAX_LINES).map((i) => (
            <button key={i.id} type="button" className="tp-line" onClick={() => pick({ item: i.id })}>
              <StatusDot tone="wait" label={t("Te espera")} className="tp-dot" />
              <span className="mono">{i.task}</span>
              <span className="trunc">{t(SAYS[i.kind])}</span>
              <Icon name="chevron" className="tp-go" />
            </button>
          ))}
        </Lines>

        <Lines title={t("Trabajando")} count={panel.working.length} onMore={() => pick({})}>
          {panel.working.slice(0, MAX_LINES).map((x) => (
            <button key={x.key} type="button" className="tp-line" onClick={() => pick({ task: x.key })}>
              <StatusDot tone="run" label={t("Trabajando")} className="tp-dot" />
              <span className="mono">{x.key}</span>
              <span className="trunc">{x.title}</span>
              <PhaseBars mini labelInTooltip phase={headerPhaseOf(x, specs[x.key])} status={x.status} />
            </button>
          ))}
        </Lines>

        <Lines title={t("En pausa por límite")} count={panel.paused.length} onMore={() => pick({})}>
          {panel.paused.slice(0, MAX_LINES).map((x) => (
            <button key={x.key} type="button" className="tp-line" onClick={() => pick({ task: x.key })}>
              <StatusDot tone="pause" label={t("En pausa")} className="tp-dot" />
              <span className="mono">{x.key}</span>
              <span className="trunc">{x.title}</span>
              {x.status.type === "paused-by-limit" && <span className="tp-chip">{t("vuelve a las {time}", { time: hhmm(x.status.resume_at) })}</span>}
            </button>
          ))}
        </Lines>

        {nothing && online && (
          <div className="tp-empty">
            <span className="tp-empty-mark">
              <Icon name="check" />
            </span>
            <b>{t("Todo en orden")}</b>
            <span>{t("Ningún agente te necesita ahora.")}</span>
          </div>
        )}
      </div>

      <footer className="tp-foot">
        {usage &&
          Object.entries(usage.rate_limits).map(([name, w]) => {
            const used = Math.min(100, Math.round(w.used_percentage ?? 0));
            const tone = used >= 100 ? "full" : used >= 80 ? "hot" : "";
            return (
              <div key={name} className={`tp-meter ${tone}`}>
                <span>
                  {t("Claude")} {USAGE_NAMES[name] ? t(USAGE_NAMES[name]) : name}
                </span>
                <span className="tp-bar" aria-hidden="true">
                  <i style={{ width: `${Math.max(used, 2)}%` }} />
                </span>
                <span className="mono">{used} %</span>
              </div>
            );
          })}
        <label className="tp-popup">
          <input
            type="checkbox"
            checked={popUp}
            onChange={(e) => {
              setTrayPopUp(e.target.checked);
              setPopUp(e.target.checked);
            }}
          />
          {t("Abrirse solo al llegar un permiso o una pregunta")}
        </label>
      </footer>
    </div>
  );
}

function Lines({ title, count, onMore, children }: { title: string; count: number; onMore: () => void; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <section className="tp-lines">
      <h3>
        {title} <span className="tp-count">{count}</span>
      </h3>
      {children}
      {count > MAX_LINES && (
        <button type="button" className="tp-line tp-more" onClick={onMore}>
          {t("y {n} más…", { n: count - MAX_LINES })}
        </button>
      )}
    </section>
  );
}
