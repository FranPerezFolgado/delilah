// The few things that need the desktop shell rather than the daemon. Kept here so
// another shell (e.g. Electron) only has to reimplement this file.

import type { MenuItemOptions, PredefinedMenuItemOptions } from "@tauri-apps/api/menu";
import trayAttention from "./assets/tray/attention.png";
import trayIdle from "./assets/tray/idle.png";
import trayWorking from "./assets/tray/working.png";
import { t } from "./i18n";
import type { TrayModel, TrayState, TrayTarget } from "./trayModel";

/** Running inside the Tauri desktop app (not a plain browser). */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Native "choose a folder" dialog. Resolves to the folder, or null if cancelled. */
export async function pickFolder(title: string): Promise<string | null> {
  if (!isDesktop) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({ directory: true, multiple: false, title });
  return typeof chosen === "string" ? chosen : null;
}

/** Reveals a file or folder in Finder («Mostrar en Finder»). The shell refuses anything
 *  outside the user's home. No-op outside the desktop app. */
export async function revealInFinder(path: string): Promise<void> {
  if (!isDesktop) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("reveal_path", { path });
}

/** The count on the Dock icon; 0 clears it. */
export async function setBadge(count: number): Promise<void> {
  if (!isDesktop) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setBadgeCount(count > 0 ? count : undefined);
}

const TRAY_ID = "delilah";
const TRAY_ICONS: Record<TrayState, string> = { idle: trayIdle, working: trayWorking, attention: trayAttention };
/** One update at a time: two quick ones must not both create the icon. */
let trayQueue: Promise<void> = Promise.resolve();
let traySignature = "";
let trayMenu: { close(): Promise<void> } | null = null;

/** Brings the main window to the front (e.g. from the menu bar). */
async function showMain(): Promise<void> {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const w = getCurrentWindow();
  await w.unminimize();
  await w.show();
  await w.setFocus();
}

/** The popover under the menu bar icon: its own window, `index.html#tray`. */
export const TRAY_WINDOW = "tray";
export const TRAY_PANEL = { width: 380, height: 540 };
const TRAY_PICK_EVENT = "delilah:tray-pick";
const TRAY_BLUR_EVENT = "delilah:tray-blur";
/** When the popover last hid itself on losing focus. A click on the icon blurs it first:
 *  that click must close it, not open it again. */
let trayBlurAt = 0;
let trayBlurListening = false;

async function listenTrayBlur(): Promise<void> {
  if (trayBlurListening) return;
  trayBlurListening = true;
  const { listen } = await import("@tauri-apps/api/event");
  await listen(TRAY_BLUR_EVENT, () => {
    trayBlurAt = Date.now();
  });
}

/** Where the popover goes: centred under the icon, inside the screen. Logical pixels. */
export function trayPanelPosition(
  icon: { x: number; y: number; width: number; height: number },
  screenWidth: number,
): { x: number; y: number } {
  const x = Math.round(icon.x + icon.width / 2 - TRAY_PANEL.width / 2);
  return { x: Math.max(8, Math.min(x, screenWidth - TRAY_PANEL.width - 8)), y: Math.round(icon.y + icon.height + 6) };
}

type TrayRect = { position: { x: number; y: number }; size: { width: number; height: number } };
/** The icon's last known place: the tray API only tells it with a click or a hover. */
let trayRect: TrayRect | null = null;
const TRAY_PEEK_EVENT = "delilah:tray-peek";
const POP_UP_KEY = "delilah.trayPopUp";

/** Where the popover goes now: under the icon, or, before the icon has said where it is,
 *  top right, where the menu bar extras are. */
function trayPanelPlace(): { x: number; y: number } {
  if (!trayRect) return { x: Math.max(8, window.screen.width - TRAY_PANEL.width - 8), y: 30 };
  // The icon comes in physical pixels; this window's scale is the menu bar's on one screen.
  const scale = window.devicePixelRatio || 1;
  const { position: p, size: z } = trayRect;
  return trayPanelPosition({ x: p.x / scale, y: p.y / scale, width: z.width / scale, height: z.height / scale }, window.screen.width);
}

/** Shows the popover (creating it the first time). Without `focus` it does not take the
 *  keyboard from the app you are in: it waits on top until you click it. */
