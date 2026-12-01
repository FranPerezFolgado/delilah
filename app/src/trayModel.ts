// What the menu bar icon shows: its state, the count next to it and the sections of
// its menu. Pure, so it is tested here; platform.ts draws it with the native tray.
import { BLOCKING, type InboxItem, type Task } from "./api";
import { locale, t, tn } from "./i18n";
import { SAYS } from "./inboxSays";
import { COLUMNS, type Column, phaseLabel } from "./phases";

/** Idle: nothing running. Working: an agent is busy. Attention: something blocks an agent. */
export type TrayState = "idle" | "working" | "attention";

/** Where a click on a menu line goes: an inbox item, or a task's screen. */
export type TrayTarget = { item: InboxItem } | { task: string };

export interface TrayEntry {
  id: string;
  label: string;
  target: TrayTarget;
}

export interface TraySection {
  title: string;
  entries: TrayEntry[];
  /** How many did not fit; the menu offers to open the app for them. */
  more: number;
}

export interface TrayModel {
  state: TrayState;
  /** The number next to the icon: the same as the Dock badge. */
  count: number;
  tooltip: string;
  sections: TraySection[];
}

/** Lines per section: a native menu taller than this stops being a glance. */
export const MAX_ENTRIES = 8;
const MAX_TITLE = 32;

const WORKING: Task["status"]["type"][] = ["running", "preparing-workspace"];

const short = (s: string) => (s.length > MAX_TITLE ? `${s.slice(0, MAX_TITLE - 1)}…` : s);

function section(title: string, entries: TrayEntry[]): TraySection {
  return { title: `${title} (${entries.length})`, entries: entries.slice(0, MAX_ENTRIES), more: Math.max(0, entries.length - MAX_ENTRIES) };
}

function phaseOf(task: Task): string | null {
  if (!task.phase) return null;
  return COLUMNS.some((c) => c.id === task.phase) ? phaseLabel(task.phase as Column) : task.phase;
}

export function trayModel(inbox: InboxItem[], tasks: Task[]): TrayModel {
  const blocking = inbox.filter((i) => BLOCKING.includes(i.kind));
  const working = tasks.filter((x) => WORKING.includes(x.status.type));
  const paused = tasks.filter((x) => x.status.type === "paused-by-limit");

  const sections: TraySection[] = [];
  if (blocking.length) {
    sections.push(
      section(
        t("Te esperan"),
        blocking.map((i) => ({ id: `item:${i.id}`, label: `${i.task} · ${t(SAYS[i.kind])}`, target: { item: i } })),
      ),
    );
  }
  if (working.length) {
    sections.push(
      section(
        t("Trabajando"),
        working.map((x) => {
          const phase = phaseOf(x);
          const label = [x.key, short(x.title), phase].filter(Boolean).join(" · ");
          return { id: `task:${x.key}`, label, target: { task: x.key } };
        }),
      ),
    );
  }
  if (paused.length) {
    sections.push(
      section(
        t("En pausa por límite"),
        paused.map((x) => {
          const at = x.status.type === "paused-by-limit" ? new Date(x.status.resume_at) : new Date();
          const time = at.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
          return { id: `task:${x.key}`, label: `${x.key} · ${t("vuelve a las {time}", { time })}`, target: { task: x.key } };
        }),
      ),
    );
  }

  const state: TrayState = blocking.length ? "attention" : working.length ? "working" : "idle";
  const tooltip = blocking.length
    ? `Delilah · ${tn(blocking.length, "{n} te espera", "{n} te esperan")}`
    : working.length
      ? `Delilah · ${t("{n} trabajando", { n: working.length })}`
      : "Delilah";
  return { state, count: blocking.length, tooltip, sections };
}
