import { describe, expect, it } from "vitest";
import { fuzzyScore } from "./fuzzy";

describe("fuzzyScore", () => {
  it("matches a subsequence", () => {
    expect(fuzzyScore("nt", "Nueva tarea")).not.toBeNull();
    expect(fuzzyScore("zz", "Nueva tarea")).toBeNull();
  });

  it("ignores case and accents", () => {
    expect(fuzzyScore("SESION", "Nueva sesión")).not.toBeNull();
    expect(fuzzyScore("sesión", "NUEVA SESION")).not.toBeNull();
  });

  it("«ban» matches «Bandeja»", () => {
    expect(fuzzyScore("ban", "Abrir la Bandeja")).not.toBeNull();
  });

  it("prefers prefix and word-start over scattered matches", () => {
    const prefix = fuzzyScore("ban", "Bandeja")!;
    const word = fuzzyScore("ban", "Abrir Bandeja")!;
    const scattered = fuzzyScore("ban", "Abrir la nueva tab")!;
    expect(prefix).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(scattered);
  });

  it("empty query matches everything with the same score", () => {
    expect(fuzzyScore("", "A")).toBe(fuzzyScore("", "Zeta"));
    expect(fuzzyScore("", "A")).not.toBeNull();
  });
});
