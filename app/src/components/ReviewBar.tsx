import { useState } from "react";
import { api } from "../api";
import { t, tn } from "../i18n";
import { toSendable, type DraftView } from "../reviewDrafts";
import { Button, IconButton } from "./ui";
import "./ReviewBar.css";

/** The box to write a line comment: ⌘↵ saves, Esc cancels. */
export function CommentBox({ onSave, onCancel }: { onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const save = () => {
    const v = text.trim();
    if (v) onSave(v);
  };
  return (
    <div className="rv-box">
      <textarea
        className="input rv-text"
        autoFocus
        rows={3}
        value={text}
        placeholder={t("Escribe un comentario…")}
        aria-label={t("Comentario sobre la línea")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
      />
      <div className="rv-actions">
        <Button variant="ghost" size={28} onClick={onCancel}>
          {t("Cancelar")}
        </Button>
        <Button variant="primary" size={28} onClick={save} disabled={!text.trim()}>
          {t("Añadir comentario")}
        </Button>
      </div>
    </div>
  );
}

/** A draft under its line, with a way to remove it. */
export function DraftCard({ draft, onRemove }: { draft: DraftView; onRemove: (id: string) => void }) {
  return (
    <div className={`rv-card ${draft.stale ? "stale" : ""}`}>
      <div className="rv-card-body selectable">
        <span className="muted mono">{t("Línea {n}", { n: draft.line })}</span>
        {draft.stale && <span className="rv-stale">{t("ya no está en el diff")}</span>}
        <div className="rv-card-text">{draft.text}</div>
      </div>
      <IconButton label={t("Quitar comentario")} icon="close" onClick={() => onRemove(draft.id)} />
    </div>
  );
}

/** The count of drafts and the button that sends them all, as one message, to the task's agent. */
export function ReviewBar({ taskKey, drafts, onSent }: { taskKey: string; drafts: DraftView[]; onSent: () => void }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await api.sendReviewComments(taskKey, toSendable(drafts));
      onSent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rv-bar">
      <span className="rv-count">
        {drafts.length === 0 ? t("Sin comentarios") : tn(drafts.length, "{n} comentario sin enviar", "{n} comentarios sin enviar")}
      </span>
      {error && (
        <span className="error rv-error selectable" role="alert">
          {t("No se pudo enviar: {error}", { error })}
        </span>
      )}
      <Button variant="primary" size={28} onClick={send} disabled={drafts.length === 0 || sending}>
        {sending ? t("Enviando…") : t("Enviar al agente")}
      </Button>
    </div>
  );
}
