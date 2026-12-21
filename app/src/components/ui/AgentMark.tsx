import { agentOf } from "../../agents";
import "./AgentMark.css";

export interface AgentMarkProps {
  /** The agent id; absent is Claude. */
  agent?: string | null;
  /** Show the name beside the glyph (the glyph is then decorative). */
  name?: boolean;
  className?: string;
}

/** An agent's fixed glyph, alone with an accessible name or followed by its name. */
export function AgentMark({ agent, name, className }: AgentMarkProps) {
  const a = agentOf(agent);
  const cls = ["agent-mark", className].filter(Boolean).join(" ");
  if (name) {
    return (
      <span className={cls}>
        <span className="agent-glyph" aria-hidden="true">{a.glyph}</span>
        <span className="agent-name">{a.name}</span>
      </span>
    );
  }
  return (
    <span className={cls}>
      <span className="agent-glyph" role="img" aria-label={a.name} title={a.name}>{a.glyph}</span>
    </span>
  );
}
