// Nueva: launch work from the phone. Nothing starts until "Revisar" has been confirmed in the
// sheet, which says the project, the agent, the base branch and what will run. "Guardar en
// backlog" only saves the task.
import { useEffect, useRef, useState } from "react";
import { api, type AgentProvider, type BranchList, type Project, type Session } from "../../api";
import { t } from "../../i18n";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { useActionsEnabled } from "../live";
import { navigate } from "../router";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const CLAUDE = "claude";

/** The task's open Claude session, the one an attachment note goes to. */
const claudeOf = (sessions: Session[], key: string) =>
  sessions.find((s) => s.task === key && s.kind === "claude" && !s.closed);

export function New() {
  const enabled = useActionsEnabled();
  const [projects, setProjects] = useState<Project[]>([]);
  const [agents, setAgents] = useState<AgentProvider[]>([{ id: CLAUDE, name: "Claude" }]);
  const [project, setProject] = useState("");
  const [agent, setAgent] = useState(CLAUDE);
  const [branches, setBranches] = useState<BranchList | null>(null);
  const [base, setBase] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    api
      .projects()
      .then((ps) => {
        if (!alive) return;
        setProjects(ps);
        setProject((p) => p || ps[0]?.name || "");
      })
      .catch((e) => alive && setError(message(e)));
    api
      .agents()
      .then((a) => alive && setAgents(a))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!project) return;
    let alive = true;
    setBranches(null);
    api
      .branches(project)
      .then((b) => {
        if (!alive) return;
        setBranches(b);
        setBase(b.default);
      })
      .catch(() => alive && setBase(""));
    return () => {
      alive = false;
    };
  }, [project]);

  const current = projects.find((p) => p.name === project);
  const templates = current?.settings.templates ?? [];
  const ready = enabled && !!title.trim() && !!project;
  // Only a choice that differs from today's goes in the request.
  const baseOverride = branches && base && base !== branches.default ? base : undefined;
  const agentOverride = agent !== CLAUDE ? agent : undefined;
  const agentName = agents.find((a) => a.id === agent)?.name ?? agent;

  const saveToBacklog = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.createTask({ title: title.trim(), project, free: true, notes: notes.trim() || undefined });
      setSaved(project);
      setTitle("");
      setNotes("");
      setFiles([]);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const launch = async () => {
    setBusy(true);
    setError(null);
    let key = "";
    try {
      const task = await api.run({
        key: "",
        title: title.trim(),
        project,
        submodules: [],
        free: true,
        notes: notes.trim() || undefined,
        base_branch: baseOverride,
        agent: agentOverride,
      });
      key = task.key;
    } catch (e) {
      setError(message(e));
      setBusy(false);
      return;
    }
    // The task is running now: a failed attachment does not undo that.
    try {
      if (files.length) {
        const paths: string[] = [];
        for (const f of files) paths.push((await api.attachFile(key, f)).path);
        const session = claudeOf(await api.sessions(), key);
        if (session) await api.reply(session.id, `${t("Imágenes adjuntas:")}\n${paths.join("\n")}`);
      }
    } catch (e) {
      setError(message(e));
      setBusy(false);
      setReviewing(false);
      navigate({ name: "task", key });
      return;
    }
    setBusy(false);
    navigate({ name: "task", key });
  };

  return (
    <section className="m-new">
      <h2>{t("Nueva tarea")}</h2>
      <label>
        {t("Proyecto")}
        <select value={project} onChange={(e) => setProject(e.target.value)}>
          {projects.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Agente")}
        <select value={agent} onChange={(e) => setAgent(e.target.value)}>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Rama base")}
        <select value={base} onChange={(e) => setBase(e.target.value)} disabled={!branches}>
          {(branches?.branches ?? []).map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Título")}
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        {t("Instrucciones")}
        <textarea rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {templates.length > 0 && (
        <div className="m-chips" aria-label={t("Plantillas")}>
          {templates.map((tpl) => (
            <button key={tpl.name} type="button" className="btn" onClick={() => setNotes((n) => (n ? `${n}\n${tpl.text}` : tpl.text))}>
              {tpl.name}
            </button>
          ))}
        </div>
      )}
      <div className="m-attach">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/heic,image/webp"
          multiple
          hidden
          aria-label={t("Elegir imágenes")}
          onChange={(e) => {
            setFiles((old) => [...old, ...Array.from(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          {t("Adjuntar")}
        </button>
        {files.map((f, i) => (
          <button
            key={`${f.name}-${i}`}
            type="button"
            className="btn"
            aria-label={t("Quitar {name}", { name: f.name })}
            onClick={() => setFiles((old) => old.filter((_, j) => j !== i))}
          >
            {f.name} ×
          </button>
        ))}
      </div>
      {error && !reviewing && <p className="m-error" role="alert">{error}</p>}
      {saved && <p className="m-toast" role="status">{t("Guardada en el backlog de {project}", { project: saved })}</p>}
      <div className="m-actions">
        <button type="button" className="btn btn-p" disabled={!ready || busy} onClick={() => { setSaved(null); setReviewing(true); }}>
          {t("Revisar")}
        </button>
        <button type="button" className="btn" disabled={!ready || busy} onClick={saveToBacklog}>
          {t("Guardar en backlog")}
        </button>
      </div>
      {reviewing && (
        <ConfirmSheet
          title={t("Revisar y empezar")}
          confirmLabel={t("Iniciar")}
          onConfirm={launch}
          onCancel={() => { setReviewing(false); setError(null); }}
          busy={busy}
          disabled={!ready}
          error={error}
        >
          <dl className="m-review">
            <dt>{t("Proyecto")}</dt>
            <dd>{project}</dd>
            <dt>{t("Agente")}</dt>
            <dd>{agentName}</dd>
            <dt>{t("Rama base")}</dt>
            <dd>{base || branches?.default || t("La de siempre")}</dd>
            <dt>{t("Qué se ejecutará")}</dt>
            <dd>
              {title.trim()}
              {notes.trim() && <span className="m-muted"> · {notes.trim().slice(0, 200)}</span>}
              {files.length > 0 && <span className="m-muted"> · {t("{n} imágenes adjuntas", { n: files.length })}</span>}
            </dd>
          </dl>
        </ConfirmSheet>
      )}
    </section>
  );
}
