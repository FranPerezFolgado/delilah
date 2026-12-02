// The phone's change feed (`/api/v1/events`). Like src/live.ts, but the token travels as a
// WebSocket subprotocol (`delilah.v1, <token>`; browsers can't set headers on a socket) and the
// state is richer: `connected`, or `stale` with when it was last in sync. A phone that was
// in the pocket for >= 10 minutes refetches before it lets the user act again (FR-015).
import { createContext, useContext, useEffect, useState } from "react";

export type LiveState = { kind: "connected" } | { kind: "stale"; lastSeen: number | null };

/** Hidden at least this long: what is on screen can't be trusted until it is fetched again. */
export const HIDDEN_RESYNC_MS = 10 * 60 * 1000;
export const PROTOCOL = "delilah.v1";

export interface LiveOptions {
  token: () => string | null;
  /** Refetches what the screens show; awaited before actions are enabled after a long absence. */
  refetch?: () => Promise<void>;
  url?: string;
  now?: () => number;
  socket?: (url: string, protocols: string[]) => WebSocket;
}

export interface Live {
  state: () => LiveState;
  /** Called on every state change. Returns the unsubscribe. */
  onState: (cb: (s: LiveState) => void) => () => void;
  /** Called with each event's `type` (and `resync` after every (re)connection). */
  onEvent: (cb: (type: string) => void) => () => void;
  stop: () => void;
}

const defaultUrl = () => `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/api/v1/events`;

export function createLive(opts: LiveOptions): Live {
  const now = opts.now ?? Date.now;
  const open = opts.socket ?? ((u, p) => new WebSocket(u, p));
  const stateCbs = new Set<(s: LiveState) => void>();
  const eventCbs = new Set<(type: string) => void>();
  let state: LiveState = { kind: "stale", lastSeen: null };
  let lastSeen: number | null = null;
  let ws: WebSocket | null = null;
  let retry = 500;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let hiddenAt: number | null = null;
  let mustRefetch = false;

  const set = (s: LiveState) => {
    state = s;
    stateCbs.forEach((cb) => cb(s));
  };
  const stale = () => set({ kind: "stale", lastSeen });

  const connect = () => {
    timer = null;
    const token = opts.token();
    if (stopped || !token) return stale();
    const sock = open(opts.url ?? defaultUrl(), [PROTOCOL, token]);
    ws = sock;
    sock.onopen = async () => {
      retry = 500;
      if (mustRefetch) {
        try {
          await opts.refetch?.();
        } catch {
          // the screens show their own errors; the socket is up, so go on
        }
        mustRefetch = false;
      }
      if (stopped || ws !== sock) return;
      lastSeen = now();
      set({ kind: "connected" });
      eventCbs.forEach((cb) => cb("resync"));
    };
    sock.onmessage = (e) => {
      lastSeen = now();
      try {
        const { type } = JSON.parse(e.data as string) as { type: string };
        eventCbs.forEach((cb) => cb(type));
      } catch {
        // not an event: ignore
      }
    };
    sock.onclose = () => {
      if (ws !== sock) return; // replaced on purpose
      ws = null;
      stale();
      if (stopped) return;
      timer = setTimeout(connect, retry);
      retry = Math.min(retry * 2, 5000);
    };
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = now();
      return;
    }
    const away = hiddenAt === null ? 0 : now() - hiddenAt;
    hiddenAt = null;
    if (away < HIDDEN_RESYNC_MS || stopped) return;
    // Long absence: drop the old socket (it may be half-dead) and reconnect, refetching first.
    mustRefetch = true;
    const old = ws;
    ws = null;
    old?.close();
    if (timer) clearTimeout(timer);
    stale();
    connect();
  };

  document.addEventListener("visibilitychange", onVisibility);
  connect();

  return {
    state: () => state,
    onState: (cb) => {
      stateCbs.add(cb);
      return () => void stateCbs.delete(cb);
    },
    onEvent: (cb) => {
      eventCbs.add(cb);
      return () => void eventCbs.delete(cb);
    },
    stop: () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (timer) clearTimeout(timer);
      const old = ws;
      ws = null;
      old?.close();
    },
  };
}

/** What the screens read: false while stale, so they disable their actions. */
export const LiveContext = createContext<LiveState>({ kind: "connected" });
export const useLiveState = () => useContext(LiveContext);
export const useActionsEnabled = () => useLiveState().kind === "connected";

/** Opens the feed for the life of the component and follows its state. */
export function useLive(opts: LiveOptions): { state: LiveState; live: Live | null } {
  const [live, setLive] = useState<Live | null>(null);
  const [state, setState] = useState<LiveState>({ kind: "stale", lastSeen: null });
  useEffect(() => {
    const l = createLive(opts);
    setLive(l);
    setState(l.state());
    const off = l.onState(setState);
    return () => {
      off();
      l.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { state, live };
}
