import { Fragment, type ReactNode } from "react";
import { t } from "../i18n";
import "./DiffRows.css";
export type DiffRowKind = "add" | "del" | "ctx" | "hunk" | "note";

export interface DiffRowData {
  kind: DiffRowKind;
  old: number | null;
  new: number | null;
  text: string;
}

interface Props {
  rows: DiffRowData[];
  /** Adds a comment button to every line that has a number (add, del, ctx). */
  onComment?: (row: DiffRowData, side: "add" | "del" | "ctx", line: number) => void;
  /** Extra content drawn right under a row (its comments, a comment box). */
  commentsAt?: (row: DiffRowData) => ReactNode;
}

function commentLabel(kind: string, n: number) {
  if (kind === "add") return t("Comentar línea {n} (añadida)", { n });
  if (kind === "del") return t("Comentar línea {n} (eliminada)", { n });
  return t("Comentar línea {n}", { n });
}

/** The rows of a diff with old and new line numbers (the `.diff` block's content). */
export function DiffRows({ rows, onComment, commentsAt }: Props) {
  return (
    <>
      {rows.map((r, i) => {
        const extra = commentsAt?.(r);
        const line = r.kind === "del" ? r.old : r.new;
        const row =
          r.kind === "hunk" || r.kind === "note" ? (
            <div className={`dl ${r.kind}`}>
              <span className="ln" />
              <span className="ln" />
              <span className="code">{r.text}</span>
            </div>
          ) : (
            <div className={`dl ${r.kind}`}>
              <span className="ln">{r.old ?? ""}</span>
              <span className="ln">{r.new ?? ""}</span>
              <span className="code">
                <span className="sign">{r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "}</span>
                {r.text}
              </span>
              {onComment && line !== null && (
                <button type="button" className="dl-comment" aria-label={commentLabel(r.kind, line)} onClick={() => onComment(r, r.kind as "add" | "del" | "ctx", line)}>
                  +
                </button>
              )}
            </div>
          );
        return extra ? (
          <Fragment key={i}>
            {row}
            {extra}
          </Fragment>
        ) : (
          <Fragment key={i}>{row}</Fragment>
        );
      })}
    </>
  );
}