async function showTrayPanel(focus: boolean): Promise<void> {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const { LogicalPosition } = await import("@tauri-apps/api/dpi");
  const at = trayPanelPlace();
  const existing = await WebviewWindow.getByLabel(TRAY_WINDOW);
  if (existing) {
    await existing.setPosition(new LogicalPosition(at.x, at.y));
    await existing.show();
    if (focus) await existing.setFocus();
    else await (await import("@tauri-apps/api/event")).emitTo(TRAY_WINDOW, TRAY_PEEK_EVENT);
    return;
  }
  const { Effect, EffectState } = await import("@tauri-apps/api/window");
  const win = new WebviewWindow(TRAY_WINDOW, {
    url: "index.html#tray",
    title: "Delilah",
    ...TRAY_PANEL,
    ...at,
    decorations: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    visibleOnAllWorkspaces: true,
    focus,
    // A click on it while you are in another app answers at once, not just activates it.
    acceptFirstMouse: true,
    // The native popover material: translucent, rounded, with a shadow.
    transparent: true,
    shadow: true,
    windowEffects: { effects: [Effect.Popover], state: EffectState.Active, radius: 14 },
  });
  void win.once("tauri://error", (e) => console.warn("menu bar popover failed to open", e.payload));
}

/** Opens the popover under the icon, or closes it if open. */
async function toggleTrayPanel(rect: TrayRect): Promise<void> {
  trayRect = rect;
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const existing = await WebviewWindow.getByLabel(TRAY_WINDOW);
  if (existing && (await existing.isVisible())) {
    await existing.hide();
    return;
  }
  if (Date.now() - trayBlurAt < 400) return;
  await showTrayPanel(true);
}

/** Whether a new permission or question opens the popover by itself (on unless turned off
 *  in the popover). Both windows read it: same origin, same storage. */
export function trayPopUpOn(): boolean {
  try {
    return localStorage.getItem(POP_UP_KEY) !== "off";
  } catch {
    return true;
  }
}
export function setTrayPopUp(on: boolean): void {
  try {
    localStorage.setItem(POP_UP_KEY, on ? "on" : "off");
  } catch {
    /* no storage: stays on for this run */
  }
}

/** In the main window: something you can answer from the popover just arrived while you
 *  are elsewhere, so it comes down from the icon without taking the keyboard. */
export async function popUpTrayPanel(): Promise<void> {
  if (!isDesktop || !trayPopUpOn()) return;
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const existing = await WebviewWindow.getByLabel(TRAY_WINDOW);
  if (existing && (await existing.isVisible())) return;
  await showTrayPanel(false);
}

/** In the popover: calls `cb` each time the main window pops it up again. */
export async function onTrayPeek(cb: () => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow().listen(TRAY_PEEK_EVENT, cb);
}

/** What a click in the popover opens in the main window: an inbox item (by id), a task,
 *  or just the window. */
export type TrayPick = { item: string } | { task: string } | Record<string, never>;

function validPick(d: unknown): TrayPick | null {
  const { item, task } = (d ?? {}) as Record<string, unknown>;
  const ok = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 300;
  if (item !== undefined) return ok(item) ? { item } : null;
  if (task !== undefined) return ok(task) ? { task } : null;
  return {};
}

/** In the popover: hides it and brings the main window to the front on `pick`. */
export async function requestTrayPick(pick: TrayPick): Promise<void> {
  if (!isDesktop) return;
  const { emitTo } = await import("@tauri-apps/api/event");
  const { Window, getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().hide();
  await emitTo("main", TRAY_PICK_EVENT, pick);
  const main = await Window.getByLabel("main");
  if (main) {
    await main.unminimize();
    await main.show();
    await main.setFocus();
  }
}

/** In the main window: calls `cb` for every click in the popover. Resolves to the unsubscribe. */
export async function onTrayPick(cb: (p: TrayPick) => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<TrayPick>(TRAY_PICK_EVENT, (e) => {
    const p = validPick(e.payload);
    if (p) cb(p);
  });
}

/** In the popover: hides it when it loses focus, the way a menu closes. */
export async function hideTrayOnBlur(): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { emitTo } = await import("@tauri-apps/api/event");
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const w = getCurrentWindow();
  return w.onFocusChanged(({ payload: focused }) => {
    if (focused) return;
    void emitTo("main", TRAY_BLUR_EVENT).finally(() => w.hide());
  });
}

