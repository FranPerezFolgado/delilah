import { useEffect, useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { clampWidth } from "./storedWidth";
import "./Resizer.css";

export interface ResizerProps {
  width: number;
  min: number;
  max: number;
  defaultWidth: number;
  /** The drag/arrow direction that widens the panel. */
  grows: "left" | "right";
  /** Id of the panel (aria-controls). */
  controls: string;
  /** Spanish strings, already through `t()` by the caller. */
  label: string;
  title?: string;
  /** Selector to focus if the resizer goes away while focused (default "main"). */
  fallbackFocus?: string;
  /** While dragging, `scope.closest(selector).style.setProperty(cssVar, "<w>px")`. */
  scope: string;
  cssVar: string;
  /** The largest width the screen allows. */
  room?: (scope: HTMLElement) => number | undefined;
  /** Once per commit (drag end, key, double-click): the caller persists. */
  onChange: (width: number) => void;
  /** Extra class on the handle, for callers' own hooks. */
  className?: string;
}

/**
 * A panel's edge: drag it to widen or narrow the panel, double-click to go back to the
 * default width, arrows/Home/End from the keyboard.
 */
export function Resizer(props: ResizerProps) {
  const { width, min, max, defaultWidth, grows, controls, label, title, scope, cssVar, room, className } = props;
  const ref = useRef<HTMLDivElement>(null);
  // The latest props, for a drag that ends after a re-render or on unmount.
  const latest = useRef(props);
  latest.current = props;
  // Ends a drag in progress: also on unmount, e.g. the panel hidden mid-drag.
  const endDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => endDrag.current?.(), []);

  // A focused handle that disappears would drop focus on <body>: hand it on.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el || document.activeElement !== el) return;
      const { controls: id, fallbackFocus = "main" } = latest.current;
      const target =
        document.querySelector<HTMLElement>(`[aria-controls="${id}"]:not([role="separator"])`) ??
        document.querySelector<HTMLElement>(fallbackFocus);
      if (!target) return;
      if (!target.hasAttribute("tabindex") && !/^(button|a|input|select|textarea)$/i.test(target.tagName)) {
        target.setAttribute("tabindex", "-1");
      }
      target.focus();
    };
  }, []);

  const scopeOf = (el: HTMLElement) => el.closest<HTMLElement>(scope);
  const clampIn = (w: number, screen: HTMLElement | null) => clampWidth(w, min, max, screen ? room?.(screen) : undefined);

  const commit = (w: number) => {
    const { width: current, onChange } = latest.current;
    if (w !== current) onChange(w);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const screen = scopeOf(handle);
    const startX = e.clientX;
    const startWidth = width;
    const sign = grows === "left" ? -1 : 1;
    let last = startWidth;
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    // While dragging, only the CSS variable moves: no re-render on every pointer move.
    const move = (ev: PointerEvent) => {
      last = clampIn(startWidth + sign * (ev.clientX - startX), screen);
      screen?.style.setProperty(cssVar, `${last}px`);
    };
    // Lost capture comes after pointerup and pointercancel alike.
    const end = () => {
      endDrag.current = null;
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("lostpointercapture", end);
      document.body.classList.remove("resizing");
      commit(last);
    };
    endDrag.current = end;
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", end);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    const widen = grows === "left" ? "ArrowLeft" : "ArrowRight";
    const narrow = grows === "left" ? "ArrowRight" : "ArrowLeft";
    const next: Record<string, number> = {
      [widen]: width + step,
      [narrow]: width - step,
      Home: min,
      End: max,
    };
    if (!(e.key in next)) return;
    e.preventDefault();
    commit(clampIn(next[e.key], scopeOf(e.currentTarget)));
  };

  return (
    <div
      ref={ref}
      className={`resizer${grows === "right" ? " resizer-grows-right" : ""}${className ? ` ${className}` : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-controls={controls}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      title={title}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => commit(clampIn(defaultWidth, scopeOf(e.currentTarget)))}
      onKeyDown={onKeyDown}
    />
  );
}
