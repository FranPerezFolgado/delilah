import { useCallback, useEffect, useRef, useState } from "react";

/** How long an answer waits, cancellable, before it is sent to the agent. */
export const CANCEL_WINDOW_MS = 5000;

export interface PendingAction {
  label: string;
  /** Whole seconds left, 5 down to 1. */
  remaining: number;
}

interface Entry {
  label: string;
  endAt: number;
  timer: ReturnType<typeof setTimeout>;
  run: () => Promise<unknown> | void;
}

/** Delayed actions keyed by id: `start` arms a window, `cancel` drops it and nothing is
 *  sent, otherwise `run` fires when it ends. The state lives in the owner, so it survives
 *  the card being unmounted (another item selected). Unmounting the owner cancels
 *  what is still pending: an answer is never sent without the user seeing its window out. */
export function useDelayedActions(onError?: (key: string, message: string) => void) {
  const entries = useRef(new Map<string, Entry>());
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const [pending, setPending] = useState<Record<string, PendingAction>>({});
  const [, setNow] = useState(0);

  const publish = useCallback(() => {
    const now = Date.now();
    const next: Record<string, PendingAction> = {};
    for (const [k, e] of entries.current) next[k] = { label: e.label, remaining: Math.max(1, Math.ceil((e.endAt - now) / 1000)) };
    setPending((prev) => {
      const same = Object.keys(next).length === Object.keys(prev).length && Object.entries(next).every(([k, v]) => prev[k]?.remaining === v.remaining && prev[k]?.label === v.label);
      return same ? prev : next;
    });
  }, []);

  const fire = useCallback(
    (key: string) => {
      const e = entries.current.get(key);
      if (!e) return;
      clearTimeout(e.timer);
      entries.current.delete(key);
      publish();
      const fail = (err: unknown) => errorRef.current?.(key, (err as Error).message);
      try {
        Promise.resolve(e.run()).catch(fail);
      } catch (err) {
        fail(err);
      }
    },
    [publish],
  );

  // One ticker for all windows, running only while one is open.
  const open = Object.keys(pending).length > 0;
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => {
      publish();
      setNow((n) => n + 1);
    }, 250);
    return () => clearInterval(id);
  }, [open, publish]);

  const start = useCallback(
    (key: string, label: string, run: () => Promise<unknown> | void) => {
      if (entries.current.has(key)) return;
      const timer = setTimeout(() => fire(key), CANCEL_WINDOW_MS);
      entries.current.set(key, { label, endAt: Date.now() + CANCEL_WINDOW_MS, timer, run });
      publish();
    },
    [fire, publish],
  );

  const cancel = useCallback(
    (key: string) => {
      const e = entries.current.get(key);
      if (!e) return;
      clearTimeout(e.timer);
      entries.current.delete(key);
      publish();
    },
    [publish],
  );

  useEffect(
    () => () => {
      // Fail closed: leaving the owner drops what is pending, nothing is sent unseen.
      for (const e of entries.current.values()) clearTimeout(e.timer);
      entries.current.clear();
    },
    [],
  );

  return { pending, start, cancel };
}

/** A single delayed action: the same window for one card used on its own. */
export function useDelayedAction(onError?: (message: string) => void) {
  const { pending, start, cancel } = useDelayedActions(onError && ((_, m) => onError(m)));
  return {
    pending: pending.a ?? null,
    start: (label: string, run: () => Promise<unknown> | void) => start("a", label, run),
    cancel: () => cancel("a"),
  };
}
