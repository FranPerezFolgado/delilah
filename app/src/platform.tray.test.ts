// @vitest-environment jsdom
// setTray in the desktop app, against a fake Tauri tray and menu.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrayModel } from "./trayModel";

type Opts = { items: { id?: string; text?: string; item?: string; enabled?: boolean; action?: () => void }[] };

const tray = vi.hoisted(() => ({
  current: null as null | Record<string, ReturnType<typeof vi.fn>>,
  created: 0,
  menus: [] as { opts: Opts; close: ReturnType<typeof vi.fn> }[],
}));

vi.mock("@tauri-apps/api/tray", () => {
  const make = () => ({
    setIconWithAsTemplate: vi.fn(async () => {}),
    setTitle: vi.fn(async () => {}),
    setTooltip: vi.fn(async () => {}),
    setMenu: vi.fn(async () => {}),
  });
  return {
    TrayIcon: {
      getById: vi.fn(async () => tray.current),
      new: vi.fn(async (o: unknown) => {
        tray.created++;
        tray.current = { ...make(), opts: vi.fn(() => o) };
        return tray.current;
      }),
    },
  };
});
vi.mock("@tauri-apps/api/menu", () => ({
  Menu: {
    new: vi.fn(async (opts: Opts) => {
      const m = { opts, close: vi.fn(async () => {}) };
      tray.menus.push(m);
      return m;
    }),
  },
}));
const win = vi.hoisted(() => ({ unminimize: vi.fn(async () => {}), show: vi.fn(async () => {}), setFocus: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win, Effect: { Popover: "popover" }, EffectState: { Active: "active" } }));
const popover = vi.hoisted(() => ({
  created: [] as { label: string; opts: Record<string, unknown> }[],
  existing: null as null | Record<string, ReturnType<typeof vi.fn>>,
  listeners: new Map<string, (e: { payload: unknown }) => void>(),
  emitted: [] as string[],
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: Object.assign(
    vi.fn(function (this: unknown, label: string, opts: Record<string, unknown>) {
      popover.created.push({ label, opts });
      return { once: vi.fn(async () => {}) };
    }),
    { getByLabel: vi.fn(async () => popover.existing) },
  ),
}));
vi.mock("@tauri-apps/api/dpi", () => ({ LogicalPosition: class { constructor(public x: number, public y: number) {} } }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, cb: (e: { payload: unknown }) => void) => {
    popover.listeners.set(name, cb);
    return () => popover.listeners.delete(name);
  }),
  emitTo: vi.fn(async (target: string, name: string) => {
    popover.emitted.push(`${target}:${name}`);
  }),
}));

const model = (count: number, label = "D-1 · te pregunta"): TrayModel => ({
  state: count ? "attention" : "idle",
  count,
  tooltip: "Delilah",
  sections: count ? [{ title: `Te esperan (${count})`, entries: [{ id: "task:D-1", label, target: { task: "D-1" } }], more: 0 }] : [],
});

async function load() {
  vi.resetModules();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  vi.stubGlobal("fetch", vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(4) })));
  return import("./platform");
}

beforeEach(() => {
  popover.created = [];
  popover.existing = null;
  popover.listeners.clear();
  popover.emitted = [];
  localStorage.clear();
  tray.current = null;
  tray.created = 0;
  tray.menus = [];
});

describe("setTray (desktop)", () => {
  it("creates the icon once, even for two quick updates", async () => {
    const { setTray } = await load();
    await Promise.all([setTray(model(1), () => {}), setTray(model(2), () => {})]);
    expect(tray.created).toBe(1);
    expect(tray.current!.setTitle).toHaveBeenCalledWith("2");
  });

  it("does not redraw when nothing changed, and closes the menu it replaces", async () => {
    const { setTray } = await load();
    await setTray(model(1), () => {});
    await setTray(model(1), () => {});
    expect(tray.menus).toHaveLength(1);
    await setTray(model(1, "D-1 · necesita un permiso"), () => {});
    expect(tray.menus).toHaveLength(2);
    expect(tray.menus[0].close).toHaveBeenCalled();
  });

  it("no count shows no number", async () => {
    const { setTray } = await load();
    await setTray(model(1), () => {});
    await setTray(model(0), () => {});
    expect(tray.current!.setTitle).toHaveBeenLastCalledWith(null);
    expect(tray.menus[1].opts.items.map((i) => i.id ?? i.item)).toEqual(["tray:none", "Separator", "tray:open", "Quit"]);
  });

  it("a click on a line brings the window and opens its target", async () => {
    const { setTray } = await load();
    const onPick = vi.fn();
    await setTray(model(1), onPick);
    const line = tray.menus[0].opts.items.find((i) => i.id === "tray:task:D-1")!;
    line.action!();
    await vi.waitFor(() => expect(onPick).toHaveBeenCalledWith({ task: "D-1" }));
    expect(win.show).toHaveBeenCalled();
    expect(win.setFocus).toHaveBeenCalled();
  });
});

