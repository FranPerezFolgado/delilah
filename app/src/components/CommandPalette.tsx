import { useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../api";
import { registerCommand, useCommands } from "../commands";
import { fuzzyScore } from "../fuzzy";
import { t } from "../i18n";
import { ACTIONS, type ActionId } from "../shortcuts";
import { Palette, type PaletteEntry } from "./ui";

const CAP = 9;
const EMPTY_COMMANDS = 5;
const EMPTY_TASKS = 4;

/** The "General" actions, in the order the palette shows them with no query. */
const BUILTIN: ActionId[] = [
  "new-task",
  "view-inbox",
  "view-tasks",
  "view-jira",
  "view-projects",
  "view-playground",
  "toggle-sidebar",
  "quick-open",
];

/** Registers the built-in actions as palette commands while the caller is mounted. */
export function useBuiltinCommands(run?: (action: ActionId) => void) {
  const latest = useRef(run);
  latest.current = run;
  const on = run !== undefined;
  useEffect(() => {
    if (!on) return;
    const offs = BUILTIN.map((id) => {
      const def = ACTIONS.find((a) => a.id === id);
      return registerCommand({ id, label: t(def?.label ?? id), run: () => latest.current?.(id) });
    });
    return () => offs.forEach((off) => off());
  }, [on]);
}

interface Props {
  tasks: Task[];
  onOpenTask: (key: string) => void;
  onClose: () => void;
  /** Runs an app action: the palette registers the General ones as commands while open. */
  run?: (action: ActionId) => void;
  /** Open the Settings view / the daemon logs: offered as the "Ajustes" and "Logs" commands. */
  onOpenSettings?: () => void;
  onOpenLogs?: () => void;
}

/** ⌘K: commands from the registry plus the tasks, filtered by a fuzzy match on the label. */
export function CommandPalette({ tasks, onOpenTask, onClose, run: runAction, onOpenSettings, onOpenLogs }: Props) {
  useBuiltinCommands(runAction);
  const opens = useRef({ onOpenSettings, onOpenLogs });
  opens.current = { onOpenSettings, onOpenLogs };
  useEffect(() => {
    const offs = [
      registerCommand({ id: "open-settings", label: t("Ajustes"), keywords: ["ajustes", "settings"], run: () => opens.current.onOpenSettings?.() }),
      registerCommand({ id: "open-logs", label: t("Logs"), keywords: ["logs", "registro"], run: () => opens.current.onOpenLogs?.() }),
    ];
    return () => offs.forEach((off) => off());
  }, []);
  const commands = useCommands();
  const latest = useMemo(
    () => [...tasks].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [tasks],
  );
  const all = useMemo(
    () => [
      ...commands.map((c) => ({ entry: { id: `c:${c.id}`, label: c.label, hint: c.hint } as PaletteEntry, text: [c.label, ...(c.keywords ?? [])].join(" "), go: c.run })),
      ...latest.map((k) => ({ entry: { id: `t:${k.key}`, label: `${k.key} · ${k.title}` } as PaletteEntry, text: `${k.key} ${k.title}`, go: () => onOpenTask(k.key) })),
    ],
    [commands, latest, onOpenTask],
  );
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    if (!query.trim()) {
      const cs = all.filter((x) => x.entry.id.startsWith("c:")).slice(0, EMPTY_COMMANDS);
      const ts = all.filter((x) => x.entry.id.startsWith("t:")).slice(0, EMPTY_TASKS);
      return [...cs, ...ts];
    }
    return all
      .map((x, i) => ({ x, i, s: fuzzyScore(query, x.text) }))
      .filter((r): r is { x: (typeof all)[number]; i: number; s: number } => r.s !== null)
      .sort((a, b) => b.s - a.s || a.i - b.i) // commands come first in `all`, so ties keep them ahead
      .slice(0, CAP)
      .map((r) => r.x);
  }, [all, query]);

  const run = (entry: PaletteEntry) => {
    const hit = shown.find((x) => x.entry.id === entry.id);
    onClose();
    // After the close commit, so a Dialog the command opens takes the element focused before ⌘K
    // as its opener, not this palette's input (which is about to unmount).
    if (hit) queueMicrotask(hit.go);
  };

  return (
    <Palette
      title={t("Paleta de comandos")}
      placeholder={t("Escribe un comando o una tarea…")}
      entries={shown.map((x) => x.entry)}
      onQueryChange={setQuery}
      onRun={run}
      onClose={onClose}
    />
  );
}
