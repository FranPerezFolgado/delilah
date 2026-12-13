// The Cambios tab: the files the task's branch changed, and a read-only diff of each. No editing.
import { useEffect, useMemo, useState } from "react";
import { api, type FileChange, type RepoChanges } from "../../api";
import { DiffRows, type DiffRowData } from "../../components/DiffRows";
import { t } from "../../i18n";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Unified diff to rows with line numbers (git's own headers are dropped). */
function parse(diff: string): DiffRowData[] {
  const rows: DiffRowData[] = [];
  let o = 0;
  let n = 0;
  let inHunk = false;
  for (const raw of diff.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      o = Number(hunk[1]);
      n = Number(hunk[2]);
      inHunk = true;
      rows.push({ kind: "hunk", text: raw, old: null, new: null });
    } else if (!inHunk) continue;
    else if (raw.startsWith("+")) rows.push({ kind: "add", text: raw.slice(1), old: null, new: n++ });
    else if (raw.startsWith("-")) rows.push({ kind: "del", text: raw.slice(1), old: o++, new: null });
    else if (raw.startsWith("\\")) rows.push({ kind: "note", text: raw.slice(2), old: null, new: null });
    else if (raw.startsWith(" ")) rows.push({ kind: "ctx", text: raw.slice(1), old: o++, new: n++ });
    else if (raw.startsWith("diff --git")) inHunk = false;
  }
  return rows;
}

export function ChangesTab({ taskKey }: { taskKey: string }) {
  const [repos, setRepos] = useState<RepoChanges[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ repo: string; file: FileChange } | null>(null);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    api.changes(taskKey).then(
      (r) => setRepos(r),
      (e) => setError(message(e)),
    );
  }, [taskKey]);

  useEffect(() => {
    setText(null);
    if (!open) return;
    let alive = true;
    api.diff(taskKey, open.repo, open.file.path).then(
      (d) => alive && setText(d),
      (e) => alive && setError(message(e)),
    );
    return () => {
      alive = false;
    };
  }, [taskKey, open]);

  const rows = useMemo(() => (text ? parse(text) : []), [text]);

  if (open)
    return (
      <section className="m-changes">
        <button type="button" className="btn" onClick={() => { setOpen(null); setError(null); }}>
          {t("Volver a los archivos")}
        </button>
        <p className="mono">{open.file.path}</p>
        {error && <p className="m-error" role="alert">{error}</p>}
        <div className="diff m-diff">
          <DiffRows rows={rows} />
        </div>
      </section>
    );

  const files = (repos ?? []).flatMap((r) => r.files.map((file) => ({ repo: r.repo, file })));
  return (
    <section className="m-changes">
      {error && <p className="m-error" role="alert">{error}</p>}
      {repos && files.length === 0 && <p className="m-empty">{t("Aún no hay cambios.")}</p>}
      <ul className="m-list">
        {files.map(({ repo, file }) => (
          <li key={`${repo}:${file.path}`}>
            <button type="button" className="m-file" onClick={() => setOpen({ repo, file })}>
              <span className="mono">{repo === "." ? file.path : `${repo}/${file.path}`}</span>
              {file.additions !== null && (
                <span className="m-muted">
                  +{file.additions} −{file.deletions}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
