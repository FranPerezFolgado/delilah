// Avisos: whether this phone gets pushes, which kinds, the quiet hours and a test push. The
// daemon keeps the subscription but does not return it, so the choices are also kept here.
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type PushKinds, type PushSubscriptionBody } from "../../api";
import { t } from "../../i18n";

const STORE = "delilah.notices";
const ALL_ON: PushKinds = { permission: true, question: true, plan: true, done: true, failed: true };
const KINDS: { key: keyof PushKinds; label: string }[] = [
  { key: "permission", label: "Permisos" },
  { key: "question", label: "Preguntas" },
  { key: "plan", label: "Planes" },
  { key: "done", label: "Terminadas" },
  { key: "failed", label: "Fallos" },
];

interface Prefs {
  kinds: PushKinds;
  quiet_from: string | null;
  quiet_to: string | null;
}

function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (p && typeof p === "object") {
      return { kinds: { ...ALL_ON, ...p.kinds }, quiet_from: p.quiet_from ?? null, quiet_to: p.quiet_to ?? null };
    }
  } catch {
    // unreadable: start from the defaults
  }
  return { kinds: ALL_ON, quiet_from: null, quiet_to: null };
}

/** The VAPID public key (base64url) as the bytes `subscribe` wants. */
function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

const supported = () =>
  typeof navigator !== "undefined" && !!navigator.serviceWorker && "PushManager" in globalThis && "Notification" in globalThis;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Notices() {
  const [ok] = useState(supported);
  const [permission, setPermission] = useState<NotificationPermission>(() => (supported() ? Notification.permission : "default"));
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!ok) return;
    let alive = true;
    navigator.serviceWorker.ready
      .then((r) => r.pushManager.getSubscription())
      .then((s) => alive && setSub(s))
      .catch((e) => alive && setError(message(e)));
    return () => {
      alive = false;
    };
  }, [ok]);

  const send = useCallback(async (s: PushSubscription, p: Prefs) => {
    const json = s.toJSON();
    const body: PushSubscriptionBody = {
      endpoint: json.endpoint ?? s.endpoint,
      keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
      kinds: p.kinds,
      // The daemon refuses half a pair: send both ends or neither.
      quiet_from: p.quiet_from && p.quiet_to ? p.quiet_from : null,
      quiet_to: p.quiet_from && p.quiet_to ? p.quiet_to : null,
    };
    await api.putPushSubscription(body);
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const enable = () =>
    run(async () => {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") return;
      const reg = await navigator.serviceWorker.ready;
      const { public_key } = await api.pushVapid();
      const s = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(public_key) }));
      await send(s, prefs);
      setSub(s);
    });

  const disable = () =>
    run(async () => {
      await api.deletePushSubscription();
      await sub?.unsubscribe();
      setSub(null);
    });

  const change = (next: Prefs) => {
    setPrefs(next);
    localStorage.setItem(STORE, JSON.stringify(next));
    if (sub) void run(() => send(sub, next));
  };

  const test = () =>
    run(async () => {
      try {
        await api.pushTest();
        setNotice(t("Prueba enviada"));
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) throw new Error(t("Activa los avisos primero"));
        throw e;
      }
    });

  // Both times or neither: half a pair is no quiet hours.
  const quiet = (field: "quiet_from" | "quiet_to", v: string) => change({ ...prefs, [field]: v || null });

  return (
    <section className="m-notices">
      {error && <p className="m-error" role="alert">{error}</p>}
      {notice && <p className="m-toast" role="status">{notice}</p>}
      {!ok ? (
        <p className="m-muted">{t("Este navegador no admite avisos. Añade Delilah a la pantalla de inicio e ábrela desde ahí.")}</p>
      ) : permission === "denied" ? (
        <p className="m-muted">{t("Los avisos están bloqueados en los ajustes del móvil.")}</p>
      ) : sub ? (
        <>
          <div className="m-card">
            <h2>{t("Qué avisar")}</h2>
            {KINDS.map((k) => (
              <label key={k.key} className="m-check">
                <input
                  type="checkbox"
                  checked={prefs.kinds[k.key]}
                  disabled={busy}
                  onChange={(e) => change({ ...prefs, kinds: { ...prefs.kinds, [k.key]: e.target.checked } })}
                />
                {t(k.label)}
              </label>
            ))}
          </div>
          <div className="m-card">
            <h2>{t("Horas de silencio")}</h2>
            <label>
              {t("Silencio desde")}
              <input type="time" disabled={busy} value={prefs.quiet_from ?? ""} onChange={(e) => quiet("quiet_from", e.target.value)} />
            </label>
            <label>
              {t("Silencio hasta")}
              <input type="time" disabled={busy} value={prefs.quiet_to ?? ""} onChange={(e) => quiet("quiet_to", e.target.value)} />
            </label>
          </div>
          <button type="button" className="btn" disabled={busy} onClick={test}>
            {t("Enviar prueba")}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={disable}>
            {t("Desactivar avisos")}
          </button>
        </>
      ) : (
        <button type="button" className="btn" disabled={busy} onClick={enable}>
          {t("Activar avisos")}
        </button>
      )}
    </section>
  );
}
