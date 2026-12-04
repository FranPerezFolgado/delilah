// The desktop side of the inbox: the count on the Dock icon, the menu bar icon, a notification for each
// new item while you are elsewhere, and, when you come back to Delilah (e.g. from the
// Dock), the last item notified opens. Tauri's notifications report no clicks on
// desktop, so coming back is the signal.
import { useEffect, useRef } from "react";
import { BLOCKING, type InboxItem, type PrSummary, type Task } from "./api";
import { SAYS } from "./inboxSays";
import { needsYou } from "./needsYou";
import { notify, onTrayPick, popUpTrayPanel, setBadge, setTray } from "./platform";
import { answerable } from "./trayPanel";
import { t } from "./i18n";
import { trayModel } from "./trayModel";

/** Coming back later than this does not jump anywhere: it is no longer "the" news. */
const FRESH_MS = 10 * 60 * 1000;

const idOf = (i: InboxItem) => `${i.kind}:${i.task}:${i.session?.id ?? ""}:${i.since ?? ""}`;

/** First line of the agent's message, without Markdown marks, short enough for a banner. */
function gist(text: string | null, fallback: string): string {
  const line = (text ?? "").split("\n").find((l) => l.trim()) ?? "";
  const plain = line.replace(/[*`#>_]/g, "").trim();
  if (!plain) return fallback;
  return plain.length > 160 ? `${plain.slice(0, 157)}…` : plain;
}

export function useDesktopAlerts(
  inbox: InboxItem[],
  tasks: Task[],
  prs: PrSummary[],
  open: (item: InboxItem) => void,
  openTask: (key: string) => void,
) {
  const seen = useRef<Set<string> | null>(null);
  const statuses = useRef<Map<string, string> | null>(null);
  const prStates = useRef<Map<string, { approved: boolean; closed: boolean; merged: boolean }> | null>(null);
  const pending = useRef<{ item: InboxItem; at: number } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const openTaskRef = useRef(openTask);
  openTaskRef.current = openTask;

  // The menu bar icon: what waits on you, what is working, what is paused (trayModel.ts).
  useEffect(() => {
    setTray(trayModel(inbox, tasks), (target) => {
      if ("item" in target) openRef.current(target.item);
      else openTaskRef.current(target.task);
    }).catch(() => {});
  }, [inbox, tasks]);

  // A click in the menu bar popover: the main window opens what was clicked.
  const inboxRef = useRef(inbox);
  inboxRef.current = inbox;
  useEffect(() => {
    let off: (() => void) | null = null;
    let live = true;
    void onTrayPick((pick) => {
      if ("task" in pick) openTaskRef.current(pick.task);
      else if ("item" in pick) {
        const item = inboxRef.current.find((i) => i.id === pick.item);
        if (item) openRef.current(item);
      }
    }).then((f) => (live ? (off = f) : f()));
    return () => {
      live = false;
      off?.();
    };
  }, []);

  useEffect(() => {
    setBadge(needsYou(inbox)).catch(() => {});
    const ids = new Set(inbox.map(idOf));
    // What was already there when the app opened is not news.
    if (seen.current) {
      let popUp = false;
      for (const item of inbox) {
        if (seen.current.has(idOf(item)) || document.hasFocus()) continue;
        notify(`${item.task} ${t(SAYS[item.kind])}`, gist(item.text, item.title)).catch(() => {});
        pending.current = { item, at: Date.now() };
        // A permission or a question with options is answered right there: the popover comes down.
        // BLOCKING (an agent is stuck) and not NEEDS_YOU on purpose: only what holds an agent up
        // is worth interrupting for; the rest is counted in the badge but arrives quietly.
        if (BLOCKING.includes(item.kind) && answerable(item)) popUp = true;
      }
      if (popUp) popUpTrayPanel().catch((e) => console.warn("menu bar popover", e));
    }
    seen.current = ids;
    // Dealt with elsewhere (e.g. answered from the terminal): nothing to jump to.
    if (pending.current && !ids.has(idOf(pending.current.item))) pending.current = null;
  }, [inbox]);

  // A task picking up again after the usage limit is good news too.
  useEffect(() => {
    const now = new Map(tasks.map((t) => [t.key, t.status.type]));
    if (statuses.current && !document.hasFocus()) {
      for (const task of tasks) {
        if (statuses.current.get(task.key) === "paused-by-limit" && task.status.type === "running") {
          notify(`${task.key} ${t("reanudada")}`, task.title).catch(() => {});
        }
      }
    }
    statuses.current = now;
  }, [tasks]);

  // An approved or closed PR is news too (merged too; the daemon sends its own notification when it archives).
  useEffect(() => {
    const now = new Map(prs.map((p) => [p.task, { approved: p.review_decision === "approved", closed: p.state === "closed", merged: p.state === "merged" }]));
    if (prStates.current && !document.hasFocus()) {
      for (const p of prs) {
        const before = prStates.current.get(p.task);
        const cur = now.get(p.task)!;
        if (before && !before.approved && cur.approved) notify(`${p.task} ${t("aprobada")}`, "").catch(() => {});
        if (before && !before.closed && cur.closed) notify(`${p.task} ${t("PR cerrada")}`, "").catch(() => {});
        if (before && !before.merged && cur.merged) notify(`${p.task} ${t("PR mergeada")}`, "").catch(() => {});
      }
    }
    prStates.current = now;
  }, [prs]);

  useEffect(() => {
    const onFocus = () => {
      const p = pending.current;
      pending.current = null;
      if (p && Date.now() - p.at < FRESH_MS) openRef.current(p.item);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
}
