// The phone's frame: header with the connection indicator, the screen, and the tab bar. While the
// feed is stale the screens get `useActionsEnabled() === false` and disable what changes things.
import type { ReactNode } from "react";
import { hhmm } from "../api";
import { t } from "../i18n";
import { LiveContext, type LiveState } from "./live";
import { navigate, type Route } from "./router";

const TABS: { name: "inbox" | "tasks" | "new" | "more"; label: () => string }[] = [
  { name: "inbox", label: () => t("Bandeja") },
  { name: "tasks", label: () => t("Tareas") },
  { name: "new", label: () => t("Nueva") },
  { name: "more", label: () => t("Más") },
];

/** The tab a route belongs to (a task opens from Tareas). */
const tabOf = (r: Route) => (r.name === "task" ? "tasks" : r.name);

export function Shell({ route, live, children }: { route: Route; live: LiveState; children: ReactNode }) {
  const ok = live.kind === "connected";
  return (
    <LiveContext.Provider value={live}>
      <div className="m-shell">
        <header className="m-header">
          <strong>Delilah</strong>
          <span className={`m-conn ${ok ? "ok" : "stale"}`} role="status">
            <i aria-hidden="true" data-shape={ok ? "ring" : "diamond"} />
            {ok
              ? t("Conectado")
              : live.lastSeen
                ? t("Sin conexión · visto a las {time}", { time: hhmm(new Date(live.lastSeen).toISOString()) })
                : t("Sin conexión")}
          </span>
        </header>
        <div className="m-screen">{children}</div>
        <nav className="m-tabs" aria-label={t("Secciones")}>
          {TABS.map((tab) => (
            <button
              key={tab.name}
              type="button"
              className={tabOf(route) === tab.name ? "on" : ""}
              aria-current={tabOf(route) === tab.name ? "page" : undefined}
              onClick={() => navigate({ name: tab.name })}
            >
              {tab.label()}
            </button>
          ))}
        </nav>
      </div>
    </LiveContext.Provider>
  );
}
