import { useCallback, useEffect, useState } from "react";
import { api, type Device, type Pairing } from "../api";
import { Button, ConfirmDialog, Dialog } from "../components/ui";
import { locale, t } from "../i18n";
import { encodeQr, qrPath } from "./qr";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const fmtLeft = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The QR of `url`, drawn offline as one SVG path. */
function Qr({ url }: { url: string }) {
  let drawn: { path: string; size: number } | null = null;
  try {
    drawn = qrPath(encodeQr(url));
  } catch {
    drawn = null;
  }
  if (!drawn) return null;
  return (
    <svg role="img" aria-label={t("Código QR para emparejar")} width={200} height={200} viewBox={`0 0 ${drawn.size} ${drawn.size}`} shapeRendering="crispEdges">
      <rect width={drawn.size} height={drawn.size} fill="#fff" />
      <path d={drawn.path} fill="#000" />
    </svg>
  );
}

/** «Pair a phone»: a QR and a 6-digit code that lapse after a few minutes. */
function PairDialog({ onClose }: { onClose: () => void }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const start = useCallback(() => {
    setError(null);
    setPairing(null);
    api.startPairing().then(
      (p) => {
        setPairing(p);
        setNow(Date.now());
      },
      (e) => setError((e as Error).message),
    );
  }, []);
  useEffect(start, [start]);

  const expiresAt = pairing ? new Date(pairing.expires_at).getTime() : 0;
  useEffect(() => {
    if (!pairing) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [pairing]);
  const left = expiresAt - now;
  const expired = pairing !== null && left <= 0;

  return (
    <Dialog
      title={t("Emparejar un teléfono")}
      onClose={onClose}
      footer={
        <>
          {(expired || error) && (
            <button type="button" className="btn" onClick={start}>{t("Código nuevo")}</button>
          )}
          <button type="button" className="btn btn-p" onClick={onClose}>{t("Cerrar")}</button>
        </>
      }
    >
      {error && <div className="error selectable">{error}</div>}
      {!pairing && !error && <p className="settings-help">{t("Preparando el código…")}</p>}
      {pairing && !expired && (
        <>
          <p className="settings-help">{t("Escanea el código con la cámara del teléfono, o escribe el código de 6 dígitos en él.")}</p>
          <Qr url={pairing.qr_url} />
          <p>
            <span className="mono selectable" aria-label={t("Código de emparejamiento")}>{pairing.code}</span>
          </p>
          <p className="settings-help" role="timer">{t("Caduca en {time}", { time: fmtLeft(left) })}</p>
        </>
      )}
      {expired && <p className="settings-help">{t("El código ha caducado.")}</p>}
    </Dialog>
  );
}

/** Settings > Devices: the paired phones, to revoke, and the pairing dialog. */
export function Devices() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [revoking, setRevoking] = useState<Device | null>(null);

  const load = useCallback(async () => {
    try {
      setDevices(await api.listDevices());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (d: Device) => {
    setRevoking(null);
    try {
      await api.revokeDevice(d.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div>
      {error && <div className="error selectable">{error}</div>}
      {devices && devices.length === 0 && <p className="settings-help">{t("Ningún teléfono emparejado.")}</p>}
      {devices && devices.length > 0 && (
        <ul className="settings-card" aria-label={t("Dispositivos")}>
          {devices.map((d) => (
            <li key={d.id} className="settings-shortcut">
              <span className="settings-sc-label">
                {d.name}
                <span className="settings-help">
                  {" · "}
                  {t("Emparejado {date}", { date: fmtDate(d.created_at) })}
                  {" · "}
                  {d.last_seen_at ? t("Visto {date}", { date: fmtDate(d.last_seen_at) }) : t("Sin conexiones todavía")}
                </span>
              </span>
              <Button variant="secondary" onClick={() => setRevoking(d)}>{t("Revocar")}</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="settings-line">
        <Button variant="secondary" onClick={() => setPairing(true)}>{t("Emparejar un teléfono")}</Button>
      </div>
      {pairing && (
        <PairDialog
          onClose={() => {
            setPairing(false);
            void load();
          }}
        />
      )}
      {revoking && (
        <ConfirmDialog
          title={t("¿Revocar {name}?", { name: revoking.name })}
          body={t("Ese teléfono perderá el acceso de inmediato y tendrás que emparejarlo otra vez.")}
          action={t("Revocar")}
          danger
          onClose={() => setRevoking(null)}
          onConfirm={() => revoke(revoking)}
        />
      )}
    </div>
  );
}
