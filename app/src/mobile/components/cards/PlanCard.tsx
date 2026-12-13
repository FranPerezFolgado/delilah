// The next step offered after a plan: approve it (a fresh session implements it) or ask for changes
// (the agent stays on the plan).
import { api, type InboxItem } from "../../../api";
import { t } from "../../../i18n";
import { CardStatus } from "./CardStatus";
import { useAnswer, type CardProps } from "./useAnswer";

export function PlanCard({ item, enabled, onSettled }: CardProps<InboxItem>) {
  const { state, run, open } = useAnswer(item.id, onSettled);
  return (
    <article className="m-card" data-kind="plan">
      <h3>{item.title}</h3>
      {item.text && <p className="selectable">{item.text}</p>}
      <div className="m-actions">
        <button
          type="button"
          className="btn btn-p"
          disabled={!open(enabled)}
          onClick={() => run(() => api.handoff(item.task, "confirm"), t("Plan aprobado"))}
        >
          {t("Aprobar plan")}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!open(enabled)}
          onClick={() => run(() => api.handoff(item.task, "decline"), t("Cambios pedidos"))}
        >
          {t("Pedir cambios")}
        </button>
      </div>
      <CardStatus state={state} />
    </article>
  );
}
