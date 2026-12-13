// A question with options: tap one (a single question with one choice sends at once) or write
// your own answer.
import { useState } from "react";
import { api, type AskQuestion, type InboxItem } from "../../../api";
import { t } from "../../../i18n";
import { CardStatus } from "./CardStatus";
import { useAnswer, type CardProps } from "./useAnswer";

export function QuestionCard({ item, enabled, onSettled }: CardProps<InboxItem>) {
  const { state, run, open } = useAnswer(item.id, onSettled);
  const ask = item.ask;
  const questions = ask?.questions ?? [];
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const instant = questions.length === 1 && !questions[0].multiSelect;
  const answerOf = (q: AskQuestion) => own[q.question]?.trim() || (picked[q.question] ?? []).join(", ");
  const complete = questions.length > 0 && questions.every((q) => answerOf(q));

  const send = (answers: Record<string, string>) =>
    run(async () => {
      const res = await api.answerAsk(ask!.id, answers);
      if (res?.error) throw new Error(res.error);
    }, t("Respondido"));

  const choose = (q: AskQuestion, label: string) => {
    if (!open(enabled)) return;
    if (instant) return void send({ [q.question]: label });
    setPicked((p) => {
      const now = p[q.question] ?? [];
      const next = q.multiSelect ? (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]) : [label];
      return { ...p, [q.question]: next };
    });
  };

  return (
    <article className="m-card" data-kind="question">
      <h3>{item.title}</h3>
      {questions.map((q) => (
        <fieldset key={q.question} className="m-question">
          <legend className="selectable">{q.question}</legend>
          {q.options.map((o) => (
            <button
              key={o.label}
              type="button"
              className={`btn ${(picked[q.question] ?? []).includes(o.label) ? "btn-p" : ""}`}
              aria-pressed={(picked[q.question] ?? []).includes(o.label)}
              disabled={!open(enabled)}
              onClick={() => choose(q, o.label)}
            >
              {o.label}
            </button>
          ))}
          <input
            type="text"
            aria-label={t("Otra respuesta")}
            placeholder={t("Otra respuesta")}
            value={own[q.question] ?? ""}
            disabled={!open(enabled)}
            onChange={(e) => setOwn((o) => ({ ...o, [q.question]: e.target.value }))}
          />
        </fieldset>
      ))}
      <div className="m-actions">
        <button
          type="button"
          className="btn btn-p"
          disabled={!open(enabled) || !complete}
          onClick={() => send(Object.fromEntries(questions.map((q) => [q.question, answerOf(q)])))}
        >
          {t("Enviar")}
        </button>
      </div>
      <CardStatus state={state} />
    </article>
  );
}
