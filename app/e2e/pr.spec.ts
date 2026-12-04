import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { boardCard, expect, test } from "./fixtures";

// The UI follows the browser language and these specs read the Spanish texts.
test.use({ locale: "es-ES" });

// The fake `gh` JSON the daemon parses, mirroring crates/delilah-e2e/src/fixtures.rs (FakeGh).
const REPO_URL = "https://github.com/o/r";

function put(dir: string, name: string, value: unknown) {
  const tmp = path.join(dir, `.${name}.tmp`);
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, path.join(dir, name));
}

function openFailingPr(dir: string, n: number, branch: string, title: string) {
  mkdirSync(dir, { recursive: true });
  const url = `${REPO_URL}/pull/${n}`;
  put(dir, "repo.json", { nameWithOwner: "o/r", url: REPO_URL, defaultBranchRef: { name: "main" } });
  put(dir, "user.json", { login: "e2e-user" });
  put(dir, "pr-list.json", [
    {
      number: n, url, state: "OPEN", updatedAt: "2026-10-20T10:00:00Z", headRefName: branch,
      baseRefName: "main", title, isDraft: false,
    },
  ]);
  put(dir, `pr-${n}.json`, {
    data: {
      repository: {
        pullRequest: {
          state: "OPEN", isDraft: false, merged: false, headRefOid: `sha-${n}-1`, baseRefName: "main",
          title, url, reviewDecision: "CHANGES_REQUESTED",
          commits: {
            nodes: [
              {
                commit: {
                  statusCheckRollup: {
                    contexts: {
                      nodes: [
                        { __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci.invalid/1" },
                      ],
                    },
                  },
                },
              },
            ],
          },
          reviews: {
            nodes: [
              { databaseId: 100, state: "CHANGES_REQUESTED", author: { login: "reviewer" }, body: "Please fix the build", submittedAt: "2026-10-20T10:00:00Z" },
            ],
          },
          comments: {
            nodes: [
              { databaseId: 200, author: { login: "reviewer" }, body: "Looks odd here", createdAt: "2026-10-20T10:30:00Z" },
            ],
          },
          reviewThreads: { nodes: [] },
        },
      },
    },
  });
}

test("the PR tab shows the PR state, the failing check and the review comment", async ({ page, env, api, project }) => {
  const p = await project("repo");
  const title = `PR flow ${Date.now()}`;
  // A free task starts without a branch unless given one (decision 65).
  const branch = `feature/pr-flow-${Date.now()}`;
  await api.post<{ key: string }>("/api/v1/runs", {
    key: "", title, project: p.name, submodules: [], free: true, branch,
  });
  openFailingPr(env.gh_dir, 7, branch, `PR for ${title}`);

  await page.goto("/");
  await page.getByRole("navigation", { name: "Navegación" }).getByRole("button", { name: /^Tareas/ }).click();
  await (await boardCard(page, title)).click();
  await page.getByRole("tab", { name: "PR", exact: true }).click();

  const card = page.getByRole("region").or(page.locator(".pr-card")).filter({ has: page.locator(".pr-chip") }).first();
  await expect(card).toBeVisible({ timeout: 30_000 });
  // The chip carries the number and the state; the title link only the title.
  await expect(card.locator(".pr-chip")).toContainText("#7");
  await expect(card.locator(".pr-chip")).toContainText("Checks fallan");
  await expect(card.getByRole("link", { name: `PR for ${title}` })).toBeVisible();
  await expect(card).toContainText("Cambios pedidos");
  await expect(card).toContainText("1 comentarios");
  const check = card.getByRole("list", { name: "Checks" }).getByRole("listitem").filter({ hasText: "build" });
  await expect(check.locator("[data-ci=failure]")).toBeVisible();
  await expect(check).toContainText("falló");
});

// ---------- Spec 025: review comments, check retry, merge-when-green ----------

type CheckSpec = { name: string; status: string; conclusion: string | null; url: string };
const JOB_URL = (job: number) => `${REPO_URL}/actions/runs/1/job/${job}`;

/** Opens a PR whose checks are `checks`, unlike openFailingPr (one failing check, no job URL). */
function openPrWith(dir: string, n: number, branch: string, title: string, checks: CheckSpec[]) {
  openFailingPr(dir, n, branch, title);
  setChecks(dir, n, checks);
}

function setChecks(dir: string, n: number, checks: CheckSpec[]) {
  const file = path.join(dir, `pr-${n}.json`);
  const doc = JSON.parse(readFileSync(file, "utf8"));
  const pr = doc.data.repository.pullRequest;
  doc.data.repository.mergeCommitAllowed = true;
  doc.data.repository.squashMergeAllowed = true;
  pr.reviews = { nodes: [] };
  pr.comments = { nodes: [] };
  pr.reviewDecision = null;
  pr.commits.nodes[0].commit.statusCheckRollup.contexts.nodes = checks.map((c) => ({
    __typename: "CheckRun", name: c.name, status: c.status, conclusion: c.conclusion, detailsUrl: c.url,
  }));
  put(dir, `pr-${n}.json`, doc);
}

function setHead(dir: string, n: number, sha: string) {
  const doc = JSON.parse(readFileSync(path.join(dir, `pr-${n}.json`), "utf8"));
  doc.data.repository.pullRequest.headRefOid = sha;
  put(dir, `pr-${n}.json`, doc);
}

async function freeTask(api: { post<T>(p: string, b?: unknown): Promise<T> }, project: string, title: string, branch: string) {
  return api.post<{ key: string }>("/api/v1/runs", { key: "", title, project, submodules: [], free: true, branch });
}

/** Opens the Changes tab: from the task's «Abrir cambios» button (shown once the task is in review), or the tab itself when it is already open. */
async function openChanges(page: Page) {
  const tab = page.getByRole("tab", { name: "Cambios" });
  if (await tab.isVisible()) return tab.click();
  await page.getByRole("tab", { name: "Tarea", exact: true }).click();
  await page.getByRole("button", { name: "Abrir cambios" }).first().click();
  await expect(tab).toBeVisible();
}

async function openTask(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Navegación" }).getByRole("button", { name: /^Tareas/ }).click();
  await (await boardCard(page, title)).click();
}

test("review comments: five drafts survive a reload, one send posts them all and clears them", async ({ page, env, api, project }) => {
  const p = await project("repo");
  const title = `Review ${Date.now()}`;
  const task = await freeTask(api, p.name, title, `feature/review-${Date.now()}`);
  // Changes in the task's worktree (the file API only saves existing files).
  const file = `${env.api}/api/v1/tasks/${task.key}/file?path=README.md`;
  const readme = (await (await fetch(file)).json()) as { text: string; version: string };
  const lines = Array.from({ length: 6 }, (_, i) => `review line ${i + 1}`).join("\n");
  const saved = await fetch(file, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: `${readme.text}\n${lines}\n`, version: readme.version }),
  });
  expect(saved.ok).toBe(true);

  await api.post(`/api/v1/tasks/${task.key}/phase`, { phase: "review" });
  await openTask(page, title);
  await openChanges(page);
  const bar = page.locator(".rv-bar");
  await expect(bar).toBeVisible({ timeout: 30_000 });

  for (let i = 1; i <= 5; i++) {
    // CLASS: the diff rows carry their kind as a class (.dl.add); the line buttons have no other hook.
    await page.locator(".dl.add").getByRole("button", { name: /^Comentar línea \d+$/ }).nth(i - 1).click({ force: true });
    await page.getByRole("textbox", { name: "Comentario sobre la línea" }).fill(`comment ${i}`);
    await page.getByRole("button", { name: "Añadir comentario" }).click();
    await expect(bar).toContainText(`${i} comentario`);
  }
  await expect(bar).toContainText("5 comentarios sin enviar");

  await page.reload();
  await openTask(page, title);
  await openChanges(page);
  await expect(page.locator(".rv-bar")).toContainText("5 comentarios sin enviar", { timeout: 30_000 });

  // A refusal keeps every draft.
  const sends: unknown[] = [];
  await page.route("**/review-comments", async (route) => {
    sends.push(route.request().postDataJSON());
    await route.fulfill({ status: 409, json: { error: "sin sesión", reason: "no-session" } });
  });
  await page.getByRole("button", { name: "Enviar al agente" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No se pudo enviar" })).toBeVisible();
  await expect(page.locator(".rv-bar")).toContainText("5 comentarios sin enviar");
  expect(sends).toHaveLength(1);

  // A success posts one request with the five comments and clears the drafts.
  await page.unroute("**/review-comments");
  const posted: { comments: { file: string; line: number; side: string; text: string }[] }[] = [];
  await page.route("**/review-comments", async (route) => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.getByRole("button", { name: "Enviar al agente" }).click();
  await expect(page.locator(".rv-bar")).toContainText("Sin comentarios");
  expect(posted).toHaveLength(1);
  expect(posted[0].comments.map((c) => c.text)).toEqual([1, 2, 3, 4, 5].map((i) => `comment ${i}`));
  expect(posted[0].comments.every((c) => c.file === "README.md" && c.side === "add")).toBe(true);
  await page.reload();
  await openTask(page, title);
  await openChanges(page);
  await expect(page.locator(".rv-bar")).toContainText("Sin comentarios", { timeout: 30_000 });
});

test("a failed check with a job URL can be retried; one without has no button", async ({ page, env, api, project }) => {
  const p = await project("repo");
  const title = `Retry ${Date.now()}`;
  const branch = `feature/retry-${Date.now()}`;
  await freeTask(api, p.name, title, branch);
  openPrWith(env.gh_dir, 31, branch, `PR for ${title}`, [
    { name: "unit", status: "COMPLETED", conclusion: "FAILURE", url: JOB_URL(77) },
    { name: "external", status: "COMPLETED", conclusion: "FAILURE", url: "https://ci.invalid/9" },
  ]);

  await openTask(page, title);
  await page.getByRole("tab", { name: "PR", exact: true }).click();
  const checks = page.getByRole("list", { name: "Checks" });
  const unit = checks.getByRole("listitem").filter({ hasText: "unit" });
  const external = checks.getByRole("listitem").filter({ hasText: "external" });
  await expect(unit.locator("[data-ci=failure]")).toBeVisible({ timeout: 30_000 });
  await expect(external.locator("[data-ci=failure]")).toBeVisible();
  await expect(external.getByRole("button", { name: "Reintentar" })).toHaveCount(0);

  // The fake gh has no `run rerun`: the rerun call is answered here, and the fake PR moves on as
  // the host would (the check runs again), so the refresh the UI does is the real one.
  const reruns: unknown[] = [];
  await page.route("**/checks/rerun", async (route) => {
    reruns.push(route.request().postDataJSON());
    setChecks(env.gh_dir, 31, [
      { name: "unit", status: "IN_PROGRESS", conclusion: null, url: JOB_URL(77) },
      { name: "external", status: "COMPLETED", conclusion: "FAILURE", url: "https://ci.invalid/9" },
    ]);
    await route.fulfill({ status: 200, json: {} });
  });
  await unit.getByRole("button", { name: "Reintentar" }).click();
  await expect(unit.locator("[data-ci=pending]")).toBeVisible({ timeout: 30_000 });
  await expect(unit).toContainText("en curso");
  expect(reruns).toEqual([{ name: "unit" }]);
});

test("merge-when-green: arm shows the banner, cancel clears it, a new commit drops it with its reason", async ({ page, env, api, project }) => {
  const p = await project("repo");
  const title = `Arm ${Date.now()}`;
  const branch = `feature/arm-${Date.now()}`;
  await freeTask(api, p.name, title, branch);
  openPrWith(env.gh_dir, 41, branch, `PR for ${title}`, [
    { name: "build", status: "IN_PROGRESS", conclusion: null, url: JOB_URL(5) },
  ]);

  await openTask(page, title);
  await page.getByRole("tab", { name: "PR", exact: true }).click();
  const banner = page.getByRole("status").filter({ hasText: "Se fusionará cuando todo esté en verde" });
  const arm = page.getByRole("button", { name: "Fusionar cuando esté en verde" });

  await expect(arm).toBeVisible({ timeout: 30_000 });
  await arm.click();
  await page.getByRole("dialog").getByRole("button", { name: "Armar", exact: true }).click();
  await expect(banner).toBeVisible();

  // Cancelling is the person's own act: no reason is shown.
  await banner.getByRole("button", { name: "Cancelar" }).click();
  await expect(banner).toBeHidden();
  await expect(arm).toBeVisible();
  await expect(page.getByText("la fusión automática se canceló")).toHaveCount(0);

  // Armed again, a new head commit stops it, and the card says why.
  await arm.click();
  await page.getByRole("dialog").getByRole("button", { name: "Armar", exact: true }).click();
  await expect(banner).toBeVisible();
  setHead(env.gh_dir, 41, "sha-41-2");
  await expect(page.getByText("Se detuvo: llegó un commit nuevo")).toBeVisible({ timeout: 30_000 });
  await expect(banner).toBeHidden();
});