/** The menu bar icon and its menu (see trayModel.ts). A click on a line brings the
 *  window to the front and calls `onPick`. No-op outside the desktop app. */
export function setTray(model: TrayModel, onPick: (target: TrayTarget) => void): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  trayQueue = trayQueue.then(() => drawTray(model, onPick)).catch((e) => console.warn("menu bar icon", e));
  return trayQueue;
}

/** The PNG behind an imported icon. Vite inlines small images as `data:` URLs in the build,
 *  and the app's CSP (`connect-src`) does not let `fetch` read those; in `npm run dev` it is
 *  an ordinary URL. */
export async function trayIconBytes(url: string): Promise<Uint8Array> {
  if (url.startsWith("data:")) return Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

async function drawTray(model: TrayModel, onPick: (target: TrayTarget) => void): Promise<void> {
  // Same lines, state and count: nothing to redraw.
  const signature = JSON.stringify([model.state, model.count, model.tooltip, model.sections.map((s) => [s.title, s.more, s.entries.map((e) => e.label)])]);
  const { TrayIcon } = await import("@tauri-apps/api/tray");
  const { Menu } = await import("@tauri-apps/api/menu");
  let tray = await TrayIcon.getById(TRAY_ID);
  if (tray && signature === traySignature) return;
  traySignature = signature;

  const pick = (target: TrayTarget) => () => {
    void showMain().then(() => onPick(target));
  };
  const open = () => void showMain();
  const items: (MenuItemOptions | PredefinedMenuItemOptions)[] = [];
  for (const s of model.sections) {
    if (items.length) items.push({ item: "Separator" });
    items.push({ id: `tray:h:${s.title}`, text: s.title, enabled: false });
    for (const e of s.entries) items.push({ id: `tray:${e.id}`, text: e.label, action: pick(e.target) });
    if (s.more) items.push({ id: `tray:more:${s.title}`, text: t("y {n} más…", { n: s.more }), action: open });
  }
  if (!model.sections.length) items.push({ id: "tray:none", text: t("Nada en marcha"), enabled: false });
  items.push({ item: "Separator" });
  items.push({ id: "tray:open", text: t("Abrir Delilah"), action: open });
  items.push({ item: "Quit", text: t("Salir de Delilah") });
  const menu = await Menu.new({ items });

  const icon = await trayIconBytes(TRAY_ICONS[model.state]);
  const title = model.count > 0 ? String(model.count) : null;
  if (!tray) {
    // A left click opens the popover (TrayWindow.tsx); the right click, this menu.
    tray = await TrayIcon.new({
      id: TRAY_ID,
      icon,
      iconAsTemplate: true,
      title: title ?? undefined,
      tooltip: model.tooltip,
      menu,
      showMenuOnLeftClick: false,
      action: (e) => {
        if (e.type === "Enter" || e.type === "Move") trayRect = e.rect;
        if (e.type === "Click" && e.button === "Left" && e.buttonState === "Up") void toggleTrayPanel(e.rect).catch((err) => console.warn("menu bar popover", err));
      },
    });
    await listenTrayBlur();
  } else {
    await tray.setIconWithAsTemplate(icon, true);
    await tray.setTitle(title);
    await tray.setTooltip(model.tooltip);
    await tray.setMenu(menu);
  }
  // The menu it replaces lives on in the shell until it is closed.
  await trayMenu?.close().catch(() => {});
  trayMenu = menu;
}

/** A native notification. macOS asks once for permission; if it is refused, nothing shows. */
export async function notify(title: string, body: string): Promise<void> {
  if (!isDesktop) return;
  const n = await import("@tauri-apps/plugin-notification");
  let granted = await n.isPermissionGranted();
  if (!granted) granted = (await n.requestPermission()) === "granted";
  if (granted) n.sendNotification({ title, body });
}

/** Opens a web or mail link in the system's browser or mail app; outside the desktop
 *  app, in a new tab. */
export async function openExternal(url: string): Promise<void> {
  if (!isDesktop) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

/** A click in the playground window asking the main window to open a task's terminal. */
export interface OpenTaskRequest {
  task: string;
  session: string;
}

/** Both fields non-empty strings of at most 200 chars; anything else is dropped. */
function validRequest(d: unknown): OpenTaskRequest | null {
  const { task, session } = (d ?? {}) as Record<string, unknown>;
  const ok = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;
  return ok(task) && ok(session) ? { task, session } : null;
}

const OPEN_TASK_EVENT = "delilah:open-task";

/** Opens the playground in a window of its own, or focuses it if already open. In the
 *  browser, a named tab that is reused. */
export function openPlaygroundWindow(): Promise<void> {
  inFlight ??= openPlayground().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

let inFlight: Promise<void> | null = null;

async function openPlayground(): Promise<void> {
  if (!isDesktop) {
    const url = `${location.href.split("#")[0]}#playground`;
    window.open(url, "delilah-playground")?.focus();
    return;
  }
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const existing = await WebviewWindow.getByLabel("playground");
  if (existing) {
    await existing.unminimize();
    await existing.show();
    await existing.setFocus();
    return;
  }
  const win = new WebviewWindow("playground", {
    url: "index.html#playground",
    title: "Delilah — Playground",
    width: 1100,
    height: 700,
  });
  void win.once("tauri://error", (e) => console.warn("playground window failed to open", e.payload));
}

/** From the playground window: asks the main window to come to the front on that task. */
export async function requestOpenTask(p: OpenTaskRequest): Promise<void> {
  if (!isDesktop) {
    const ch = new BroadcastChannel("delilah");
    ch.postMessage({ type: "open-task", task: p.task, session: p.session });
    ch.close();
    window.opener?.focus();
    return;
  }
  const { emitTo } = await import("@tauri-apps/api/event");
  const { Window } = await import("@tauri-apps/api/window");
  await emitTo("main", OPEN_TASK_EVENT, p);
  const main = await Window.getByLabel("main");
  if (main) {
    await main.unminimize();
    await main.show();
    await main.setFocus();
  }
}

/** In the main window: calls `cb` for every request from the playground window.
 *  Resolves to the unsubscribe function. */
export async function onOpenTask(cb: (p: OpenTaskRequest) => void): Promise<() => void> {
  if (!isDesktop) {
    const ch = new BroadcastChannel("delilah");
    ch.onmessage = (e: MessageEvent) => {
      if (e.data?.type !== "open-task") return;
      const p = validRequest(e.data);
      if (p) cb(p);
    };
    return () => ch.close();
  }
  const { listen } = await import("@tauri-apps/api/event");
  return listen<OpenTaskRequest>(OPEN_TASK_EVENT, (e) => {
    const p = validRequest(e.payload);
    if (p) cb(p);
  });
}

/** Updates only exist in the installed desktop app, not in `tauri dev` or a browser. */
export const canUpdate = isDesktop && !import.meta.env.DEV;

/** The installed app's version; null outside the desktop app. */
export async function appVersion(): Promise<string | null> {
  if (!isDesktop) return null;
  const { getVersion } = await import("@tauri-apps/api/app");
  return getVersion();
}

export interface FoundUpdate {
  version: string;
  notes: string;
  /** Downloads and installs; `total` is null when the size is unknown. */
  install(onProgress: (received: number, total: number | null) => void): Promise<void>;
}

/** Looks for a newer release. Null when up to date (or when updating is unavailable);
 *  throws on a network or manifest error. */
export async function checkForUpdate(): Promise<FoundUpdate | null> {
  if (!canUpdate) return null;
  const { check } = await import("@tauri-apps/plugin-updater");
  const update = await check();
  if (!update) return null;
  return {
    version: update.version,
    notes: update.body ?? "",
    async install(onProgress) {
      let received = 0;
      let total: number | null = null;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? null;
          onProgress(0, total);
        } else if (event.event === "Progress") {
          received += event.data.chunkLength;
          onProgress(received, total);
        }
      });
    },
  };
}

/** Restarts the app (after an update was installed). */
export async function relaunch(): Promise<void> {
  if (!canUpdate) return;
  const p = await import("@tauri-apps/plugin-process");
  await p.relaunch();
}

/** Calls `cb` when the menu item "Buscar actualizaciones…" is chosen; returns the unlisten. */
export async function onCheckUpdatesMenu(cb: () => void): Promise<() => void> {
  // Gated on the desktop shell, not canUpdate: in `tauri dev` the menu still answers.
  if (!isDesktop) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("check-updates", () => cb());
}
