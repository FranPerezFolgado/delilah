// The phone's credentials: the device token lives in this origin's localStorage (never a cookie,
// research R3). A pairing link carries a one-time secret in the fragment (`#pair=<secret>`), which
// is read once and removed from the URL. Any 401 means the token is gone: clear it, go to pairing.
import { configureApi } from "../api";
import { navigate } from "./router";

const KEY = "delilah.token";
let memory: string | null = null;

export function getToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage blocked (private mode): the phone just has to pair each time
  }
}

export function setToken(token: string) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // storage blocked: the token lives only for this page
    memory = token;
  }
}

export function clearToken() {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
  // The cached API answers belong to the old token: the worker drops them.
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "clear-api-cache" });
  } catch {
    // no worker
  }
}

/** The token to send: the stored one, or the one kept in memory when storage is blocked. */
export const currentToken = () => getToken() ?? memory;

/** Reads `#pair=<secret>` from the address and removes it so it is not kept in history or shared. */
export function takePairSecret(): string | null {
  const m = /^#pair=([^&/]+)/.exec(window.location.hash);
  if (!m) return null;
  window.history.replaceState(null, "", window.location.pathname + window.location.search + "#/pair");
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/** Points `api.ts` at this origin with the bearer token; a 401 sends the phone to pairing. */
export function initAuth() {
  configureApi({
    baseUrl: "",
    authHeaders: (): Record<string, string> => {
      const token = currentToken();
      return token ? { Authorization: `Bearer ${token}` } : {};
    },
    onUnauthorized: () => {
      clearToken();
      navigate({ name: "pair" });
    },
  });
}
