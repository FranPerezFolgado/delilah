// Something that finished or only informs (a turn done, a PR opened…): open the task or dismiss it.
import { type InboxItem } from "../../../api";
import { t } from "../../../i18n";
import { navigate } from "../../router";

export interface DoneCardProps {
  item: InboxItem;
  /** False while the feed is stale. */
  enabled: boolean;
  onDismiss: (id: string) => void;
}

export function DoneCard({ item, enabled, onDismiss }: DoneCardProps) {
  return (
    <article className="m-card" data-kind="done">
      <h3>{item.title}</h3>
      {item.text && <p className="selectable">{item.text}</p>}
      <div className="m-actions">
        <button type="button" className="btn btn-p" onClick={() => navigate({ name: "task", key: item.task })}>
          {t("Abrir la tarea")}
        </button>
        <button type="button" className="btn" disabled={!enabled} onClick={() => onDismiss(item.id)}>
          {t("Quitar de la bandeja")}
        </button>
      </div>
    </article>
  );
}
