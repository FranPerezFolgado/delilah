// The Conversación tab: what the agent and you said, quick replies and a composer. Agent text is
// Markdown turned into elements, never HTML; links open in a new tab of the phone's browser and
// images are not loaded (an image URL in agent text would tell its host the message was read).
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, type ConversationEntry, type Session } from "../../api";
import { t } from "../../i18n";
import { safeUrl } from "../../markdown";
import { useActionsEnabled, type Live } from "../live";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SafeMarkdown({ text }: { text: string }) {
  return (
    <div className="m-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => url}
        components={{
          a: ({ href = "", children }) =>
            safeUrl(href) === "external" ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ alt }) => <span>{alt ?? ""}</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function Entry({ e }: { e: ConversationEntry }) {
  switch (e.kind) {
    case "user":
      return <p className="m-msg user">{e.text}</p>;
    case "claude":
      return (
        <div className="m-msg claude">
          <SafeMarkdown text={e.text} />
        </div>
      );
    case "tool":
      return <p className="m-msg note m-muted">{e.summary}</p>;
    case "card":
      return e.outcome === "pending" ? <p className="m-msg note m-muted">{t("Espera tu respuesta en la Bandeja.")}</p> : null;
    default:
      return null;
  }
}

export function Conversation({ session, live }: { session: Session; live: Live | null }) {
  const enabled = useActionsEnabled();
  const [entries, setEntries] = useState<ConversationEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const seq = useRef(0);
  const id = session.id;

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const c = await api.conversation(id);
      if (mine === seq.current) {
        setEntries(c.entries);
        setError(null);
      }
    } catch (e) {
      if (mine === seq.current) setError(message(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
    return live?.onEvent((type) => {
      if (type === "sessions" || type === "conversations" || type === "activity" || type === "resync") void load();
    });
  }, [live, load]);

  const send = async (body: string, clear: boolean) => {
    const msg = body.trim();
    if (!msg || busy || !enabled) return;
    setBusy(true);
    setSent(false);
    try {
      await api.reply(id, msg);
      if (clear) setText("");
      setError(null);
      setSent(true);
      void load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const chips = [t("Sí"), t("No"), t("Continúa")];
  return (
    <section className="m-conversation">
      <div className="m-log">
        {entries?.map((e) => <Entry key={e.id} e={e} />)}
        {entries && entries.length === 0 && <p className="m-empty">{t("Aún no hay mensajes.")}</p>}
      </div>
      {error && <p className="m-error" role="alert">{error}</p>}
      {sent && <p className="m-toast" role="status">{t("Mensaje enviado a Delilah")}</p>}
      <div className="m-chips">
        {chips.map((c) => (
          <button key={c} type="button" className="btn" disabled={!enabled || busy} onClick={() => void send(c, false)}>
            {c}
          </button>
        ))}
      </div>
      <form
        className="m-composer"
        onSubmit={(ev) => {
          ev.preventDefault();
          void send(text, true);
        }}
      >
        <textarea aria-label={t("Mensaje")} value={text} rows={2} onChange={(ev) => setText(ev.target.value)} />
        <button type="submit" className="btn btn-p" disabled={!enabled || busy || !text.trim()}>
          {t("Enviar")}
        </button>
      </form>
    </section>
  );
}
