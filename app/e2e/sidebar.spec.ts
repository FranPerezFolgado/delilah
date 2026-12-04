import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ locale: "en-GB" });

/** The main column keeps at least 640 px (FR-006), whatever width is stored. */
async function mainWidth(page: Page) {
  return page.locator("main.shell-main").evaluate((el) => el.getBoundingClientRect().width);
}

test("a stored sidebar width of 380 never leaves the main column under 640 px", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("delilah.sidebar-width", "380"));
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto("/");
  // 900 px is a rail; ⌘\ forces the wide sidebar back.
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  expect(await mainWidth(page), "at startup").toBeGreaterThanOrEqual(640);

  await page.keyboard.press("ControlOrMeta+\\");
  await expect(page.getByRole("separator", { name: /sidebar/i })).toBeVisible();
  expect(await mainWidth(page), "after ⌘\\ forcing wide").toBeGreaterThanOrEqual(640);

  await page.setViewportSize({ width: 860, height: 800 });
  await expect.poll(() => mainWidth(page), { message: "after a window resize" }).toBeGreaterThanOrEqual(640);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(() => mainWidth(page), { message: "after growing again" }).toBeGreaterThanOrEqual(640);
});

test("dragging the sidebar edge resizes it live, before release", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto("/");
  const sep = page.getByRole("separator", { name: /sidebar/i });
  const shell = page.locator(".side-shell");
  const box = (await sep.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const before = (await shell.boundingBox())!.width;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 4 });
  expect((await shell.boundingBox())!.width, "mid-drag").toBeGreaterThan(before + 20);
  await page.mouse.up();
});
