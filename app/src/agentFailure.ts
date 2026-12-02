import type { InboxItem } from "./api";
import { t } from "./i18n";

/** The daemon words the Antigravity login and timeout notices in English (see
 *  agent_events.rs); the app shows them in the user's language. Other texts pass
 *  through. They arrive as a question (login) or an error (timeout) item, or as a
 *  waiting one. */
export const agentFailureText = (i: Pick<InboxItem, "kind" | "text">): string | undefined => {
  if (!i.text) return undefined;
  if (i.kind !== "waiting" && i.kind !== "question" && i.kind !== "error") return i.text;
  if (/needs login/i.test(i.text)) return t("Antigravity necesita que inicies sesión: ejecuta `agy` una vez en una terminal y vuelve a escribirle.");
  if (/turn timed out/i.test(i.text)) return t("El turno de Antigravity superó el tiempo límite. Puedes contestarle para que siga.");
  return i.text;
};

/** True for the two notices above: the ones the task page words itself. */
export const isAgentFailure = (i: Pick<InboxItem, "kind" | "text">): boolean =>
  !!i.text && agentFailureText(i) !== i.text;

/** What the task page takes from the Inbox: the asks and permissions it answers inline,
 *  and the agent's login or timeout notice, which has neither but is what it words. */
export const tasksAsks = (inbox: InboxItem[], owner: string): InboxItem[] =>
  inbox.filter((i) => i.task === owner && (i.ask || i.permission || isAgentFailure(i)));
