// Registry of palette commands: features register in an effect and return the unregister.
import { useSyncExternalStore } from "react";

export interface Command {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
  keywords?: string[];
}

let commands: Command[] = [];
const listeners = new Set<() => void>();

function set(next: Command[]) {
  commands = next;
  listeners.forEach((l) => l());
}

/** Adds a command (a duplicate id replaces it) and returns the function that removes it. */
export function registerCommand(cmd: Command): () => void {
  set([...commands.filter((c) => c.id !== cmd.id), cmd]);
  return () => {
    // Only remove our own entry: a later registration with the same id stays.
    if (commands.includes(cmd)) set(commands.filter((c) => c !== cmd));
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => commands;

export function useCommands(): Command[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Test-only: empties the registry. */
export function resetCommands() {
  set([]);
}
