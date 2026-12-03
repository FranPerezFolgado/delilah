// Face ID: a lock on this app's screen, backed by a WebAuthn passkey that the daemon checks. The app
// locks when it opens and whenever the page goes hidden; an assertion unlocks it. It is a UI lock
// only: the device token stays in localStorage and is never gated by it (FR-051).
import { useEffect, useState, type ReactNode } from "react";
import { ApiError, api, type PasskeyCredential, type PasskeyOptions } from "../../api";
import { t } from "../../i18n";

const KEY = "delilah.faceid";

/** Whether Face ID is on for this phone. */
export function faceIdOn(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function setFaceId(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the switch only lasts for this page's logic, nothing to persist
  }
}

const supported = () => typeof PublicKeyCredential !== "undefined" && !!navigator.credentials;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function b64uEncode(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uDecode(s: string): ArrayBuffer {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
}

type Descriptor = { id: string; [k: string]: unknown };

/** The daemon's options (binary fields as base64url) as the browser's `PublicKeyCredential*Options`. */
function decodeOptions(o: PasskeyOptions): Record<string, unknown> {
  const pk = { ...o.publicKey } as Record<string, any>;
  pk.challenge = b64uDecode(pk.challenge);
  if (pk.user) pk.user = { ...pk.user, id: b64uDecode(pk.user.id) };
  for (const k of ["excludeCredentials", "allowCredentials"]) {
    if (Array.isArray(pk[k])) pk[k] = (pk[k] as Descriptor[]).map((d) => ({ ...d, id: b64uDecode(d.id) }));
  }
  return pk;
}

const bin = (b: ArrayBuffer | null | undefined) => (b ? b64uEncode(b) : null);

function attestation(c: PublicKeyCredential): PasskeyCredential {
  const r = c.response as AuthenticatorAttestationResponse;
  const transports = typeof r.getTransports === "function" ? r.getTransports() : undefined;
  return {
    id: c.id,
    rawId: b64uEncode(c.rawId),
    type: c.type,
    response: { attestationObject: b64uEncode(r.attestationObject), clientDataJSON: b64uEncode(r.clientDataJSON), ...(transports ? { transports } : {}) },
    extensions: {},
  };
}

function assertion(c: PublicKeyCredential): PasskeyCredential {
  const r = c.response as AuthenticatorAssertionResponse;
  return {
    id: c.id,
    rawId: b64uEncode(c.rawId),
    type: c.type,
    response: { authenticatorData: b64uEncode(r.authenticatorData), clientDataJSON: b64uEncode(r.clientDataJSON), signature: b64uEncode(r.signature), userHandle: bin(r.userHandle) },
    extensions: {},
  };
}

async function register() {
  const options = decodeOptions(await api.passkeyRegisterStart());
  const cred = (await navigator.credentials.create({ publicKey: options as unknown as PublicKeyCredentialCreationOptions })) as PublicKeyCredential | null;
  if (!cred) throw new Error(t("No se creó la passkey."));
  await api.passkeyRegisterFinish(attestation(cred));
}

/** A fresh assertion with this device's passkey, checked by the daemon. */
class NoPasskey extends Error {}

async function verify() {
  let start;
  try {
    start = await api.passkeyVerifyStart();
  } catch (e) {
    // Only the start says "no passkey" with a 409; a 409 on finish is a lost ceremony.
    if (e instanceof ApiError && e.status === 409) throw new NoPasskey(e.message);
    throw e;
  }
  const options = decodeOptions(start);
  const cred = (await navigator.credentials.get({ publicKey: options as unknown as PublicKeyCredentialRequestOptions })) as PublicKeyCredential | null;
  if (!cred) throw new Error(t("No se pudo comprobar la passkey."));
  await api.passkeyVerifyFinish(assertion(cred));
}

/** The Face ID screen (`#/face-id`): the switch and what it does and does not protect. */
export function FaceId() {
  const [on, setOn] = useState(faceIdOn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = supported();

  const flip = async () => {
    setBusy(true);
    setError(null);
    try {
      if (on) {
        // Turning it off needs the same proof as unlocking.
        await verify();
        setFaceId(false);
        setOn(false);
      } else {
        await register();
        setFaceId(true);
        setOn(true);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="m-faceid">
      {error && <p className="m-error" role="alert">{error}</p>}
      <div className="m-card">
        <h2>{t("Face ID")}</h2>
        <label className="m-switch">
          <input type="checkbox" checked={on} disabled={!ok || busy} onChange={() => void flip()} />
          {t("Bloquear con Face ID")}
        </label>
        {!ok && <p className="m-muted">{t("Este navegador no admite passkeys.")}</p>}
        <p className="m-muted">
          {t("Face ID solo bloquea la pantalla de esta app: se pide al abrirla y al volver a ella. No protege el token de acceso; quien tenga el móvil desbloqueado y el token puede usar el acceso remoto.")}
        </p>
      </div>
    </section>
  );
}

/** Keeps the app mounted (so the live feed stays up) but hidden while it is locked. */
export function LockGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(faceIdOn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const on = () => {
      if (document.visibilityState === "hidden" && faceIdOn()) setLocked(true);
    };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  const shut = locked && faceIdOn();

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      await verify();
      setLocked(false);
    } catch (e) {
      if (e instanceof NoPasskey) {
        // The Mac has no passkey for this phone: there is nothing to unlock with.
        setFaceId(false);
        setLocked(false);
      } else {
        setError(message(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div hidden={shut} aria-hidden={shut} className="m-gate">
        {children}
      </div>
      {shut && (
        <section className="m-lock">
          <strong>Delilah</strong>
          <p className="m-muted">{t("Bloqueada")}</p>
          {error && <p className="m-error" role="alert">{error}</p>}
          <button type="button" className="btn" disabled={busy} onClick={() => void unlock()}>
            {t("Desbloquear")}
          </button>
        </section>
      )}
    </>
  );
}
