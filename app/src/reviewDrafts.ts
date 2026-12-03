// The review's line comments before they are sent: per task, in localStorage, so they
// survive tab switches and reloads and show up live in every open window.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReviewDraftComment } from "./api";

export type DraftSide = "add" | "del" | "ctx";

export interface ReviewDraft {
  id: string;
  file: string;
  line: number;
  side: DraftSide;
  text: string;
  created_at: string;
}
/** A draft as the UI shows it; `stale` when its file or line is no longer in the diff. */
export type DraftView = ReviewDraft & { stale: boolean };

export const draftKey = (task: string) => `delilah.review-drafts.${task}`;

function read(task: string): ReviewDraft[] {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(task)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(task: string, drafts: ReviewDraft[]) {
  try {
    if (drafts.length === 0) localStorage.removeItem(draftKey(task));
    else localStorage.setItem(draftKey(task), JSON.stringify(drafts));
  } catch {
    // No storage: the drafts live until the window closes.
  }
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** The drafts of `task`. `present` says whether a draft's line is still in the diff
 *  (false marks it stale; omitted, nothing is). */
export function useReviewDrafts(task: string, present?: (d: ReviewDraft) => boolean) {
  const [drafts, setDrafts] = useState<ReviewDraft[]>(() => read(task));

  useEffect(() => {
    setDrafts(read(task));
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === draftKey(task)) setDrafts(read(task));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [task]);

  const commit = useCallback(
    (next: (cur: ReviewDraft[]) => ReviewDraft[]) => {
      const merged = next(read(task));
      write(task, merged);
      setDrafts(merged);
    },
    [task],
  );
  const add = useCallback(
    (c: Pick<ReviewDraft, "file" | "line" | "side" | "text">) =>
      commit((cur) => [...cur, { ...c, id: newId(), created_at: new Date().toISOString() }]),
    [commit],
  );
  const remove = useCallback((id: string) => commit((cur) => cur.filter((d) => d.id !== id)), [commit]);
  const clear = useCallback(() => commit(() => []), [commit]);

  const view: DraftView[] = useMemo(
    () => drafts.map((d) => ({ ...d, stale: present ? !present(d) : false })),
    [drafts, present],
  );
  return { drafts: view, add, remove, clear };
}

/** Drafts as the daemon takes them: `del` lines are on the old side, the rest on the new. */
export function toSendable(drafts: ReviewDraft[]): ReviewDraftComment[] {
  return drafts.map(({ file, line, side, text }) => ({ file, line, side: side === "del" ? "old" : "new", text }));
}
