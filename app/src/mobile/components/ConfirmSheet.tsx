// A bottom sheet that asks before anything changes on the Mac. Shared by every confirmation.
import type { ReactNode } from "react";
import { t } from "../../i18n";

export interface ConfirmSheetProps {
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** The request is in flight: both buttons wait. */
  busy?: boolean;
  /** Confirm stays off (stale feed, form incomplete). */
  disabled?: boolean;
  error?: string | null;
}

export function ConfirmSheet({ title, children, confirmLabel, onConfirm, onCancel, busy, disabled, error }: ConfirmSheetProps) {
  return (
    <div className="m-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2>
      {children}
      {error && <p className="m-error" role="alert">{error}</p>}
      <div className="m-actions">
        <button type="button" className="btn btn-p" disabled={busy || disabled} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          {t("Cancelar")}
        </button>
      </div>
    </div>
  );
}
