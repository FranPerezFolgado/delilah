import { useCallback, useEffect, useState } from "react";
import { api, ApiError, taskKind, type BaseStatus, type MergeMethod, type PrAutofix, type PullRequest, type Task, type TaskPrs } from "../api";
import { on } from "../live";
import { openExternal } from "../platform";
import { PR_CI, REVIEWS } from "./PrBadge";
import { t, tn } from "../i18n";
import { relativeTime } from "../time";
import { AutofixControl } from "./AutofixControl";
import { ChecksBlock } from "./ChecksBlock";
import { ArmedBanner, droppedText, MergeWhenGreenButton, METHODS } from "./MergeWhenGreen";
import { OpenPrDialog } from "./OpenPrDialog";
import { Button, ConfirmDialog, Notice, PrChip, pushToast, useDismissal } from "./ui";
import "./PrView.css";

// What to do about each problem the daemon can report with `gh`.
const FIXES: Record<string, string> = {
  missing: "Instala gh: brew install gh",
  "signed-out": "Ejecuta gh auth login",
  "no-access": "Tu cuenta no tiene acceso a este repositorio",
  "unsupported-remote": "El remoto de este repositorio no es de un host que Delilah sepa consultar",
  network: "Sin conexión con el host: se reintenta solo",
  "rate-limited": "Límite de peticiones alcanzado: se reintenta más tarde",
};

// The one-line headline of each problem; the daemon's own message is only shown for kinds we don't know.
const HEADLINES: Record<string, string> = {
  missing: "gh no está instalado",
  "signed-out": "gh no tiene una sesión iniciada",
  "no-access": "Sin acceso a este repositorio",
  "unsupported-remote": "No se pueden consultar las PR de este remoto",
  network: "Sin conexión con el host",
  "rate-limited": "Límite de peticiones alcanzado",
};

const BLOCKING = new Set(["missing", "signed-out", "no-access", "unsupported-remote"]);

const NO_METHODS = "No se pudo saber qué métodos de fusión permite el repositorio";

// Why "Abrir PR" is disabled, by the reason the daemon gives.
const CANNOT: Record<string, string> = {
  "no-commits": "No hay commits nuevos en la rama",
  "has-pr": "Ya hay una PR abierta",
  "no-workspace": "La tarea no tiene workspace",
};

// Why autofix stopped on a PR.
const STOP_REASON: Record<string, string> = {
  limit: "alcanzó el límite de intentos",
  "no-push": "el agente no subió ningún cambio",
  "no-session": "no hay sesión del agente",
};

