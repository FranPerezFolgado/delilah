// A tiny hash router for the phone UI: the daemon serves one page under /m/, so the route lives in
// the fragment (`#/inbox`, `#/task/PROJ-1`). No library; the screens read `useRoute()`.
import { useEffect, useState } from "react";

export type Route =
  | { name: "inbox"; id?: string }
  | { name: "tasks" }
  | { name: "task"; key: string }
  | { name: "new" }
  | { name: "more" }
  | { name: "notices" }
  | { name: "face-id" }
  | { name: "pair" };

export const DEFAULT_ROUTE: Route = { name: "inbox" };

/** The route a fragment names; anything unknown falls back to the Bandeja. */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const dec = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const [head, arg, ...rest] = parts;
  if (rest.length) return DEFAULT_ROUTE;
  switch (head) {
    case "inbox":
      return arg ? { name: "inbox", id: dec(arg) } : { name: "inbox" };
    case "tasks":
      return arg ? DEFAULT_ROUTE : { name: "tasks" };
    case "task":
      return arg ? { name: "task", key: dec(arg) } : DEFAULT_ROUTE;
    case "new":
    case "more":
    case "notices":
    case "face-id":
    case "pair":
      return arg ? DEFAULT_ROUTE : { name: head };
    default:
      return DEFAULT_ROUTE;
  }
}

/** The fragment of a route (the inverse of `parseHash`). */
export function hashOf(r: Route): string {
  switch (r.name) {
    case "inbox":
      return r.id ? `#/inbox/${encodeURIComponent(r.id)}` : "#/inbox";
    case "task":
      return `#/task/${encodeURIComponent(r.key)}`;
    default:
      return `#/${r.name}`;
  }
}

export function navigate(r: Route) {
  window.location.hash = hashOf(r);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    on();
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
