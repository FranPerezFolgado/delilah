// The one counting rule: what "needs you" means, wherever it is shown (Inbox pill, sidebar
// badge, Dock/menu-bar badge, menu-bar popover, status bar). Items and tasks are counted with
// different nouns on purpose ("elementos por resolver" vs "tareas esperan").
import { NEEDS_YOU, type InboxItem, type Task } from "./api";
import { tn } from "./i18n";
import { statusOf } from "./vocab";

/** The items that need the person: a kind of NEEDS_YOU that has not lapsed. Dismissed ones are not in the list. */
export const needing = (items: InboxItem[], now: number = Date.now()): InboxItem[] =>
  items.filter((i) => NEEDS_YOU.includes(i.kind) && !(i.expires_at && Date.parse(i.expires_at) <= now));

export const needsYou = (items: InboxItem[], now: number = Date.now()): number => needing(items, now).length;

/** Tasks showing «Te espera»: counted as tasks, in their own noun. */
export const waitingTasks = (tasks: Task[]): number => tasks.filter((k) => statusOf(k.status).tone === "wait").length;

export const itemsUnit = (n: number): string => tn(n, "{n} elemento por resolver", "{n} elementos por resolver");
export const tasksUnit = (n: number): string => tn(n, "{n} tarea espera", "{n} tareas esperan");