/** The PR tab: the task's PRs with their checks and review, and the means to link one by URL. */
export function PrView({ owner, task, onTaskChanged, onOpenTerminal }: { owner: string; task?: Task | null; onTaskChanged?: () => void; onOpenTerminal?: () => void }) {
  const [data, setData] = useState<TaskPrs | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The task's own switch: the answer to our last change until the task prop catches up.
  const [override, setOverride] = useState<boolean | null>(null);
  useEffect(() => setOverride(null), [task?.ci_autofix]);
  const isParent = !!task && taskKind(task) === "parent_task";
  // A parent task has no agent to hand a red CI to: null, as without a task.
  const autofix = task && !isParent ? (override ?? !!task.ci_autofix) : null;
  // The daemon refuses autofix changes (409 `terminal`) on a done or a failed task.
  const finished = task?.status.type === "done" || task?.status.type === "failed";

  // Whether a PR can be opened: null while unknown, else the reason it can't (or "" if it can).
  const [cannot, setCannot] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  // Why the proposal failed, kept apart from its text: a parent task may open anyway on `no-commits`.
  const [cannotReason, setCannotReason] = useState<string | null>(null);
  // A merge the daemon held back because the parent task still has live subtasks.
  const [held, setHeld] = useState<{ pr: PullRequest; method: MergeMethod; names: string[] } | null>(null);
  // A started subtask: its tab says how far it is from the parent task's branch.
  const isSubtask = !!task && taskKind(task) === "subtask" && task.status.type !== "queued";
  // Kept with its owner, so another task never shows this one's distance.
  const [baseOf, setBaseOf] = useState<{ owner: string; status: BaseStatus } | null>(null);
  const base = baseOf?.owner === owner ? baseOf.status : null;
  const none = !!data && data.prs.length === 0;
  // Re-asks whenever the set of PRs changes: a repo may be free even if the task has PRs.
  const prKey = data ? data.prs.map((p) => p.id).join(",") : null;

  useEffect(() => {
    if (prKey === null) return;
    let live = true;
    api
      .prProposal(owner)
      .then(() => live && (setCannot(""), setCannotReason(null)))
      .catch((e) => {
        if (!live) return;
        const reason = e instanceof ApiError ? e.reason : undefined;
        setCannotReason(reason ?? null);
        setCannot(reason ? t(CANNOT[reason] ?? e.message) : e instanceof ApiError ? e.message : "");
      });
    return () => {
      live = false;
    };
  }, [owner, prKey]);

  const load = useCallback(() => {
    api
      .taskPrs(owner)
      .then(setData)
      .catch(() => {});
  }, [owner]);

  useEffect(() => {
    load();
    return on("prs", load);
  }, [load]);

  // A parent task's branch may lack the commits of subtasks merged into the integration branch;
  // a subtask's may be behind that branch.
  const loadBase = useCallback(() => {
    if (isParent || isSubtask)
      api
        .baseStatus(owner)
        .then((status) => setBaseOf({ owner, status }))
        .catch(() => {});
  }, [owner, isParent, isSubtask]);
  useEffect(() => {
    loadBase();
    return on("prs", loadBase);
  }, [loadBase]);

  // Merges the parent task's branch into the subtask's (never a rebase).
  const updateBranch = async () => {
    setBusy(true);
    try {
      const r = await api.updateBranch(owner);
      const from = (r.base ?? "main").replace(/^origin\//, "");
      pushToast({
        text:
          r.merged === 0
            ? t("La rama ya estaba al día")
            : r.merged === 1
              ? t("Rama actualizada: 1 commit de {base} integrado", { base: from })
              : t("Rama actualizada: {n} commits de {base} integrados", { n: r.merged, base: from }),
      });
      setBaseOf((b) => b && { ...b, status: { ...b.status, behind_by: 0 } });
      onTaskChanged?.();
      load();
    } catch (e) {
      pushToast({ text: (e as Error).message, kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  const merge = async (pr: PullRequest, method: MergeMethod, confirmLive = false) => {
    setBusy(true);
    setError(null);
    try {
      await (confirmLive ? api.mergePr(owner, pr.id, method, true) : api.mergePr(owner, pr.id, method));
      pushToast({ text: t("PR #{n} fusionada", { n: pr.number }) });
    } catch (e) {
      if (e instanceof ApiError && e.reason === "live-subtasks") {
        const names = e.detail?.subtasks;
        setHeld({ pr, method, names: Array.isArray(names) ? names.map(String) : [] });
      } else setError((e as Error).message);
    } finally {
      // A 409 means the PR changed under us (checks turned failing, …): show where it stands now.
      load();
      setBusy(false);
    }
  };

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const arm = async (pr: PullRequest, method: MergeMethod) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.armMergeWhenGreen(owner, pr.id, method);
      // Green already: the daemon merged at once.
      if (updated.snapshot?.state === "merged") pushToast({ text: t("PR #{n} fusionada", { n: pr.number }) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      load();
      setBusy(false);
    }
  };

  const setAutofixMode = async (f: () => Promise<Task>) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await f();
      setOverride(!!updated.ci_autofix);
      onTaskChanged?.();
      load();
    } catch (e) {
      setError(e instanceof ApiError && e.reason === "terminal" ? t("La tarea ya terminó: el autofix no se puede cambiar") : (e as Error).message);
      // The PR may have changed under us: show where it stands now.
      load();
    } finally {
      setBusy(false);
    }
  };

  const openEmpty = () =>
    run(() => api.openPr(owner, { repo: ".", title: task?.title ?? owner, body: "", draft: true, empty_commit: true }));

  const link = () => {
    const u = url.trim();
    if (!u) return;
    run(async () => {
      await api.linkPr(owner, u);
      setUrl("");
    });
  };

  // With PRs in more than one repo, the cards go under a heading per submodule path.
  const byRepo = new Map<string, PullRequest[]>();
  for (const pr of data?.prs ?? []) byRepo.set(pr.repo, [...(byRepo.get(pr.repo) ?? []), pr]);
  const groups = [...byRepo.entries()];
  const grouped = groups.length > 1;

  const problem = data?.problem;
  const [problemHidden, dismissProblem] = useDismissal(problem ? problem.kind : null);
  const [commitsHidden, dismissCommits] = useDismissal(isParent && base?.subtask_commits ? String(base.subtask_commits) : null);
  // Without a usable gh session nothing can be opened, whatever the proposal says.
  const why = problem && BLOCKING.has(problem.kind) ? t(FIXES[problem.kind]) : cannot;
  const checked = data?.prs.map((p) => p.checked_at).filter((c): c is string => !!c).sort().pop();

  return (
    <div className="pr-view">
      <div className="pr-head">
        <span className="muted">
          {data?.account ? t("Cuenta: {account}", { account: data.account }) : t("Sin cuenta de gh")}
        </span>
        <span className="pr-grow" />
        {autofix !== null && (
          <AutofixControl
            on={autofix}
            busy={busy}
            disabled={finished}
            onChange={(on) => setAutofixMode(() => api.setAutofix(owner, on ? "on" : "off"))}
          />
        )}
        {!none && cannot === "" && (
          <Button variant="primary" size={28} onClick={() => setOpening(true)}>
            {t("Abrir PR")}
          </Button>
        )}
        <Button variant="secondary" size={28} icon="refresh" disabled={busy} onClick={() => run(() => api.refreshPrs(owner))}>
          {t("Recargar")}
        </Button>
      </div>

      {problem && !problemHidden && (
        <Notice className="notice pr-problem" role="alert" onClose={dismissProblem}>
          <span className="c-err">●</span>
          <div className="pr-problem-body">
            <b>{HEADLINES[problem.kind] ? t(HEADLINES[problem.kind]) : problem.message}</b>
            {FIXES[problem.kind] && <div>{t(FIXES[problem.kind])}</div>}
            {(problem.kind === "network" || problem.kind === "rate-limited") && checked && (
              <span className="muted">{t("comprobado {when}", { when: relativeTime(checked) })}</span>
            )}
            <div className="pr-problem-actions">
              {onOpenTerminal && (problem.kind === "signed-out" || problem.kind === "missing") && (
                <Button variant="secondary" size={28} icon="console" onClick={onOpenTerminal}>
                  {t("Abrir una terminal")}
                </Button>
              )}
              <Button variant="secondary" size={28} icon="retry" disabled={busy} onClick={() => run(() => api.refreshPrs(owner))}>
                {t("Reintentar")}
              </Button>
            </div>
          </div>
        </Notice>
      )}
      {error && <div className="error">{error}</div>}
      {isParent && !!base?.subtask_commits && !commitsHidden && (
        <Notice className="pr-base-warning" role="status" onClose={dismissCommits}>
          {t("{n} commits de subtareas fusionados que no están en tu workspace", { n: base.subtask_commits })}
        </Notice>
      )}

      {isSubtask && base?.base && (
        <div className="pr-base-strip" role="status" title={base.base}>
          {base.behind_by > 0 ? (
            <>
              <span>{tn(base.behind_by, "{n} commit por detrás", "{n} commits por detrás")}</span>
              <Button variant="secondary" size={28} icon="merge" disabled={busy} onClick={updateBranch}>
                {t("Actualizar rama")}
              </Button>
            </>
          ) : (
            <span>{t("Al día")}</span>
          )}
        </div>
      )}

      {none && (
        <div className="empty">
          <div>{t("Aún no hay PR")}</div>
          {cannot !== null && (
            <div className="pr-open">
              <Button variant="primary" disabled={!!why} title={why || undefined} onClick={() => setOpening(true)}>
                {t("Abrir PR")}
              </Button>
              {why && <span className="muted">{why}</span>}
              {isParent && cannotReason === "no-commits" && !problem && (
                <Button variant="secondary" disabled={busy} onClick={openEmpty}>
                  {t("Añadir un commit vacío y abrir")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {opening && (
        <OpenPrDialog
          owner={owner}
          onClose={() => setOpening(false)}
          onOpened={() => {
            setOpening(false);
            load();
          }}
        />
      )}
      {groups.map(([repo, prs]) => (
        <div key={repo} className="pr-group">
          {(grouped || prs.some(isOutside)) && <h3 className="pr-group-title mono">{repo}</h3>}
          {prs.map((pr) => (
            <PrCard
              key={pr.id}
              pr={pr}
              disabled={busy || finished}
              grouped={grouped}
              taskAutofix={autofix}
              noAgent={isParent}
              onRetryAutofix={() => setAutofixMode(() => api.setAutofix(owner, "retry", undefined, pr.id))}
              onUnlink={() => run(() => api.unlinkPr(owner, pr.id))}
              onMerge={(method) => merge(pr, method)}
              onArm={(method) => arm(pr, method)}
              onDisarm={() => run(() => api.disarmMergeWhenGreen(owner, pr.id))}
              onRerun={(name) => api.rerunCheck(owner, pr.id, name).then(load)}
              parentReady={isParent ? (task?.subtask_progress?.ready ?? null) : null}
              onReady={() => run(() => api.markReady(owner, pr.id))}
            />
          ))}
        </div>
      ))}

      {held && (
        <ConfirmDialog
          danger
          title={t("Subtareas sin terminar")}
          body={t("Estas subtareas siguen activas: {names}. Se quedarán sin integrar. ¿Fusionar igualmente?", { names: held.names.join(", ") })}
          action={t("Fusionar igualmente")}
          onClose={() => setHeld(null)}
          onConfirm={() => {
            const h = held;
            setHeld(null);
            merge(h.pr, h.method, true);
          }}
        />
      )}

      <div className="pr-link">
        <input
          className="input"
          value={url}
          placeholder="https://github.com/…/pull/42"
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && link()}
        />
        <Button variant="secondary" disabled={busy || !url.trim()} onClick={link}>
          {t("Vincular por URL")}
        </Button>
      </div>
    </div>
  );
}

/** The one-line state of autofix on a PR; no record means "watching" if the task has it on. */
/** A PR in a repo outside the workspace: its `repo` is `host/owner/name`. */
function isOutside(pr: PullRequest): boolean {
  return pr.repo === `${pr.host}/${pr.owner_name}`;
}

function autofixText(a: PrAutofix | null | undefined, taskOn: boolean): string {
  if (!taskOn) return t("Autofix: apagado");
  if (!a) return t("Autofix: vigilando");
  if (a.state === "watching") return t("Autofix: vigilando");
  if (a.state === "fixing") return t("Arreglando CI: intento {n} de {limit}", { n: a.attempts, limit: a.limit });
  const why = a.reason ? STOP_REASON[a.reason] : undefined;
  return why ? `${t("Autofix: parado")} · ${t(why)}` : t("Autofix: parado");
}

function PrCard({
  pr,
  disabled,
  grouped,
  taskAutofix,
  noAgent,
  onRetryAutofix,
  onUnlink,
  onMerge,
  onArm,
  onDisarm,
  onRerun,
  parentReady,
  onReady,
}: {
  pr: PullRequest;
  disabled: boolean;
  grouped: boolean;
  taskAutofix: boolean | null;
  noAgent: boolean;
  onRetryAutofix: () => void;
  onUnlink: () => void;
  onMerge: (method: MergeMethod) => void;
  onArm: (method: MergeMethod) => void;
  onDisarm: () => void;
  onRerun: (name: string) => Promise<unknown>;
  /** A parent task: whether all its subtasks are merged, so a draft PR can go ready. Null otherwise. */
  parentReady: boolean | null;
  onReady: () => void;
}) {
  const s = pr.snapshot;
  const [confirming, setConfirming] = useState(false);
  const method = pr.method ?? s?.merge_methods?.[0];
  // A subtask's PR aimed somewhere other than its parent's branch (no retarget action).
  const misbased = !!pr.base_branch && !!pr.expected_base && pr.base_branch !== pr.expected_base;
  const openDraft = !!s?.draft && s.state === "open";
  const showReady = parentReady === true && openDraft;
  const notReady = t("Disponible cuando todas las subtareas estén integradas");
  const [baseHidden, dismissBase] = useDismissal(misbased ? `${pr.base_branch}→${pr.expected_base}` : null);
  const [readyHidden, dismissReady] = useDismissal(showReady ? `${pr.id}` : null);
  // Why "Fusionar" is unavailable, or null when it can go ahead.
  const blocked = !s
    ? null
    : !method
      ? t(NO_METHODS)
      : s.ci !== "success"
        ? s.ci === "failure"
          ? t("Hay checks fallando")
          : t("Los checks aún no han terminado correctamente")
        : null;
  const replaced = pr.replaced_by != null;
  const mwg = pr.merge_when_green;
  const armed = mwg && !mwg.dropped ? mwg : null;
  const dropped = mwg?.dropped ? droppedText(mwg.dropped.reason) : null;
  // Only an open, non-draft PR with checks to wait for; one without checks can just merge.
  const canArm = !armed && s?.state === "open" && !s.draft && s.checks.length > 0;
  const comments = s?.review_comments ?? [];
  const failedChecks = (s?.checks ?? []).filter((c) => c.outcome === "failure").map((c) => c.name);
  return (
    <section className={`pr-card${replaced ? " pr-replaced" : ""}`} style={replaced ? { opacity: 0.6 } : undefined}>
      <div className="pr-card-top">
        <span className="pr-chip">
          <PrChip pr={{ number: pr.number, snapshot: s }} />
        </span>
        <a
          className="pr-title"
          href={pr.url}
          onClick={(e) => {
            e.preventDefault();
            openExternal(pr.url);
          }}
        >
          {s?.title ?? pr.owner_name}
        </a>
        {s?.draft && s.state === "open" && <span className="pr-draft">{t("Borrador")}</span>}
        {replaced && <span className="pr-source">{t("reemplazada")}</span>}
        <span className="pr-grow" />
        <Button variant="ghost" size={28} disabled={disabled} onClick={onUnlink}>
          {t("Desvincular")}
        </Button>
      </div>
      <div className="muted pr-meta">
        {!grouped && !isOutside(pr) && pr.repo !== "." && <span className="mono">{pr.repo}</span>}
        {pr.linked_by === "agent" && <span className="pr-source">{t("agente")}</span>}
        {s && <span>{t("hacia {base}", { base: s.base })}</span>}
        {s?.review_decision && <span>{t(REVIEWS[s.review_decision])}</span>}
        {s && <span>{t("{n} comentarios", { n: s.comments })}</span>}
        {s && <span>{t(PR_CI[s.ci])}</span>}
        {pr.checked_at && <span>{t("comprobado {when}", { when: relativeTime(pr.checked_at) })}</span>}
      </div>
      {misbased && !baseHidden && (
        <Notice className="pr-base-warning" role="alert" onClose={dismissBase}>
          {t("Esta PR apunta a {base}, pero debería apuntar a {expected}", { base: pr.base_branch ?? "", expected: pr.expected_base ?? "" })}
        </Notice>
      )}
      {showReady && !readyHidden && (
        <Notice className="pr-ready-hint" onClose={dismissReady}>
          <span>{t("Todas las subtareas están fusionadas: la PR puede salir de borrador")}</span>
          <Button variant="primary" size={28} disabled={disabled} onClick={onReady}>
            {t("Marcar como lista")}
          </Button>
        </Notice>
      )}
      {parentReady === false && openDraft && (
        <div className="pr-ready-hint">
          <Button variant="secondary" size={28} disabled title={notReady}>
            {t("Marcar como lista")}
          </Button>
          <span className="muted">{notReady}</span>
        </div>
      )}
      {!noAgent && (pr.autofix || taskAutofix !== null) && (
        <div className="muted pr-meta pr-autofix">
          <span>{autofixText(pr.autofix, !!taskAutofix)}</span>
          {pr.autofix?.state === "fixing" && failedChecks.length > 0 && (
            <span>{t("Checks fallidos: {names}", { names: failedChecks.join(", ") })}</span>
          )}
          {pr.autofix?.state === "fixing" && pr.autofix.sent_at && (
            <span>{t("enviado {when}", { when: relativeTime(pr.autofix.sent_at) })}</span>
          )}
          {taskAutofix && pr.autofix?.state === "stopped" && (
            <Button variant="secondary" size={28} icon="retry" disabled={disabled} onClick={onRetryAutofix}>
              {t("Reintentar autofix")}
            </Button>
          )}
        </div>
      )}
      {pr.error && <div className="c-err pr-meta">{pr.error}</div>}
      {s && <ChecksBlock checks={s.checks} total={s.checks_total} shown={s.checks_shown} onRerun={onRerun} />}
      {comments.length > 0 && (
        <ul className="pr-comments" role="list" aria-label={t("Comentarios de revisión")}>
          {comments.map((c, i) => (
            <li key={i}>
              <div className="muted pr-comment-head">
                <b>{c.author}</b>
                {c.path && <span className="mono">{c.line ? `${c.path}:${c.line}` : c.path}</span>}
                <span>{relativeTime(c.at)}</span>
              </div>
              <div className="selectable">{c.body}</div>
            </li>
          ))}
        </ul>
      )}
      {armed && <ArmedBanner method={armed.method} merging={armed.state === "merging"} disabled={disabled || armed.state === "merging"} ci={pr.snapshot?.ci} onCancel={onDisarm} />}
      {dropped && !armed && <div className="muted pr-armed-dropped" role="status">{dropped}</div>}
      <div className="pr-actions">
        <Button variant="secondary" size={28} icon="external" onClick={() => openExternal(pr.url)}>
          {t("Abrir en GitHub")}
        </Button>
        {/* The notice can be closed; the action it carried stays here. */}
        {showReady && readyHidden && (
          <Button variant="secondary" size={28} disabled={disabled} onClick={onReady}>
            {t("Marcar como lista")}
          </Button>
        )}
        {s?.state === "open" && (
          <>
            <Button
              variant="primary"
              size={28}
              icon="merge"
              disabled={disabled || !!blocked}
              title={blocked ?? undefined}
              onClick={() => setConfirming(true)}
            >
              {t("Fusionar")}
            </Button>
            {canArm && s && method && <MergeWhenGreenButton number={pr.number} base={s.base} method={method} disabled={disabled} onArm={onArm} />}
            {blocked ? (
              <span className="muted pr-merge-note">{blocked}</span>
            ) : (
              method && <span className="muted pr-merge-note">{t("Método: {method}", { method: METHODS[method] })}</span>
            )}
          </>
        )}
      </div>
      {confirming && method && (
        <ConfirmDialog
          title={t("Fusionar #{n}", { n: pr.number })}
          body={t("Se fusionará #{n} en {base} con el método {method}.", { n: pr.number, base: s!.base, method: METHODS[method] })}
          action={t("Fusionar")}
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            onMerge(method);
          }}
        />
      )}
    </section>
  );
}
