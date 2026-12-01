import type { InboxKind } from "./api";

/** What each inbox item says after the task key («D-12 necesita un permiso»), in
 *  Spanish; pass it through t(). Shared by the notifications and the menu bar. */
export const SAYS: Record<InboxKind, string> = {
  permission: "necesita un permiso",
  question: "te pregunta",
  error: "error en el turno",
  waiting: "te espera",
  review: "lista para revisar",
  handoff: "pasa a una sesión nueva",
  "suggest-review": "¿pasar a revisión?",
  paused: "pausada por límite",
  failed: "ha fallado",
  "pr-failed": "CI falló",
  "pr-review": "comentarios en la PR",
  "pr-autofix": "autofix de CI detenido",
  "pr-blocked": "no se pudo archivar",
  "base-stale": "rama posiblemente atrasada",
  branch: "no se pudo crear la rama",
  autopilot: "autopiloto en pausa",
  "turn-done": "terminó su turno",
  "pr-opened": "PR abierta",
};
