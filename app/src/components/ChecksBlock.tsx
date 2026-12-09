import { useState } from "react";
import type { PrCheck } from "../api";
import { openExternal } from "../platform";
import { t, tn } from "../i18n";
import { Button, StatusDot } from "./ui";
import { ciTone } from "../vocab";

const CHECK_STATE: Record<PrCheck["outcome"], string> = {
  pending: "en curso",
  success: "correcto",
  failure: "falló",
  neutral: "omitido",
};

const OUTCOME_CLASS = { pending: "c-wait", success: "c-done", failure: "c-err", neutral: "c-mut" } as const;

/** «1 min 12 s», «8 s». */
function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  return m > 0 ? t("{m} min {s} s", { m, s: total % 60 }) : t("{s} s", { s: total });
}

/** How long a check took, or has been running; null when the host gave no start time. */
function checkTime(c: PrCheck): string | null {
  if (!c.started_at) return null;
  const start = Date.parse(c.started_at);
  if (c.finished_at) return duration(Date.parse(c.finished_at) - start);
  return c.outcome === "pending" ? duration(Date.now() - start) : null;
}

/** The checks of a PR: a summary, each check with its status, and a retry on the failed ones CI can re-run. */
export function ChecksBlock({
  checks,
  total,
  shown,
  onRerun,
}: {
  checks: PrCheck[];
  /** How many checks the PR has, and how many came in the list. */
  total?: number;
  shown?: number;
  /** Re-runs one check; rejects with the daemon's refusal. */
  onRerun: (name: string) => Promise<unknown>;
}) {
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (checks.length === 0) return null;
  const failing = checks.filter((c) => c.outcome === "failure").length;
  const running = checks.filter((c) => c.outcome === "pending").length;
  const omitted = (total ?? 0) - (shown ?? checks.length);
  const summary =
    failing > 0
      ? tn(failing, "{n} check falla", "{n} checks fallan")
      : running > 0
        ? t("{n} en curso", { n: running })
        : t("Checks en verde");
  const tone = failing > 0 ? "c-err" : running > 0 ? "c-wait" : "c-done";

  const retry = async (name: string) => {
    setRetrying(name);
    setError(null);
    try {
      await onRerun(name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRetrying(null);
    }
  };

  return (
    <div className="pr-checks-block">
      <div className="pr-checks-head">
        <span className="pr-checks-title">
          {t("Checks")} · {total ?? checks.length}
        </span>
        <span className={`pr-checks-summary ${tone}`}>{summary}</span>
      </div>
      <ul className="pr-checks" role="list" aria-label={t("Checks")}>
        {checks.map((c) => {
          const extra = checkTime(c) ?? c.detail;
          return (
            <li key={c.name}>
              <StatusDot tone={ciTone(c.outcome)} label={t(CHECK_STATE[c.outcome])} className={`pr-dot pr-ci-${c.outcome}`} />
              {c.url ? (
                <a
                  href={c.url}
                  onClick={(e) => {
                    e.preventDefault();
                    openExternal(c.url!);
                  }}
                >
                  {c.name}
                </a>
              ) : (
                <span>{c.name}</span>
              )}
              <span className={`muted ${OUTCOME_CLASS[c.outcome]}`}>{t(CHECK_STATE[c.outcome])}</span>
              {extra && <span className="muted mono">{extra}</span>}
              {c.outcome === "failure" && c.rerunnable && (
                <Button variant="secondary" size={28} icon="retry" disabled={retrying !== null} onClick={() => retry(c.name)}>
                  {t("Reintentar")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {omitted > 0 && <div className="muted pr-checks-omitted">{tn(omitted, "{n} check más no se muestra", "{n} checks más no se muestran")}</div>}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
