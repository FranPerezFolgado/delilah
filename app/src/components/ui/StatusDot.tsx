import type { StatusTone } from "../../vocab";
import "./StatusDot.css";

export interface StatusDotProps {
  tone: StatusTone;
  /** What the dot says. Omit only when text beside it already says the state. */
  label?: string;
  /** The caller's class sets size and colour; the shape comes from the tone. */
  className?: string;
}

/** A status dot: error is a diamond, paused a square, done a ring, the rest circles. */
export function StatusDot({ tone, label, className }: StatusDotProps) {
  const cls = ["sdot", className, tone].filter(Boolean).join(" ");
  return label ? (
    <span className={cls} role="img" aria-label={label} title={label} />
  ) : (
    <span className={cls} aria-hidden="true" />
  );
}