describe("the icon's bytes", () => {
  it("reads a data: URL without fetch, which the app's CSP blocks (Vite inlines small images)", async () => {
    const { trayIconBytes } = await load();
    const fetchMock = vi.mocked(fetch);
    const bytes = await trayIconBytes("data:image/png;base64,iVBORw0KGgo=");
    expect([...bytes]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches an ordinary URL (the dev server)", async () => {
    const { trayIconBytes } = await load();
    expect((await trayIconBytes("/src/assets/tray/idle.png")).byteLength).toBe(4);
  });
});

const click = (button: string, buttonState: string) => ({
  type: "Click",
  button,
  buttonState,
  rect: { position: { x: 2400, y: 0 }, size: { width: 60, height: 48 } },
});

/** The options the icon was created with. */
const trayOpts = () => (tray.current!.opts as unknown as () => { showMenuOnLeftClick: boolean; action: (e: unknown) => void })();

describe("the menu bar popover", () => {
  it("goes centred under the icon, and stays inside the screen", async () => {
    const { trayPanelPosition, TRAY_PANEL } = await load();
    expect(trayPanelPosition({ x: 1200, y: 0, width: 30, height: 24 }, 1728)).toEqual({ x: 1215 - TRAY_PANEL.width / 2, y: 30 });
    expect(trayPanelPosition({ x: 1700, y: 0, width: 30, height: 24 }, 1728).x).toBe(1728 - TRAY_PANEL.width - 8);
    expect(trayPanelPosition({ x: 0, y: 0, width: 30, height: 24 }, 1728).x).toBe(8);
  });

  it("a left click opens it under the icon; the right click is left to the menu", async () => {
    const { setTray } = await load();
    window.devicePixelRatio = 2;
    Object.defineProperty(window.screen, "width", { value: 1728, configurable: true });
    await setTray(model(1), () => {});
    const opts = trayOpts();
    expect(opts.showMenuOnLeftClick).toBe(false);
    opts.action(click("Right", "Up"));
    opts.action(click("Left", "Down"));
    await new Promise((r) => setTimeout(r, 0));
    expect(popover.created).toHaveLength(0);
    opts.action(click("Left", "Up"));
    await vi.waitFor(() => expect(popover.created).toHaveLength(1));
    expect(popover.created[0]).toMatchObject({ label: "tray", opts: { url: "index.html#tray", x: 1215 - 190, y: 30, decorations: false, alwaysOnTop: true } });
  });

  it("a click while it is open closes it", async () => {
    const { setTray } = await load();
    await setTray(model(1), () => {});
    popover.existing = { isVisible: vi.fn(async () => true), hide: vi.fn(async () => {}), show: vi.fn(async () => {}) };
    trayOpts().action(click("Left", "Up"));
    await vi.waitFor(() => expect(popover.existing!.hide).toHaveBeenCalled());
    expect(popover.existing.show).not.toHaveBeenCalled();
  });

  it("the click that just closed it by taking its focus does not open it again", async () => {
    const { setTray } = await load();
    await setTray(model(1), () => {});
    popover.existing = { isVisible: vi.fn(async () => false), show: vi.fn(async () => {}), setPosition: vi.fn(async () => {}), setFocus: vi.fn(async () => {}) };
    popover.listeners.get("delilah:tray-blur")!({ payload: null });
    trayOpts().action(click("Left", "Up"));
    await new Promise((r) => setTimeout(r, 0));
    expect(popover.existing.show).not.toHaveBeenCalled();
  });

  it("pops up by itself under the icon without taking the keyboard, as a native popover", async () => {
    const { setTray, popUpTrayPanel } = await load();
    window.devicePixelRatio = 2;
    Object.defineProperty(window.screen, "width", { value: 1728, configurable: true });
    await setTray(model(1), () => {});
    // Hovering the icon is how the popover learns where it is.
    trayOpts().action({ ...click("Left", "Up"), type: "Enter" });
    await popUpTrayPanel();
    expect(popover.created).toHaveLength(1);
    expect(popover.created[0].opts).toMatchObject({
      x: 1215 - 190,
      y: 30,
      focus: false,
      acceptFirstMouse: true,
      transparent: true,
      windowEffects: { effects: ["popover"], radius: 14 },
    });
  });

  it("before the icon says where it is, it pops up top right", async () => {
    const { popUpTrayPanel, TRAY_PANEL } = await load();
    Object.defineProperty(window.screen, "width", { value: 1728, configurable: true });
    await popUpTrayPanel();
    expect(popover.created[0].opts).toMatchObject({ x: 1728 - TRAY_PANEL.width - 8, y: 30 });
  });

  it("popping up again shows the hidden one without focus and tells it so", async () => {
    const { popUpTrayPanel } = await load();
    popover.existing = { isVisible: vi.fn(async () => false), show: vi.fn(async () => {}), setPosition: vi.fn(async () => {}), setFocus: vi.fn(async () => {}) };
    await popUpTrayPanel();
    expect(popover.existing.show).toHaveBeenCalled();
    expect(popover.existing.setFocus).not.toHaveBeenCalled();
    expect(popover.emitted).toEqual(["tray:delilah:tray-peek"]);
  });

  it("does not pop up when already showing, nor when turned off", async () => {
    const { popUpTrayPanel, setTrayPopUp, trayPopUpOn } = await load();
    popover.existing = { isVisible: vi.fn(async () => true), show: vi.fn(async () => {}) };
    await popUpTrayPanel();
    expect(popover.existing.show).not.toHaveBeenCalled();

    popover.existing = null;
    expect(trayPopUpOn()).toBe(true);
    setTrayPopUp(false);
    expect(trayPopUpOn()).toBe(false);
    await popUpTrayPanel();
    expect(popover.created).toHaveLength(0);
  });

  it("the main window takes only well-formed clicks from it", async () => {
    const { onTrayPick } = await load();
    const cb = vi.fn();
    await onTrayPick(cb);
    const send = popover.listeners.get("delilah:tray-pick")!;
    send({ payload: { task: "D-1" } });
    send({ payload: { item: "question:D-2::x" } });
    send({ payload: {} });
    send({ payload: { task: 42 } });
    send({ payload: { item: "x".repeat(301) } });
    expect(cb.mock.calls.map((c) => c[0])).toEqual([{ task: "D-1" }, { item: "question:D-2::x" }, {}]);
  });
});
