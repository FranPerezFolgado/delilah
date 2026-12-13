import { useEffect, useState } from "react";
import { api, type MobileSettings } from "../api";
import { Button, Toggle } from "../components/ui";
import { locale, t } from "../i18n";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The switch for phone access over Tailscale: tailnet name, the `tailscale serve` command, last remote request. */
export function Mobile() {
  const [cfg, setCfg] = useState<MobileSettings | null>(null);
  const [host, setHost] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const c = await api.mobile();
        if (!live) return;
        setCfg(c);
        setHost(c.tailnet_host ?? "");
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const save = async (enabled: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const c = await api.setMobile({ enabled, tailnet_host: host.trim() });
      setCfg(c);
      setHost(c.tailnet_host ?? "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (!cfg) return error ? <p className="settings-help" role="alert">{error}</p> : null;
  return (
    <div>
      <Toggle label={t("Acceso móvil")} pressed={cfg.enabled} disabled={busy} onChange={(on) => void save(on)} />
      <div className="settings-field">
        <label>
          <span className="settings-help">{t("Nombre en la tailnet")}</span>
          <input
            type="text"
            aria-label={t("Nombre en la tailnet")}
            placeholder="mac.tailnet.ts.net"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            onBlur={() => cfg.enabled && host.trim() !== (cfg.tailnet_host ?? "") && void save(true)}
          />
        </label>
      </div>
      <p className="settings-help">{t("Publica el daemon en tu tailnet con este comando:")}</p>
      <p>
        <code>{cfg.serve_command}</code>{" "}
        <Button variant="secondary" size={28} onClick={() => void copy(cfg.serve_command)}>
          {copied ? t("Copiado") : t("Copiar")}
        </Button>
      </p>
      <p className="settings-help">
        {cfg.last_remote_at ? t("Último acceso remoto {date}", { date: fmtDate(cfg.last_remote_at) }) : t("Ningún acceso remoto todavía")}
      </p>
      {error && <p className="settings-help" role="alert">{error}</p>}
    </div>
  );
}
