// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clampWidth, readWidth, writeWidth } from "./storedWidth";

const KEY = "delilah.test-width";
const LIMITS = { min: 180, max: 640, default: 260 };

describe("readWidth", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("is the default when nothing is stored", () => {
    expect(readWidth(KEY, LIMITS)).toBe(260);
  });

  it("reads a stored width within the limits", () => {
    localStorage.setItem(KEY, "300");
    expect(readWidth(KEY, LIMITS)).toBe(300);
  });

  it.each(["abc", "", "100", "9999"])("ignores a stored %j", (stored) => {
    localStorage.setItem(KEY, stored);
    expect(readWidth(KEY, LIMITS)).toBe(260);
  });

  it("survives storage that throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readWidth(KEY, LIMITS)).toBe(260);
  });
});

describe("writeWidth", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("stores the rounded width as a string", () => {
    writeWidth(KEY, 333.4);
    expect(localStorage.getItem(KEY)).toBe("333");
    expect(readWidth(KEY, LIMITS)).toBe(333);
  });

  it("swallows storage errors", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => writeWidth(KEY, 300)).not.toThrow();
  });
});

describe("clampWidth", () => {
  it("keeps a width within the limits as it is", () => {
    expect(clampWidth(300, 180, 640)).toBe(300);
  });

  it("holds the width between min and max", () => {
    expect(clampWidth(10, 180, 640)).toBe(180);
    expect(clampWidth(5000, 180, 640)).toBe(640);
  });

  it("leaves the room given", () => {
    expect(clampWidth(600, 180, 640, 480)).toBe(480);
  });

  it("lets the minimum win when the room is too small", () => {
    expect(clampWidth(300, 180, 640, 80)).toBe(180);
  });

  it("rounds to whole pixels", () => {
    expect(clampWidth(250.6, 180, 640)).toBe(251);
  });
});
