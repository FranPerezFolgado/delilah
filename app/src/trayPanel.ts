// What the menu bar popover shows (TrayWindow.tsx): the items you can answer right
// there as cards, the rest of what waits on you as lines, what is working and what is
// paused. Pure, so it is tested here.
import { BLOCKING, type InboxItem, type Task } from "./api";
import { t, tn } from "./i18n";

/** Cards at most: a popover taller than this stops being a glance. */
export const MAX_CARDS = 3;
/** Lines per list; the rest is one «y N más» line that opens the app. */
export const MAX_LINES = 6;

const WORKING: Task["status"]["type"][] = ["running", "preparing-workspace"];

export interface TrayPanel {
  /** Answered from the popover: a permission of a live session, or a question with options. */
  cards: InboxItem[];
  /** The rest of what waits on you (and the answerable items past MAX_CARDS). */
  waiting: InboxItem[];
  working: Task[];
  paused: Task[];
  headline: string;
}

/** A card can answer it: a question with options, or a permission whose session is live. */
export const answerable = (i: InboxItem): boolean =>
  !!i.ask || (i.kind === "permission" && !!i.permission && !!i.session?.live);

export function trayPanel(inbox: InboxItem[], tasks: Task[]): TrayPanel {
  const blocking = inbox.filter((i) => BLOCKING.includes(i.kind));
  const cards = blocking.filter(answerable).slice(0, MAX_CARDS);
  const waiting = blocking.filter((i) => !cards.includes(i));
  const working = tasks.filter((x) => WORKING.includes(x.status.type));
  const paused = tasks.filter((x) => x.status.type === "paused-by-limit");
  const parts = [
    blocking.length && tn(blocking.length, "{n} te espera", "{n} te esperan"),
    working.length && t("{n} trabajando", { n: working.length }),
    paused.length && t("{n} en pausa", { n: paused.length }),
  ].filter(Boolean) as string[];
  return { cards, waiting, working, paused, headline: parts.length ? parts.join(" · ") : t("Nada en marcha") };
}
