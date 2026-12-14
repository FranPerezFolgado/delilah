// The app's colours live in CSS custom properties that follow the OS scheme; libraries
// that take colours as values (xterm, CodeMirror) read them here and re-read on change.

const QUERY = "(prefers-color-scheme: dark)";

/** The current value of a CSS custom property on the root, e.g. `cssVar("--term-bg")`. */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export type ThemeSetting = "auto" | "light" | "dark";

const KEY = "delilah.theme";

/** Unknown or corrupt values read as `auto`. */
export function parseTheme(v: unknown): ThemeSetting {
  return v === "light" || v === "dark" ? v : "auto";
}

/** The forced theme, from `<html data-theme>`; `auto` when there is none. */
export function getTheme(): ThemeSetting {
  return parseTheme(document.documentElement.getAttribute("data-theme"));
}

const subscribers = new Set<(dark: boolean) => void>();

function apply(theme: ThemeSetting) {
  if (theme === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
}

function notify() {
  const dark = isDark();
  subscribers.forEach((cb) => cb(dark));
}

/** Forces a theme (or `auto` to follow the OS), mirrors it locally and tells subscribers. */
export function setTheme(theme: ThemeSetting) {
  apply(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // The mirror is best-effort.
  }
  notify();
}

/** Applies the locally mirrored theme; call before the first render to avoid a flash. */
export function applyStoredTheme(): ThemeSetting {
  let theme: ThemeSetting = "auto";
  try {
    theme = parseTheme(localStorage.getItem(KEY));
  } catch {
    // No storage: follow the system.
  }
  apply(theme);
  return theme;
}

// Another window (the tray) changed the theme.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    apply(parseTheme(e.newValue));
    notify();
  });
}

/** Whether the UI is dark right now: the forced theme, else the OS. */
export function isDark(): boolean {
  const forced = document.documentElement.getAttribute("data-theme");
  if (forced === "dark") return true;
  if (forced === "light") return false;
  return typeof matchMedia !== "undefined" && matchMedia(QUERY).matches;
}

/** Calls `cb(dark)` whenever the theme changes (OS scheme or setTheme); returns the unsubscribe. */
export function onSchemeChange(cb: (dark: boolean) => void): () => void {
  subscribers.add(cb);
  let mq: MediaQueryList | undefined;
  const handler = (e: { matches: boolean }) => {
    if (getTheme() === "auto") cb(e.matches);
  };
  if (typeof matchMedia !== "undefined") {
    mq = matchMedia(QUERY);
    mq.addEventListener("change", handler);
  }
  return () => {
    subscribers.delete(cb);
    mq?.removeEventListener("change", handler);
  };
}
