import { useState } from "react";
import type { MergeMethod, PrSnapshot } from "../api";
import { t } from "../i18n";
import { Button, ConfirmDialog } from "./ui";

export const METHODS: Record<MergeMethod, string> = {
  merge: "merge commit",
  squash: "squash",
  rebase: "rebase",
};

// Why an armed merge stopped, by the reason the daemon stored. `cancelled` is the person's own act: no text.
const DROPPED: Record<string, string> = {
  closed: "La PR se cerró: la fusión automática se canceló",
  merged: "La PR ya se había fusionado",
  draft: "La PR volvió a borrador: la fusión automática se canceló",
  "changes-requested": "Una revisión pidió cambios: la fusión automática se canceló",
  "account-changed": "La cuenta de gh cambió: la fusión automática se canceló",
  "method-not-allowed": "El repositorio ya no permite ese método: la fusión automática se canceló",
  "head-changed": "Se detuvo: llegó un commit nuevo",
  "merge-failed": "La fusión automática falló y se canceló",
};

/** The sentence for a dropped arm, or null when there is nothing to say (the person cancelled it). */
export function droppedText(reason: string): string | null {
  if (reason === "cancelled") return null;
  return t(DROPPED[reason] ?? "La fusión automática se canceló");
}

/** «Fusionar cuando esté en verde»: asks first, since it merges later without the person there. */
export function MergeWhenGreenButton({
  number,
  base,
  method,
  disabled,
  onArm,
}: {
  number: number;
  base: string;
  method: MergeMethod;
  disabled: boolean;
  onArm: (method: MergeMethod) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button variant="secondary" size={28} icon="merge" disabled={disabled} onClick={() => setConfirming(true)}>
        {t("Fusionar cuando esté en verde")}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={t("Fusionar cuando esté en verde")}
          body={t("Delilah fusionará #{n} en {base} con el método {method} cuando todos los checks estén en verde, solo mientras Delilah esté abierto.", {
            n: number,
            base,
            method: METHODS[method],
          })}
          action={t("Armar")}
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            onArm(method);
          }}
        />
      )}
    </>
  );
}

/** The armed state of a PR, with the way to cancel it. */
export function ArmedBanner({
  method,
  merging,
  disabled,
  ci,
  onCancel,
}: {
  method: MergeMethod;
  merging: boolean;
  disabled: boolean;
  /** The PR's check rollup: anything but green means the arm is still waiting for the checks. */
  ci?: PrSnapshot["ci"];
  onCancel: () => void;
}) {
  const waitingForChecks = ci === "pending" || ci === "failure";
  return (
    <div className="pr-armed" role="status">
      <span>
        {merging
          ? t("Fusionando ahora · {method}", { method: METHODS[method] })
          : waitingForChecks
            ? t("Esperando checks · {method}", { method: METHODS[method] })
            : t("Se fusionará cuando todo esté en verde · {method}", { method: METHODS[method] })}
      </span>
      <span className="pr-grow" />
      <Button variant="secondary" size={28} disabled={disabled} onClick={onCancel}>
        {t("Cancelar")}
      </Button>
    </div>
  );
}
