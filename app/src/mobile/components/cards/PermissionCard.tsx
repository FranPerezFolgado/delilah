// A permission the agent asks for: Approve or Deny in one tap.
import { api, type InboxItem } from "../../../api";
import { t } from "../../../i18n";
import { CardStatus } from "./CardStatus";
import { useAnswer, type CardProps } from "./useAnswer";

export function PermissionCard({ item, enabled, onSettled }: CardProps<InboxItem>) {
  const { state, run, open } = useAnswer(item.id, onSettled);
  const ask = item.permission;
  const session = item.session?.id;
  const answer = (decision: "allow_once" | "deny") =>
    run(
      () => api.answerPermission(session!, ask!.id, decision),
      decision === "deny" ? t("Denegado") : t("Aprobado"),
    );
  return (
    <article className="m-card" data-kind="permission">
      <h3>{item.title}</h3>
      {ask && (
        <p className="selectable">
          <strong>{ask.tool}</strong> {ask.summary}
        </p>
      )}
      <div className="m-actions">
        <button type="button" className="btn btn-p" disabled={!open(enabled) || !ask || !session} onClick={() => answer("allow_once")}>
          {t("Aprobar")}
        </button>
        <button type="button" className="btn" disabled={!open(enabled) || !ask || !session} onClick={() => answer("deny")}>
          {t("Denegar")}
        </button>
      </div>
      <CardStatus state={state} />
    </article>
  );
}
