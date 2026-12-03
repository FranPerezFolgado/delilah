// What every Bandeja card does with an answer: one request at a time, then the result or the
// reason it failed. Nothing is marked answered until the daemon confirms.
import { useRef, useState } from "react";

export type CardState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "done"; result: string }
  | { kind: "error"; message: string };

export interface CardProps<T> {
  item: T;
  /** False while the feed is stale: nothing may change on the Mac from a screen that may be old. */
  enabled: boolean;
  /** Called once the daemon confirmed the answer, with the text the card shows as result. */
  onSettled?: (id: string, result: string) => void;
}

export function useAnswer(id: string, onSettled?: (id: string, result: string) => void) {
  const [state, setState] = useState<CardState>({ kind: "idle" });
  const running = useRef(false);
  const run = async (send: () => Promise<unknown>, result: string) => {
    if (running.current) return;
    running.current = true;
    setState({ kind: "pending" });
    try {
      await send();
      setState({ kind: "done", result });
      onSettled?.(id, result);
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    } finally {
      running.current = false;
    }
  };
  /** Whether the buttons may be pressed. */
  const open = (enabled: boolean) => enabled && state.kind !== "pending" && state.kind !== "done";
  return { state, run, open };
}
