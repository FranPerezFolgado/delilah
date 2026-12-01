import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "../../i18n";
import { CloseButton } from "./Notice";
import "./Toast.css";

export interface ToastInput {
  text: string;
  action?: { label: string; run: () => void };
  /**
   * ms before the toast goes away: info 6000, an error without an action 12000. Toasts with an
   * action, "te espera" and keyed toasts stay until dismissed, unless a ttl is given.
   */
  ttl?: number;
  kind?: "info" | "error" | "wait";
  /** In-place identity: pushing the same key updates the toast; keyed toasts are never evicted. */
  key?: string;
  /** Called when the user closes the toast (×), not on expiry or programmatic dismissal. */
  onDismiss?: () => void;
  /** Called when the toast goes away by itself (its ttl ran out). */
  onExpire?: () => void;
}

export interface ToastItem extends ToastInput {
  id: number;
  count: number;
  aliases: number[];
  /** Absolute expiry (ms epoch) while running; unset when paused or persistent. */
  deadline?: number;
  /** Time left (ms) while paused. */
  remaining?: number;
}

const MAX = 3;
const DEFAULT_TTL = 6000;
const ERROR_TTL = 12000;
let items: ToastItem[] = [];
let nextId = 1;
let paused = false;
/** Text for the screen-reader live region: last push, merge or keyed update. */
let announced: { text: string; seq: number } = { text: "", seq: 0 };
const announce = (text: string) => void (announced = { text, seq: announced.seq + 1 });
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** How long a toast lives, or undefined when it stays until dismissed. */
function lifetime(i: ToastInput): number | undefined {
  if (i.ttl !== undefined) return i.ttl;
  if (i.key) return undefined;
  const kind = i.kind ?? "info";
  if (kind === "info") return DEFAULT_TTL;
  return kind === "error" && !i.action ? ERROR_TTL : undefined;
}

function schedule() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  if (paused) return;
  const deadlines = items.flatMap((i) => (i.deadline !== undefined ? [i.deadline] : []));
  if (deadlines.length === 0) return;
  const delay = Math.max(0, Math.min(...deadlines) - Date.now());
  timer = setTimeout(() => {
    timer = undefined;
    const now = Date.now();
    const gone = items.filter((i) => i.deadline !== undefined && i.deadline <= now);
    if (gone.length > 0) {
      items = items.filter((i) => !gone.includes(i));
      gone.forEach((i) => i.onExpire?.());
      emit();
    } else schedule();
  }, delay);
}
function emit() {
  schedule();
  listeners.forEach((l) => l());
}

const find = (id: number) => items.find((i) => i.id === id || i.aliases.includes(id));

export function dismissToast(id: number) {
  const hit = find(id);
  if (!hit) return;
  items = items.filter((i) => i !== hit);
  emit();
}
export function dismissToastByKey(key: string) {
  const next = items.filter((i) => i.key !== key);
  if (next.length === items.length) return;
  items = next;
  emit();
}
/** The user closed it: tell the owner, then remove. */
function closeToast(id: number) {
  const hit = find(id);
  if (!hit) return;
  hit.onDismiss?.();
  dismissToast(id);
}
export function clearToasts() {
  items = [];
  paused = false;
  announced = { text: "", seq: announced.seq + 1 };
  emit();
}
/** Freezes (or resumes) every auto-dismiss timer at once. */
export function setToastsPaused(p: boolean) {
  if (p === paused) return;
  paused = p;
  const now = Date.now();
  items = items.map((i) => {
    if (p) {
      if (i.deadline === undefined) return i;
      const { deadline, ...rest } = i;
      return { ...rest, remaining: Math.max(0, deadline - now) };
    }
    if (i.remaining === undefined) return i;
    const { remaining, ...rest } = i;
    return { ...rest, deadline: now + remaining };
  });
  emit();
}

/**
 * Drops toasts beyond MAX, sparing the just-pushed one (`keepId`) while anything else can go:
 * plain info first, then other toasts without an action (an action such as «Deshacer» is
 * time-bound and can't be raised again), then any non-keyed one.
 */
function evict(keepId: number) {
  while (items.length > MAX) {
    const others = items.filter((i) => i.id !== keepId);
    const victim =
      others.find((i) => (i.kind ?? "info") === "info" && !i.action && !i.key) ??
      others.find((i) => !i.action && !i.key) ??
      others.find((i) => !i.key) ??
      items.find((i) => !i.key);
    if (!victim) return;
    items = items.filter((i) => i !== victim);
  }
}

