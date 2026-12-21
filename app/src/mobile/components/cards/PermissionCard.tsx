// A permission the agent asks for. A choice is armed first (tap) and "Confirmar" sends it, the same
// two steps as the desktop card, so a stray tap never approves a command. "Always" is offered only
// when the daemon has an exact rule to remember, and the rule is shown.
import { useState } from "react";
import { api, type InboxItem, type PermissionDecision } from "../../../api";
import { t } from "../../../i18n";
import { CardStatus } from "./CardStatus";
import { useAnswer, type CardProps } from "./useAnswer";

export function PermissionCard({ item, enabled, onSettled }: CardProps<InboxItem>) {
  const { state, run, open } = useAnswer(item.id, onSettled);
  const [armed, setArmed] = useState<PermissionDecision | null>(null);
  const ask = item.permission;
  const session = item.session?.id;
  const labels: Record<PermissionDecision, string> = {
    allow_once: t("Aprobar"),
    allow_always: t("Permitir siempre en esta tarea"),
    deny: t("Denegar"),
  };
  const usable = open(enabled) && !!ask && !!session;
  const confirm = () => {
    if (!armed) return;
    const decision = armed;
    setArmed(null);
    void run(
      () => api.answerPermission(session!, ask!.id, decision),
      decision === "deny" ? t("Denegado") : t("Aprobado"),
    );
  };
  const choice = (d: PermissionDecision) => (
    <button type="button" className={`btn ${armed === d ? "btn-p" : ""}`} aria-pressed={armed === d} disabled={!usable} onClick={() => setArmed(d)}>
      {labels[d]}
    </button>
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
        {choice("allow_once")}
        {ask?.rule && choice("allow_always")}
        {choice("deny")}
      </div>
      {ask?.rule && <code className="m-rule selectable">{ask.rule}</code>}
      <p className="m-muted m-armed" aria-live="polite">
        {armed ? t("{label} · toca Confirmar para enviar", { label: labels[armed] }) : ""}
      </p>
      <div className="m-actions">
        <button type="button" className="btn btn-p" disabled={!usable || !armed} onClick={confirm}>
          {t("Confirmar")}
        </button>
      </div>
      <CardStatus state={state} />
    </article>
  );
}
