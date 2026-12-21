// Who runs a task, as the UI says it. One place owns the identity (name, glyph), so a new
// adapter needs no change here: an unknown id gets its capitalised id and a monogram.
import type { AgentUsage, Task } from "./api";

export interface AgentIdentity {
  id: string;
  name: string;
  /** One fixed character, the same for the same agent on every screen. */
  glyph: string;
}

const CLAUDE = "claude";
const KNOWN: Record<string, { name: string; glyph: string }> = {
  [CLAUDE]: { name: "Claude", glyph: "✳" },
};

const capital = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** The identity of an agent id; absent or empty is Claude. `name` overrides the derived one. */
export function agentOf(id?: string | null, name?: string): AgentIdentity {
  const key = id || CLAUDE;
  const known = KNOWN[key];
  const shown = name || known?.name || capital(key);
  return { id: key, name: shown, glyph: known?.glyph ?? shown.charAt(0).toUpperCase() };
}

/** The agent of a task. A parent task never runs one: null. */
export function taskAgent(task: Pick<Task, "agent" | "kind">): AgentIdentity | null {
  return task.kind === "parent_task" ? null : agentOf(task.agent);
}

/** The agents with something to measure, each once (the first entry of an id wins), in the daemon's order. */
export function usageSegments(agents: AgentUsage[] | null | undefined): (AgentUsage & { windows: NonNullable<AgentUsage["windows"]> })[] {
  const seen = new Set<string>();
  const out: (AgentUsage & { windows: NonNullable<AgentUsage["windows"]> })[] = [];
  for (const a of agents ?? []) {
    if (seen.has(a.agent)) continue;
    seen.add(a.agent);
    if (a.windows && Object.keys(a.windows).length > 0) out.push({ ...a, windows: a.windows });
  }
  return out;
}
