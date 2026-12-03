// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { applyStoredTheme, cssVar, getTheme, isDark, onSchemeChange, parseTheme, setTheme } from "./theme";

type Listener = (e: { matches: boolean }) => void;

function mockMatchMedia(matches: boolean) {
  const listeners = new Set<Listener>();
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  }));
  return { listeners, fire: (m: boolean) => listeners.forEach((l) => l({ matches: m })) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.cssText = "";
  document.documentElement.removeAttribute("data-theme");
  localStorage.clear();
});

it("cssVar reads a custom property from the root", () => {
  document.documentElement.style.setProperty("--term-bg", " #123456 ");
  expect(cssVar("--term-bg")).toBe("#123456");
});

it("isDark follows matchMedia", () => {
  mockMatchMedia(true);
  expect(isDark()).toBe(true);
});

it("onSchemeChange calls back on a change and stops after unsubscribe", () => {
  const mm = mockMatchMedia(false);
  const seen: boolean[] = [];
  const off = onSchemeChange((d) => seen.push(d));
  mm.fire(true);
  mm.fire(false);
  expect(seen).toEqual([true, false]);
  off();
  expect(mm.listeners.size).toBe(0);
  mm.fire(true);
  expect(seen).toEqual([true, false]);
});

const attr = () => document.documentElement.getAttribute("data-theme");

it("parseTheme reads only the three known values", () => {
  expect(parseTheme("light")).toBe("light");
  expect(parseTheme("dark")).toBe("dark");
  expect(parseTheme("auto")).toBe("auto");
  for (const bad of ["DARK", "", null, undefined, 3, {}, "sepia"]) expect(parseTheme(bad)).toBe("auto");
});

it("setTheme sets and removes data-theme and writes the mirror", () => {
  setTheme("dark");
  expect(attr()).toBe("dark");
  expect(localStorage.getItem("delilah.theme")).toBe("dark");
  expect(getTheme()).toBe("dark");
  setTheme("auto");
  expect(attr()).toBeNull();
  expect(localStorage.getItem("delilah.theme")).toBe("auto");
  expect(getTheme()).toBe("auto");
});

it("setTheme sets the attribute before notifying subscribers", () => {
  mockMatchMedia(false);
  const seen: [boolean, string | null][] = [];
  const off = onSchemeChange((d) => seen.push([d, attr()]));
  setTheme("dark");
  setTheme("light");
  off();
  expect(seen).toEqual([
    [true, "dark"],
    [false, "light"],
  ]);
});

it("setTheme survives a throwing localStorage", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  });
  expect(() => setTheme("light")).not.toThrow();
  expect(attr()).toBe("light");
  expect(() => applyStoredTheme()).not.toThrow();
});

it("isDark honours the attribute over matchMedia", () => {
  mockMatchMedia(true);
  setTheme("light");
  expect(isDark()).toBe(false);
  mockMatchMedia(false);
  setTheme("dark");
  expect(isDark()).toBe(true);
  setTheme("auto");
  expect(isDark()).toBe(false);
});

it("onSchemeChange ignores matchMedia changes while a theme is forced", () => {
  const mm = mockMatchMedia(false);
  const seen: boolean[] = [];
  const off = onSchemeChange((d) => seen.push(d));
  setTheme("light");
  seen.length = 0;
  mm.fire(true);
  expect(seen).toEqual([]);
  setTheme("auto");
  seen.length = 0;
  mm.fire(true);
  expect(seen).toEqual([true]);
  off();
  expect(mm.listeners.size).toBe(0);
});

it("onSchemeChange still notifies on setTheme without matchMedia", () => {
  vi.stubGlobal("matchMedia", undefined);
  const seen: boolean[] = [];
  const off = onSchemeChange((d) => seen.push(d));
  setTheme("dark");
  off();
  setTheme("light");
  expect(seen).toEqual([true]);
});

it("a storage event on the mirror key applies the theme and notifies", () => {
  mockMatchMedia(false);
  const seen: boolean[] = [];
  const off = onSchemeChange((d) => seen.push(d));
  window.dispatchEvent(new StorageEvent("storage", { key: "delilah.theme", newValue: "dark" }));
  expect(attr()).toBe("dark");
  expect(seen).toEqual([true]);
  window.dispatchEvent(new StorageEvent("storage", { key: "other", newValue: "light" }));
  expect(attr()).toBe("dark");
  off();
});

it("applyStoredTheme reads the mirror", () => {
  localStorage.setItem("delilah.theme", "dark");
  applyStoredTheme();
  expect(attr()).toBe("dark");
  localStorage.setItem("delilah.theme", "garbage");
  applyStoredTheme();
  expect(attr()).toBeNull();
});
