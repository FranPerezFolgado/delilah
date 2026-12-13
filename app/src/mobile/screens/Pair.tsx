// Pairing: the 6-digit code typed by hand, or the one-time secret of the QR link, plus the
// name this phone shows in the desktop's device list. Redeeming gives the device token.
import { useState } from "react";
import { ApiError, api } from "../../api";
import { lang, t } from "../../i18n";
import { setToken } from "../auth";

interface Props {
  /** The secret from a QR link (`#pair=<secret>`); then no code is asked. */
  secret?: string | null;
  onPaired: () => void;
}

function explain(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return t("Demasiados intentos. Espera un momento.");
    if (e.status === 401) return t("Código incorrecto o caducado. Pide uno nuevo en el escritorio.");
    if (e.status === 400) return t("Revisa el código y el nombre.");
  }
  return t("No se pudo emparejar. Inténtalo de nuevo.");
}

export function Pair({ secret: qrSecret, onPaired }: Props) {
  // A QR secret is one-time: once a redeem fails, fall back to typing the code.
  const [secretSpent, setSecretSpent] = useState(false);
  const secret = secretSpent ? null : qrSecret;
  const [code, setCode] = useState("");
  const [name, setName] = useState(t("Mi móvil"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = name.trim() !== "" && (secret ? true : /^\d{6}$/.test(code));

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.pair({ ...(secret ? { secret } : { code }), name: name.trim(), lang: lang() });
      setToken(res.token);
      onPaired();
    } catch (e) {
      if (secret) setSecretSpent(true);
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="m-pair">
      <h1>{t("Emparejar este móvil")}</h1>
      <p className="m-muted">
        {secret
          ? t("Pon un nombre a este móvil para terminar.")
          : t("Escribe el código de 6 dígitos que muestra Delilah en el escritorio.")}
      </p>
      <form onSubmit={submit}>
        {!secret && (
          <label>
            {t("Código")}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </label>
        )}
        <label>
          {t("Nombre del móvil")}
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <p role="alert" className="m-error">{error}</p>}
        <button type="submit" disabled={!valid || busy}>
          {busy ? t("Emparejando…") : t("Emparejar")}
        </button>
      </form>
    </main>
  );
}
