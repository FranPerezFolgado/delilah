import { t } from "../i18n";
import "./PhaseIndicator.css";

interface Props {
  /** Absent when the session cannot be reopened (a parent task has no agent). */
  onReopen?: () => void;
  /** The reopen is under way. */
  busy?: boolean;
  error?: string | null;
}

/** Shown over a finished session's read-only tab: the transcript cannot be typed into until
 *  the phase is reopened (the caller runs `api.reopenSession`). */
export function ReadOnlyBanner({ onReopen, busy, error }: Props) {
  return (
    <div className="ro-banner" role="status">
      <span className="ro-text">{t("Sesión terminada: solo lectura")}</span>
      {onReopen && (
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onReopen}>
          {t("Reabrir fase")}
        </button>
      )}
      {error && <span className="error selectable">{error}</span>}
    </div>
  );
}
