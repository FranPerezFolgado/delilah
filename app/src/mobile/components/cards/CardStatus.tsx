import { t } from "../../../i18n";
import type { CardState } from "./useAnswer";

/** The result or the reason of a card's last answer. */
export function CardStatus({ state }: { state: CardState }) {
  if (state.kind === "pending") return <p className="m-muted" role="status">{t("Enviando…")}</p>;
  if (state.kind === "done") return <p className="m-muted" role="status">{state.result}</p>;
  if (state.kind === "error") return <p className="m-error" role="alert">{state.message}</p>;
  return null;
}
