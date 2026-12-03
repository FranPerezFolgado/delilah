import { useEffect, useRef, useState, type ReactNode } from "react";
import { t, tn } from "../i18n";
import type { UpdateIntent, UpdateState } from "../updates";
import { Markdown } from "./Markdown";
import { Button, CloseButton } from "./ui";
import "./UpdateNotice.css";

interface Props {
  state: UpdateState;
  dispatch: (event: UpdateIntent) => void;
  /** The installed version, shown when up to date. */
  installed?: string;
}

/** States that need an answer now open their panel by themselves. */
const opensItself = (s: UpdateState) => s.kind === "confirmSessions" || s.kind === "error";

/**
 * The update flow as a pill in the status bar, with a panel above it for the details and the
 * buttons; nothing when idle. It never takes room over the views.
 */
export function UpdateNotice({ state, dispatch, installed }: Props) {
  const [open, setOpen] = useState(() => opensItself(state));
  const [notesOpen, setNotesOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLButtonElement>(null);

  // Only a change of state reopens or closes it, not a new object for the same one.
  useEffect(() => setOpen(opensItself(state)), [state.kind]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[aria-modal="true"]')) return;
      setOpen(false);
      pill.current?.focus();
    };
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  /** A pill that opens a panel with `body`. */
  const withPanel = (label: string, body: ReactNode, tone?: "wait" | "err") => (
    <span ref={root} className="un">
      <button
        type="button"
        ref={pill}
        className={`un-pill${tone ? ` un-${tone}` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
      </button>
      {open && (
        <div className="un-panel" role="group" aria-label={label}>
          {body}
        </div>
      )}
    </span>
  );
  const chip = (label: string, extra?: ReactNode) => (
    <span className="un">
      <span className="un-pill un-static" role="status">{label}</span>
      {extra}
    </span>
  );

  switch (state.kind) {
    case "idle":
      return null;
    case "checking":
      // Only a manual check shows anything.
      return state.manual ? chip(t("Buscando actualizaciones…")) : null;
    case "upToDate":
      return chip(
        installed ? t("Delilah está al día ({version})", { version: installed }) : t("Delilah está al día"),
        <CloseButton onClick={() => dispatch({ type: "close" })} />,
      );
    case "available":
      return withPanel(
        t("Delilah {version} disponible", { version: state.version }),
        <>
          {state.notes && (
            <>
              <Button variant="ghost" size={28} onClick={() => setNotesOpen((o) => !o)}>{t("Abrir novedades")}</Button>
              {notesOpen && <div className="un-notes"><Markdown text={state.notes} remoteImages="click" /></div>}
            </>
          )}
          <div className="un-actions">
            <Button variant="ghost" size={28} onClick={() => dispatch({ type: "later" })}>{t("Más tarde")}</Button>
            <Button variant="primary" size={28} onClick={() => dispatch({ type: "requestUpdate" })}>{t("Actualizar")}</Button>
          </div>
        </>,
        "wait",
      );
    case "downloading": {
      const pct = state.total ? Math.min(100, Math.floor((state.received / state.total) * 100)) : null;
      return chip(
        pct === null ? t("Descargando…") : t("Descargando… {pct}%", { pct }),
        <progress className="un-progress" max={100} value={pct ?? undefined} />,
      );
    }
    case "installing":
      return chip(t("Instalando y reiniciando…"));
    case "error":
      return withPanel(
        state.version ? t("No se pudo actualizar") : t("No se pudo buscar actualizaciones"),
        <>
          <p className="un-text">
            {state.version
              ? t("No se pudo actualizar: {reason}", { reason: state.reason })
              : t("No se pudo buscar actualizaciones: {reason}", { reason: state.reason })}
          </p>
          <div className="un-actions">
            <Button variant="ghost" size={28} onClick={() => dispatch({ type: "close" })}>{t("Cerrar")}</Button>
            <Button variant="primary" size={28} onClick={() => dispatch({ type: "retry" })}>{t("Reintentar")}</Button>
          </div>
        </>,
        "err",
      );
    case "confirmSessions":
      return withPanel(
        t("Actualización pendiente"),
        <>
          <p className="un-text">
            {tn(state.running, "Hay {n} sesión en marcha; se detendrá al actualizar", "Hay {n} sesiones en marcha; se detendrán al actualizar")}
          </p>
          <div className="un-actions">
            <Button variant="ghost" size={28} onClick={() => dispatch({ type: "cancel" })}>{t("Cancelar")}</Button>
            <Button variant="ghost" size={28} onClick={() => dispatch({ type: "whenIdle" })}>{t("Cuando terminen")}</Button>
            <Button variant="primary" size={28} onClick={() => dispatch({ type: "now" })}>{t("Actualizar ahora")}</Button>
          </div>
        </>,
        "wait",
      );
    case "waiting":
      return withPanel(
        t("Actualización pendiente"),
        <>
          <p className="un-text">
            {tn(state.running, "Se actualizará cuando termine {n} sesión", "Se actualizará cuando terminen {n} sesiones")}
          </p>
          <div className="un-actions">
            <Button variant="ghost" size={28} onClick={() => dispatch({ type: "cancel" })}>{t("Cancelar")}</Button>
            <Button variant="primary" size={28} onClick={() => dispatch({ type: "now" })}>{t("Actualizar ahora")}</Button>
          </div>
        </>,
        "wait",
      );
  }
}
