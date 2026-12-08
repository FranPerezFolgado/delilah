import type { Page } from "@playwright/test";
import { boardCard, expect, test } from "./fixtures";

test.use({ locale: "en-GB" });

const nav = (page: Page) => page.getByRole("navigation", { name: "Navigation" });

/** The page itself never scrolls sideways (a board's own column scroller does not count). */
async function noPageScroll(page: Page, what: string) {
  const [scroll, inner] = await page.evaluate(() => [document.scrollingElement!.scrollWidth, window.innerWidth]);
  expect(scroll, `${what}: scrollWidth ${scroll} > innerWidth ${inner}`).toBeLessThanOrEqual(inner);
}

// Spec 024 (SC-003, SC-004): the Inbox and the Board at the two widths that matter, with one
// question waiting, so the counters, the list and the columns all have something to show.
for (const width of [1280, 860]) {
  test(`Inbox and Board at ${width} px: one count in both places, nothing scrolls sideways, the status bar keeps Logs and Settings`, async ({
    page, project, scenario, api,
  }) => {
    scenario(`ib-${width}`, {
      steps: [{ ask: { question: `Width ${width}?`, header: "W", options: ["yes", "no"] } }, { sleep_ms: 8000 }, { stop: "done" }],
    });
    const p = await project("repo");
    const title = `Inbox board ${width} ${Date.now()}`;
    await api.post("/api/v1/runs", { key: "", title, project: p.name, submodules: [], free: true, prompt: `Ask [fake:ib-${width}]` });

    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");

    // Inbox: the question is an item, and the pill counts it with the items unit.
    await nav(page).getByRole("button", { name: /^Inbox/ }).click();
    await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
    const row = page.getByRole("option").filter({ hasText: `Width ${width}?` });
    await expect(row).toBeVisible({ timeout: 30_000 });
    const bar = page.locator("footer.statusbar");
    const pill = page.locator(".ib-pill");
    await expect(pill).toHaveText(/^\d+ items? to resolve$/);
    // The Inbox count in the status bar is the pill's count, in the same unit.
    await expect(async () => {
      const count = await pill.innerText();
      await expect(bar.getByRole("button", { name: count, exact: true })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await noPageScroll(page, `Inbox ${width}`);

    // Board: the task's card is there and the status bar still offers Logs and Settings.
    await nav(page).getByRole("button", { name: /^Tasks/ }).click();
    await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(await boardCard(page, title)).toBeVisible();
    await noPageScroll(page, `Board ${width}`);
    await expect(bar.getByRole("button", { name: "Logs" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Settings" })).toBeVisible();
    await expect(bar.getByRole("button", { name: /^\d+ items? to resolve$/ })).toBeVisible();

    await page.screenshot({ path: `test-results/inbox-board-${width}.png`, animations: "disabled", caret: "hide" });
  });
}
