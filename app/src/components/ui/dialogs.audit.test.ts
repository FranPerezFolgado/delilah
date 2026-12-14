// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("dialog audit", () => {
  it('only ui/Dialog.tsx declares role="dialog"', () => {
    const offenders = walk(SRC)
      .filter((f) => f.endsWith(".tsx") && !/\.test\.tsx$/.test(f))
      .filter((f) => /role=["'{]+\s*dialog/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    // The phone app (a separate bundle) has its own bottom sheet.
    expect(offenders).toEqual(["components/ui/Dialog.tsx", "mobile/components/ConfirmSheet.tsx"]);
  });
});
