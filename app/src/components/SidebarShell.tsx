import { useState, type CSSProperties, type ReactNode } from "react";
import { t } from "../i18n";
import { Resizer } from "./ui/Resizer";
import { readWidth, writeWidth } from "./ui/storedWidth";

export const SIDEBAR_WIDTH = { min: 180, default: 248, max: 380, mainMin: 640 };
export const SIDEBAR_WIDTH_KEY = "delilah.sidebar-width";

/** Wraps the sidebar: owns its width (`--side-w`) and its resizer; the rail ignores both. */
export function SidebarShell({ rail, children }: { rail?: boolean; children: ReactNode }) {
  const [width, setWidth] = useState(() => readWidth(SIDEBAR_WIDTH_KEY, SIDEBAR_WIDTH));
  return (
    <div
      className={`side-shell${rail ? " rail" : ""}`}
      id="sidebar-panel"
      style={{ "--side-w": `${width}px` } as CSSProperties}
    >
      {children}
      {!rail && (
        <Resizer
          width={width}
          min={SIDEBAR_WIDTH.min}
          max={SIDEBAR_WIDTH.max}
          defaultWidth={SIDEBAR_WIDTH.default}
          grows="right"
          controls="sidebar-panel"
          label={t("Cambiar el ancho de la barra lateral")}
          title={t("Arrastra para cambiar el ancho; doble clic para restablecerlo")}
          fallbackFocus=".sb-top button"
          scope=".side-shell"
          cssVar="--side-w"
          room={(shell) => (shell.parentElement?.clientWidth ?? Infinity) - SIDEBAR_WIDTH.mainMin}
          onChange={(w) => {
            setWidth(w);
            writeWidth(SIDEBAR_WIDTH_KEY, w);
          }}
        />
      )}
    </div>
  );
}
