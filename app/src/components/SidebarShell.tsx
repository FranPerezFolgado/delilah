import { useState, type CSSProperties, type ReactNode } from "react";
import { readWidth } from "./ui/storedWidth";

export const SIDEBAR_WIDTH = { min: 180, default: 248, max: 380, mainMin: 640 };
export const SIDEBAR_WIDTH_KEY = "delilah.sidebar-width";

/** Wraps the sidebar: owns its width (`--side-w`); the rail ignores it. */
export function SidebarShell({ rail, children }: { rail?: boolean; children: ReactNode }) {
  const [width] = useState(() => readWidth(SIDEBAR_WIDTH_KEY, SIDEBAR_WIDTH));
  return (
    <div
      className={`side-shell${rail ? " rail" : ""}`}
      id="sidebar-panel"
      style={{ "--side-w": `${width}px` } as CSSProperties}
    >
      {children}
    </div>
  );
}