export function pushToast(input: ToastInput): number {
  const timing = (i: ToastInput) => {
    const ttl = lifetime(i);
    return ttl === undefined ? {} : paused ? { remaining: ttl } : { deadline: Date.now() + ttl };
  };
  if (input.key) {
    const hit = items.find((i) => i.key === input.key);
    if (hit) {
      // The same content again (a refresh) keeps its timer; new content starts it over.
      const kept = hit.text === input.text && lifetime(hit) === lifetime(input)
        ? { deadline: hit.deadline, remaining: hit.remaining }
        : timing(input);
      items = items.map((i) =>
        i === hit ? { ...input, id: hit.id, count: hit.count, aliases: hit.aliases, ...kept } : i,
      );
      // Re-pushing the same content (e.g. on a refresh) must not re-announce it.
      if (hit.text !== input.text) announce(input.text);
      emit();
      return hit.id;
    }
  }
  const id = nextId++;
  if (!input.action) {
    const kind = input.kind ?? "info";
    const twin = items.find((i) => !i.key && !i.action && (i.kind ?? "info") === kind && i.text === input.text);
    if (twin) {
      const { deadline: _d, remaining: _r, ...rest } = twin;
      const merged = { ...rest, count: twin.count + 1, aliases: [...twin.aliases, id], ...timing(twin) };
      items = [...items.filter((i) => i !== twin), merged];
      announce(`${input.text} ×${merged.count}`);
      emit();
      return id;
    }
  }
  items = [...items, { ...input, id, count: 1, aliases: [], ...timing(input) }];
  evict(id);
  announce(input.text);
  emit();
  return id;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => items;
const announcedSnapshot = () => announced;

/** `toast({text, action?, ttl?, kind?})` from any component. */
export function useToast() {
  return pushToast;
}

function ToastView({ item }: { item: ToastItem }) {
  return (
    <div className={`toast toast-${item.kind ?? "info"}`}>
      <span className="toast-text">{item.text}</span>
      {item.count > 1 && (
        <span className="toast-count">{t("×{n}", { n: item.count > 99 ? "99+" : item.count })}</span>
      )}
      {item.action && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            item.action!.run();
            dismissToast(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
      <CloseButton onClick={() => closeToast(item.id)} />
    </div>
  );
}

/** The user closed everything: tell each owner, then empty the stack. */
function closeAll() {
  const all = items;
  all.forEach((i) => i.onDismiss?.());
  items = items.filter((i) => !all.includes(i));
  emit();
}

/** The one toast stack (bottom-right, above the status bar); mount it once. */
export function ToastHost() {
  const list = useSyncExternalStore(subscribe, snapshot);
  const live = useSyncExternalStore(subscribe, announcedSnapshot);
  const host = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const expanded = hovered || focused || pinned;
  useEffect(() => setToastsPaused(expanded), [expanded]);
  useEffect(() => () => setToastsPaused(false), []);
  const empty = list.length === 0;
  const more = list.length - 1;
  // Nothing left under the pointer or focus: no mouseleave/blur will come, so start over.
  useEffect(() => {
    if (!empty) return;
    setHovered(false);
    setFocused(false);
    setPinned(false);
  }, [empty]);
  // A removed button may take focus with it without a blur (WebKit), and with one toast left
  // there is no toggle to unpin: either would keep the stack expanded and its timers paused.
  useEffect(() => {
    if (!host.current?.contains(document.activeElement)) setFocused(false);
    if (more <= 0) setPinned(false);
  }, [list, more]);
  const shown = expanded ? list : list.slice(-1);
  const announcer = (
    <div role="status" aria-live="polite" className="toast-sr">
      <span key={live.seq}>{live.text}</span>
    </div>
  );
  return (
    <>
      {announcer}
      {!empty && (
        <div
          ref={host}
          className={`toast-host${expanded ? " toast-expanded" : more > 0 ? " toast-stacked" : ""}`}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => {
            setHovered(false);
            if (!focused) setPinned(false);
          }}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setFocused(false);
            if (!hovered) setPinned(false);
          }}
        >
          {shown.map((i) => (
            <ToastView key={i.id} item={i} />
          ))}
          {more > 0 && (
            <button
              type="button"
              className="toast-more"
              aria-expanded={expanded}
              aria-label={expanded ? undefined : t("Mostrar {n} avisos más", { n: more })}
              onClick={() => setPinned((p) => !p)}
            >
              {expanded ? t("Ocultar avisos") : t("+{n}", { n: more })}
            </button>
          )}
          {more > 0 && (
            <button type="button" className="toast-clear" onClick={closeAll}>
              {t("Cerrar todo")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
