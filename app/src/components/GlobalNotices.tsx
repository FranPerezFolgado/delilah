import { useEffect, useRef } from "react";
import type { Task } from "../api";
import { t, tn } from "../i18n";
import { dismissToastByKey, pushToast } from "./ui";

/** The one grouped «te espera» toast, updated in place by key. */
const WAITING_TOAST_KEY = "waiting";
/** It is a nudge: the Inbox count keeps the reminder once it goes. */
const WAITING_TTL = 8000;

interface Props {
  tasks: Task[];
  /** The task whose screen is showing, if any: it needs no «te espera» toast. */
  current: string | null;
  onOpenTask: (key: string) => void;
  onOpenInbox: () => void;
}

/**
 * The «te espera» toast; draws nothing itself. Quota and autopilot pauses live in the status
 * bar, the update flow in its pill there.
 */
export function GlobalNotices({ tasks, current, onOpenTask, onOpenInbox }: Props) {
  const seen = useRef<Set<string> | null>(null);
  const group = useRef<string[]>([]);
  const open = useRef({ current, onOpenTask, onOpenInbox });
  open.current = { current, onOpenTask, onOpenInbox };

  // A task that starts waiting while you are elsewhere; the first loaded list only seeds.
  useEffect(() => {
    // The tasks may arrive after the first render (empty list): seed on the first non-empty one.
    if (!seen.current && tasks.length === 0) return;
    const waiting = new Set(tasks.filter((k) => k.status.type === "waiting-for-user").map((k) => k.key));
    const before = seen.current;
    seen.current = waiting;
    if (!before) return;
    for (const key of waiting) if (!before.has(key) && !group.current.includes(key)) group.current.push(key);
  }, [tasks]);

  // The waiting group: one toast for every task waiting that you have not seen.
  useEffect(() => {
    const waiting = new Set(tasks.filter((k) => k.status.type === "waiting-for-user").map((k) => k.key));
    const g = group.current.filter((key) => waiting.has(key) && key !== current);
    group.current = g;
    if (g.length === 0) {
      dismissToastByKey(WAITING_TOAST_KEY);
      return;
    }
    // Closed or gone by itself: only a task that starts waiting later brings it back.
    const onDismiss = () => {
      group.current = [];
    };
    const life = { ttl: WAITING_TTL, onDismiss, onExpire: onDismiss };
    if (g.length === 1) {
      const key = g[0];
      pushToast({
        key: WAITING_TOAST_KEY,
        kind: "wait",
        text: t("{key} te espera", { key }),
        action: { label: t("Responder"), run: () => open.current.onOpenTask(key) },
        ...life,
      });
    } else {
      pushToast({
        key: WAITING_TOAST_KEY,
        kind: "wait",
        text: tn(g.length, "{n} tarea te espera", "{n} tareas te esperan"),
        action: { label: t("Ver"), run: () => open.current.onOpenInbox() },
        ...life,
      });
    }
  }, [tasks, current]);

  useEffect(() => () => dismissToastByKey(WAITING_TOAST_KEY), []);

  return null;
}
