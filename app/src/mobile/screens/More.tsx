// Más: the Mac's state (keep-awake), the usage of each agent provider, Parar todos, what only the
// desktop does, and links to Avisos and Face ID. Follows the live feed; while it is stale the
// last data stays and the switches are disabled.
import { useCallback, useEffect, useState } from "react";
import { api, type AgentUsage, type MacState, type Session } from "../../api";
import { t, tn } from "../../i18n";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { useActionsEnabled, type Live } from "../live";

const WINDOWS: Record<string, string> = { five_hour: "5 h", seven_day: "Semana" };
/** The usage mark where a window starts to worry. */
const HOT = 80;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The same rule as the Bandeja's "Parar todo": Claude agents in the middle of a turn. */
const working = (s: Session) => s.live && s.kind === "claude" && s.state === "working";

export function More({ live }: { live: Live | null }) {
  const enabled = useActionsEnabled();
  const [mac, setMac] = useState<MacState | null>(null);
  const [agents, setAgents] = useState<AgentUsage[] | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);

  const load = useCallback(async () => {
    try {
      const [m, a, s] = await Promise.all([api.mac(), api.usageAgents(), api.sessions()]);
      setMac(m);
      setAgents(a);
      setCount(s.filter(working).length);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, []);

  useEffect(() => {
    void load();
    return live?.onEvent((type) => {
      if (type === "usage" || type === "sessions" || type === "resync") void load();
    });
  }, [live, load]);

  const toggle = async () => {
    if (!mac) return;
    try {
      setMac(await api.setKeepAwake(!mac.keep_awake));
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <section className="m-more">
      {error && <p className="m-error" role="alert">{error}</p>}
      {notice && <p className="m-muted" role="status">{notice}</p>}

      <div className="m-card">
        <h2>{t("Mac")}</h2>
        {mac && (
          <p>
            {mac.keep_awake ? t("Despierto desde las {time}", { time: hhmm(mac.since) }) : t("Puede dormirse")}
          </p>
        )}
        <label className="m-switch">
          <input type="checkbox" checked={mac?.keep_awake ?? false} disabled={!enabled || !mac} onChange={() => void toggle()} />
          {t("Mantener despierto")}
        </label>
      </div>

      <div className="m-card">
        <h2>{t("Uso")}</h2>
        {(agents ?? []).map((a) => (
          <div key={a.agent} className="m-usage">
            <strong>{a.label}</strong>
            {a.windows && Object.keys(a.windows).length > 0 ? (
              Object.entries(a.windows).map(([name, w]) => {
                const used = Math.min(100, Math.max(0, Math.round(w.used_percentage ?? 0)));
                return (
                  <div key={name} className={`m-meter${used >= HOT ? " hot" : ""}`}>
                    <span>{WINDOWS[name] ? t(WINDOWS[name]) : name}</span>
                    <span className="m-bar" data-mark={HOT}>
                      <progress
                        aria-label={`${a.label} ${WINDOWS[name] ? t(WINDOWS[name]) : name}`}
                        value={used}
                        max={100}
                      />
                    </span>
                    <span>{used} %</span>
                  </div>
                );
              })
            ) : (
              <p className="m-muted">{t("sin datos de uso")}</p>
            )}
          </div>
        ))}
      </div>

      {count > 0 && (
        <button type="button" className="btn m-stop-all" disabled={!enabled} onClick={() => setSheet(true)}>
          {t("Parar todo")} ({count})
        </button>
      )}

      <div className="m-card">
        <h2>{t("Solo en el escritorio")}</h2>
        <ul className="m-desktop-only">
          <li>{t("Terminal interactivo")}</li>
          <li>{t("Editar la configuración y los proyectos")}</li>
          <li>{t("Borrar o archivar tareas")}</li>
          <li>{t("Abrir pull requests")}</li>
        </ul>
      </div>

      <nav className="m-links" aria-label={t("Ajustes")}>
        <a href="#/notices">{t("Avisos")}</a>
        <a href="#/face-id">{t("Face ID")}</a>
      </nav>

      {sheet && (
        <StopAllSheet
          count={count}
          enabled={enabled}
          onClose={() => setSheet(false)}
          onStopped={(n) => {
            setSheet(false);
            setNotice(tn(n, "{n} agente parado", "{n} agentes parados"));
            void load();
          }}
        />
      )}
    </section>
  );
}

const hhmm = (at: string | null) =>
  at ? new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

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
