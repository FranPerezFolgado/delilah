import { useId, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { Resizer } from "./ui/Resizer";
import { readWidth } from "./ui/storedWidth";
import { useContainerWidth } from "../useWidth";
import "./SplitPane.css";

/** Where the divider's position (percent of the container) is remembered. */
export const SPLIT_RATIO_KEY = "delilah.split-ratio";
export const SPLIT_LIMITS = { min: 25, max: 75, default: 50 };
/** Each pane keeps at least this much room (a pane's own controls must not clip). */
export const SPLIT_PANE_MIN = 360;
/** The width assumed until the container has been measured. */
const FALLBACK_WIDTH = 1100;

function storeRatio(pct: number) {
  try {
    localStorage.setItem(SPLIT_RATIO_KEY, String(Math.round(pct * 100) / 100));
  } catch {
    // No storage: it just won't be remembered.
  }
}

/**
 * Dividir: a layout wrapper, nothing more. Its children (the session panes) stay mounted in
 * the same parent whether it is on or not, so a terminal never loses its scrollback; when on,
 * the pane with class `split-left` takes the left part and `split-right` the rest, with the
 * generic Resizer between them (25-75 %, each pane at least 360 px, remembered).
 * Off, it lays nothing out (`display: contents`).
 */
export function SplitPane({ active, children }: { active: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const measured = useContainerWidth(ref);
  const [ratio, setRatio] = useState(() => readWidth(SPLIT_RATIO_KEY, SPLIT_LIMITS));
  const total = Number.isFinite(measured) && measured > 0 ? measured : FALLBACK_WIDTH;

  const min = Math.max(Math.round((total * SPLIT_LIMITS.min) / 100), SPLIT_PANE_MIN);
  const max = Math.max(min, Math.min(Math.round((total * SPLIT_LIMITS.max) / 100), total - SPLIT_PANE_MIN));
  const left = Math.max(min, Math.min(Math.round((total * ratio) / 100), max));

  return (
    <div ref={ref} id={id} className={active ? "split split-on" : "split"} style={active ? ({ "--split-left": `${left}px` } as React.CSSProperties) : undefined}>
      {children}
      {active && (
        <div className="split-handle">
          <Resizer
            width={left}
            min={min}
            max={max}
            defaultWidth={Math.round((total * SPLIT_LIMITS.default) / 100)}
            grows="right"
            controls={id}
            label={t("Cambiar el reparto entre chat y terminal")}
            title={t("Arrastra para cambiar el reparto; doble clic para restablecerlo")}
            scope=".split"
            cssVar="--split-left"
            room={(el) => el.clientWidth - SPLIT_PANE_MIN}
            onChange={(w) => {
              const pct = Math.min(SPLIT_LIMITS.max, Math.max(SPLIT_LIMITS.min, (w / total) * 100));
              setRatio(pct);
              storeRatio(pct);
            }}
          />
        </div>
      )}
    </div>
  );
}
