import type { PrSnapshot, PrSummary } from "../api";
import { Icon, StatusDot, type IconName } from "./ui";
import { ciTone } from "../vocab";
import { t } from "../i18n";
import "./PrBadge.css";

const STATES: Record<"draft" | PrSnapshot["state"], { icon: IconName; label: string }> = {
  draft: { icon: "pause", label: "Borrador" },
  open: { icon: "review", label: "Abierta" },
  merged: { icon: "done", label: "Fusionada" },
  closed: { icon: "close", label: "Cerrada" },
};

export const REVIEWS: Record<NonNullable<PrSnapshot["review_decision"]>, string> = {
  approved: "Aprobada",
  "changes-requested": "Cambios pedidos",
  "review-required": "Revisión pendiente",
};

const CI: Record<PrSnapshot["ci"], string> = {
  pending: "CI en curso",
  success: "CI correcto",
  failure: "CI fallido",
  none: "Sin CI",
};

const stateOf = (pr: PrSummary) => STATES[pr.draft && pr.state === "open" ? "draft" : pr.state];

/** The badge in words: its tooltip and accessible name, also part of a sidebar row's name. */
export function prBadgeLabel(pr: PrSummary, autofix?: boolean): string {
  const count = pr.count > 1 ? ` (${pr.count})` : "";
  const review = pr.review_decision ? ` · ${t(REVIEWS[pr.review_decision])}` : "";
  const fix = autofix ? ` · ${t("Autofix de CI activado")}` : "";
  return `${t(stateOf(pr).label)}${count} · ${t(CI[pr.ci])}${review}${fix}`;
}

/** The state of a task's PR(s) in a glance: its state icon and a dot for the CI. */
export function PrBadge({ pr, autofix }: { pr: PrSummary; autofix?: boolean }) {
  const state = stateOf(pr);
  const label = prBadgeLabel(pr, autofix);
  return (
    <span
      className={`pr-badge pr-${pr.state}${pr.draft ? " pr-draft" : ""}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon name={state.icon} />
      {pr.ci !== "none" && <StatusDot tone={ciTone(pr.ci)} className={`pr-dot pr-ci-${pr.ci}`} />}
      {autofix && (
        <span className="pr-autofix-mark" title={t("Autofix de CI activado")}>
          <Icon name="retry" />
        </span>
      )}
      {pr.count > 1 && <span className="pr-count">{pr.count}</span>}
    </span>
  );
}

export { STATES as PR_STATES, CI as PR_CI };
