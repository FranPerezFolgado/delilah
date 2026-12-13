// The Historial tab: the task's events, newest first, a page at a time.
import { useCallback, useEffect, useState } from "react";
import { api, type HistoryEvent } from "../../api";
import { t } from "../../i18n";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};

export function HistoryTab({ taskKey }: { taskKey: string }) {
  const [events, setEvents] = useState<HistoryEvent[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const page = useCallback(
    async (before?: number) => {
      setBusy(true);
      try {
        const p = await (before === undefined ? api.history(taskKey) : api.history(taskKey, before));
        setEvents((old) => (before === undefined ? p.events : [...(old ?? []), ...p.events]));
        setNext(p.next);
        setError(null);
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [taskKey],
  );

  useEffect(() => {
    setEvents(null);
    void page();
  }, [page]);

  return (
    <section className="m-history">
      {error && <p className="m-error" role="alert">{error}</p>}
      {events && events.length === 0 && <p className="m-empty">{t("Nada en el historial todavía.")}</p>}
      <ul className="m-list">
        {events?.map((e) => (
          <li key={e.id}>
            <span>{e.summary}</span>
            <span className="m-muted">{when(e.at)}</span>
          </li>
        ))}
      </ul>
      {next !== null && (
        <button type="button" className="btn" disabled={busy} onClick={() => void page(next)}>
          {t("Cargar más")}
        </button>
      )}
    </section>
  );
}
