import { useRef, useState, type RefObject } from "react";
import { t } from "../i18n";
import { api, ApiError, type Session } from "../api";
import { ConfirmDialog, Segmented } from "./ui";
import { useContainerWidth } from "../useWidth";
import "./SessionViewSwitch.css";

export type SessionView = "chat" | "terminal";

/** Dividir is unavailable when its container is narrower than this. */
export const SPLIT_MIN_WIDTH = 900;

type SplitSession = Pick<Session, "id" | "live" | "runtime" | "effective_runtime"> & { name: string };

/** Dividir: the open chat session beside ANOTHER session's terminal. UI-only state: the caller
 *  keeps it (never sent to the daemon) and decides which panes to show. */
export interface SplitProps {
  /** The session open now. */
  current: Pick<Session, "id" | "live" | "runtime" | "effective_runtime">;
  /** The task's sessions, with the name to show in «Junto a». */
  sessions: SplitSession[];
  active: boolean;
  /** The terminal session on the right. */
  withId: string | null;
  onChange: (next: { active: boolean; withId: string | null }) => void;
  /** The element whose width decides the 900 px rule (default: the switch itself). */
  containerRef?: RefObject<HTMLElement | null>;
}

const isChat = (s: Pick<Session, "live" | "runtime" | "effective_runtime">) => (s.live ? (s.runtime ?? "pty") : (s.effective_runtime ?? s.runtime ?? "pty")) === "stream";

/** The sessions that can sit beside `current`: live terminal sessions, when `current` is a chat. */
export function splitCandidates(current: SplitProps["current"], sessions: SplitSession[]): SplitSession[] {
  if (!isChat(current)) return [];
  return sessions.filter((s) => s.id !== current.id && s.live && !isChat(s));
}

export type SessionViewSwitchProps =
  /** View-only, for sessions whose runtime can't change (a project's): no confirmation,
   *  no daemon call, never disabled. */
  | { mode: "view"; view: SessionView; chooseView: (view: SessionView) => void; split?: SplitProps }
  /** Runtime (default): changes the session's runtime, after a confirmation. */
  | {
      mode?: "runtime";
      session: Pick<Session, "id" | "live" | "runtime" | "effective_runtime">;
      /** A turn is running: switching would cut it. */
      busy?: boolean;
      /** After the runtime changed (the caller refreshes its sessions). */
      onChanged?: () => void;
      onError?: (message: string) => void;
      split?: SplitProps;
    };

/** A failed action as human Spanish text: the daemon's English messages never reach the screen. */
export function humanError(e: unknown): string {
  const m = e instanceof ApiError ? e.message.toLowerCase() : "";
  if (m.includes("wait for the turn")) return t("Espera a que termine el turno");
  if (m.includes("segundo plano") || m.includes("background work")) return t("Hay trabajo en segundo plano: espera a que termine o pulsa Detener");
  if (m.includes("switch runtime")) return t("Solo las sesiones de Claude de una tarea cambian de modo.");
  if (m.includes("already runs in")) return t("La sesión ya está en ese modo.");
  if (m.includes("does not exist") || m.includes("not found")) return t("Ya no existe.");
  return t("No se pudo completar la acción");
}

/** Chat | Terminal for the open session. In runtime mode, changing it asks first. */
export function SessionViewSwitch(props: SessionViewSwitchProps) {
  const [target, setTarget] = useState<SessionView | null>(null);
  const own = useRef<HTMLDivElement>(null);
  const { split } = props;
  const width = useContainerWidth(split?.containerRef ?? own);
  let base: SessionView;
  let busy = false;
  if (props.mode === "view") {
    base = props.view;
  } else {
    const { session } = props;
    busy = !!props.busy;
    const running = session.runtime ?? "pty";
    // The next launch decides what a stopped session will be.
    const runtime = session.live ? running : (session.effective_runtime ?? running);
    base = runtime === "stream" ? "chat" : "terminal";
  }
  const value: SessionView | "split" = split?.active ? "split" : base;
  const reason = busy ? t("Espera a que termine el turno") : undefined;

  const candidates = split ? splitCandidates(split.current, split.sessions) : [];
  const splitReason = !split
    ? undefined
    : width < SPLIT_MIN_WIDTH
      ? t("Dividir necesita una ventana de al menos {n} px", { n: SPLIT_MIN_WIDTH })
      : candidates.length === 0
        ? t("Necesita una sesión de terminal y otra de chat")
        : undefined;
  const partner = split && (candidates.find((c) => c.id === split.withId) ?? candidates[0]);

  const pick = (v: string) => {
    if (split && v === "split") {
      if (!split.active && partner) split.onChange({ active: true, withId: partner.id });
      return;
    }
    const next = v as SessionView;
    // Leaving Dividir: the split goes off; the rest is as ever.
    if (split?.active) split.onChange({ active: false, withId: split.withId });
    if (next === value || (split?.active && next === base)) return;
    if (props.mode === "view") props.chooseView(next);
    else setTarget(next);
  };

  const confirm = () => {
    const mode = target;
    setTarget(null);
    if (!mode || props.mode === "view") return;
    const { session, onChanged, onError } = props;
    api.setSessionRuntime(session.id, mode).then(
      () => onChanged?.(),
      (e) => onError?.(t("No se pudo cambiar: {error}", { error: humanError(e) })),
    );
  };

  return (
    <div className="svs" ref={own}>
      <Segmented
        mode="pressed"
        label={t("Vista de la sesión")}
        value={value}
        onChange={pick}
        options={[
          { value: "chat", label: t("Chat"), tag: "beta", disabled: busy, title: reason },
          { value: "terminal", label: t("Terminal"), disabled: busy, title: reason },
          ...(split ? [{ value: "split", label: t("Dividir"), disabled: !split.active && !!splitReason, title: split.active ? undefined : splitReason }] : []),
        ]}
      />
      {split?.active && (
        <label className="svs-with">
          <span>{t("Junto a")}</span>
          <select value={partner?.id ?? ""} onChange={(e) => split.onChange({ active: true, withId: e.target.value })}>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {target && (
        <ConfirmDialog
          title={target === "chat" ? t("Pasar a chat") : t("Pasar a terminal")}
          body={target === "chat" ? t("La sesión se reanuda en modo chat, sin terminal.") : t("La sesión se reanuda en la terminal, sin modo chat.")}
          action={t("Cambiar")}
          onClose={() => setTarget(null)}
          onConfirm={confirm}
        />
      )}
    </div>
  );
}
