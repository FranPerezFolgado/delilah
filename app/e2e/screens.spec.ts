// Screenshots of every screen of the web UI, for comparing it before and after a redesign.
// Not part of the e2e suite: skipped unless DELILAH_SCREENS is `antes` or `despues`, and
// meant to run alone, against the fresh daemon of e2e/setup.ts:
//
//   cargo build -p delilah-daemon -p delilah-cli -p delilah-e2e
//   cd app && DELILAH_SCREENS=antes npx playwright test screens
//
// Images go to docs/redesign/<DELILAH_SCREENS>/<Screen>-oscuro.png / -claro.png (see
// docs/redesign/README.md). Selectors are roles and visible (Spanish) texts, so they
// survive a redesign that keeps the texts; the few that are not are marked `CLASS:`.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { E2eEnv } from "./setup";

const MODE = process.env.DELILAH_SCREENS ?? "";
// DELILAH_SCREENS_OUT overrides the output dir (e.g. a temp dir); DELILAH_SCREENS_LANG sets the UI language
// (default "es"); DELILAH_SCREENS_ONLY is a comma-separated list of screen names to capture (default: all).
const OUT_DIR = process.env.DELILAH_SCREENS_OUT ?? "";
const OUT = OUT_DIR ? path.resolve(OUT_DIR) : path.resolve(import.meta.dirname, "..", "..", "docs", "redesign", MODE);
const LANG = process.env.DELILAH_SCREENS_LANG || "es";
const ONLY = (process.env.DELILAH_SCREENS_ONLY ?? "").split(",").map((n) => n.trim()).filter(Boolean);

const THEMES = [
  { scheme: "dark", suffix: "oscuro" },
  { scheme: "light", suffix: "claro" },
] as const;
type Theme = (typeof THEMES)[number];

// Keys are LIBRE-<n> in creation order on a fresh daemon: the seed creates them in this order.
const K = {
  backlogChat: "LIBRE-1",
  backlogPty: "LIBRE-2",
  backlogParent: "LIBRE-3",
  done: "LIBRE-4",
  live: "LIBRE-5",
  running: "LIBRE-6",
  paused: "LIBRE-7",
  setup: "LIBRE-8",
  jira: "PROJ-1246",
} as const;

/** Seed text: Spanish by default, English when DELILAH_SCREENS_LANG=en. */
const tr = (es: string, en: string) => (LANG === "en" ? en : es);

const LIVE_TITLE = tr("Chat: tarjetas de permiso en vivo", "Chat: live permission cards");
const BRANCH = {
  done: "feature/libre-4-reintentos-webhook",
  live: "feature/libre-5-tarjetas-permiso",
  running: "feature/libre-6-paginacion-cursor",
  paused: "feature/libre-7-metrica-latencia",
  setup: "feature/libre-8-common-lib-java-21",
};

test.describe.configure({ mode: "serial" });
test.skip(
  MODE !== "antes" && MODE !== "despues" && !OUT_DIR,
  "set DELILAH_SCREENS=antes|despues (or DELILAH_SCREENS_OUT) to take the screenshots",
);
test.use({ locale: "es-ES", timezoneId: "Europe/Madrid" });

// ---------- daemon helpers (the fixtures' Api has no PUT) ----------

async function call<T = unknown>(env: E2eEnv, method: string, p: string, body?: unknown): Promise<T> {
  const res = await fetch(`${env.api}${p}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

interface TaskJson {
  key: string;
  branch?: string | null;
  status: { type: string };
}

async function statusOf(env: E2eEnv, key: string): Promise<string> {
  return (await call<TaskJson>(env, "GET", `/api/v1/tasks/${key}`)).status.type;
}

async function waitStatus(env: E2eEnv, key: string, want: string) {
  await expect.poll(() => statusOf(env, key), { message: `${key} becomes ${want}`, timeout: 30_000 }).toBe(want);
}

// ---------- fake gh (same shapes as crates/delilah-e2e/src/fixtures.rs FakeGh) ----------

const REPO_URL = "https://github.com/o/r";

function put(dir: string, name: string, value: unknown) {
  const tmp = path.join(dir, `.${name}.tmp`);
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, path.join(dir, name));
}

interface FakePr {
  n: number;
  branch: string;
  title: string;
  state: "OPEN" | "MERGED";
  ci: "SUCCESS" | "FAILURE";
  review?: string;
  comment?: string;
}

function writePrs(dir: string, prs: FakePr[]) {
  mkdirSync(dir, { recursive: true });
  put(dir, "repo.json", { nameWithOwner: "o/r", url: REPO_URL, defaultBranchRef: { name: "main" } });
  put(dir, "user.json", { login: "e2e-user" });
  put(
    dir,
    "pr-list.json",
    prs.map((p) => ({
      number: p.n, url: `${REPO_URL}/pull/${p.n}`, state: p.state, updatedAt: "2026-10-20T10:00:00Z",
      headRefName: p.branch, baseRefName: "main", title: p.title, isDraft: false,
    })),
  );
  for (const p of prs) {
    put(dir, `pr-${p.n}.json`, {
      data: {
        repository: {
          pullRequest: {
            state: p.state, isDraft: false, merged: p.state === "MERGED", headRefOid: `sha-${p.n}-1`,
            baseRefName: "main", title: p.title, url: `${REPO_URL}/pull/${p.n}`,
            reviewDecision: p.review ? "CHANGES_REQUESTED" : p.state === "MERGED" ? "APPROVED" : null,
            commits: {
              nodes: [
                {
                  commit: {
                    statusCheckRollup: {
                      contexts: {
                        nodes: [
                          { __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: p.ci, detailsUrl: "https://ci.invalid/1" },
                          { __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS", detailsUrl: "https://ci.invalid/2" },
                        ],
                      },
                    },
                  },
                },
              ],
            },
            reviews: {
              nodes: p.review
                ? [{ databaseId: 100 + p.n, state: "CHANGES_REQUESTED", author: { login: "reviewer" }, body: p.review, submittedAt: "2026-10-20T10:00:00Z" }]
                : [],
            },
            comments: {
              nodes: p.comment
                ? [{ databaseId: 200 + p.n, author: { login: "reviewer" }, body: p.comment, createdAt: "2026-10-20T10:30:00Z" }]
                : [],
            },
            reviewThreads: { nodes: [] },
          },
        },
      },
    });
  }
}

// ---------- page helpers ----------

/** Shared between the serial tests of this file (one worker). */
const seeded = { shellLabel: "" };

async function open(browser: Browser, env: E2eEnv, theme: Theme, width = 1440, height = 900): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    baseURL: env.ui,
    viewport: { width, height },
    colorScheme: theme.scheme,
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(nav(page).getByRole("button", { name: /^(Bandeja|Inbox)/ })).toBeVisible();
  // The language preference is read after the first render.
  await expect(nav(page).getByRole("button", { name: /^(Ajustes|Settings)/ })).toBeVisible();
  return { ctx, page };
}

const nav = (page: Page) => page.getByRole("navigation", { name: /^(Navegación|Navigation)$/ });

/** Waits for the screen to have nothing loading, fonts in and a frame painted. */
async function settle(page: Page) {
  await expect(page.getByText("Cargando…")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
}

async function shot(page: Page, name: string, theme: Theme) {
  if (ONLY.length && !ONLY.includes(name)) return;
  await settle(page);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}-${theme.suffix}.png`), animations: "disabled", caret: "hide" });
}

/** A task's row in the sidebar. */
const row = (page: Page, key: string) => nav(page).getByRole("button", { name: new RegExp(`^${key}\\b`) });

/** The board, by its shortcut (⌘1): the sidebar's «Tareas» shows the selected task's screen. */
async function board(page: Page) {
  await page.keyboard.press("ControlOrMeta+1");
  await expect(page.getByRole("heading", { name: /^(Tareas|Tasks)$/ })).toBeVisible();
}

async function openTask(page: Page, key: string) {
  await row(page, key).click();
  await expect(page.getByRole("tab", { name: "Tarea", exact: true })).toBeVisible();
}

async function chatTab(page: Page) {
  await page.getByRole("tab", { name: /(Claude principal|Principal|Main)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Mensaje" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Permitir una vez" }).first()).toBeVisible();
}

async function jiraWithTicket(page: Page) {
  await nav(page).getByRole("button", { name: /^Jira/ }).click();
  await page.getByText("PROJ-1242", { exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Analizar con Claude" })).toBeVisible();
  await expect(page.getByText("Descripción", { exact: true })).toBeVisible();
}

// ---------- the seed ----------

test("seed: projects, tasks in every state, PRs, a terminal", async ({ env, scenario }) => {
  test.setTimeout(180_000);
  const tasks = await call<unknown[]>(env, "GET", "/api/v1/tasks");
  const projects = await call<unknown[]>(env, "GET", "/api/v1/projects");
  if (tasks.length || projects.length) {
    throw new Error("the daemon is not empty: run this spec alone (npx playwright test screens)");
  }
  await call(env, "PUT", "/api/v1/preferences/language", LANG);
  await call(env, "POST", "/api/v1/projects", { path: env.fixtures.repo, kind: "repo", name: "signal" });
  await call(env, "POST", "/api/v1/projects", { path: env.fixtures.parent, kind: "parent", name: "delilah" });
  // The «antes» capture ran when a project defaulted to isolated worktrees; the default is the checkout now.
  for (const p of await call<{ name: string; settings: Record<string, unknown> }[]>(env, "GET", "/api/v1/projects")) {
    await call(env, "PUT", `/api/v1/projects/${p.name}/settings`, { ...p.settings, workspace: "worktree" });
  }

  // PRs first: the daemon links them by branch as soon as the tasks exist.
  writePrs(env.gh_dir, [
    { n: 12, branch: BRANCH.done, title: tr("Reintentos con backoff en el webhook de Stripe", "Retries with backoff in the Stripe webhook"), state: "MERGED", ci: "SUCCESS" },
    {
      n: 14, branch: BRANCH.live, title: LIVE_TITLE, state: "OPEN", ci: "FAILURE",
      review: tr("El test de la tarjeta de permiso falla en CI, ¿lo miras?", "The permission card test fails in CI, can you take a look?"), comment: tr("¿Y si el permiso caduca mientras espera?", "What if the permission expires while it waits?"),
    },
  ]);

  // A terminal agent working for minutes (sleep_ms is capped at 5 s per step).
  scenario("screens-running", {
    steps: [
      { print: tr("Leyendo el plan de la spec…\r\nImplementando la paginación por cursor en GET /invoices\r\n", "Reading the spec plan…\r\nImplementing cursor pagination in GET /invoices\r\n") },
      ...Array.from({ length: 180 }, () => ({ sleep_ms: 5000 })),
    ],
  });
  // A turn that fails on the usage limit: paused until the reset (now + 30 min, unknown reset).
  scenario("screens-paused", {
    steps: [{ print: tr("Midiendo la latencia del gateway…\r\n", "Measuring the gateway latency…\r\n") }, { fail: "API Error: 429 rate_limit_error: usage limit reached" }],
  });
  // Chat mode: one tool already allowed, then a permission card left waiting.
  scenario("screens-live", {
    turns: [
      [
        { say: { text: tr("Vale. Voy a ejecutar los comandos uno a uno y esperar tu respuesta a cada permiso.", "Okay. I will run the commands one by one and wait for your answer to each permission.") } },
        { tool: { name: "Bash", input: { command: "git status --short" }, output: " M README.md", ask: false } },
        { say: { text: tr("Hay un cambio en README.md. Ahora listo el directorio.", "There is a change in README.md. Now I list the directory.") } },
        { tool: { name: "Bash", input: { command: "ls -la" }, output: "total 8\nREADME.md\nsrc" } },
        { say: { text: tr("Listado hecho.", "Listing done.") } },
      ],
    ],
  });

  const backlog = [
    { title: tr("Chat: probar «Permitir siempre» con prefijos", "Chat: try \"Always allow\" with prefixes"), project: "signal", chat_mode: true,
      notes: tr("Pide ejecutar ls -la, cat README.md y luego cat ~/.ssh/config: el último debe volver a preguntar.", "Ask to run ls -la, cat README.md and then cat ~/.ssh/config: the last one must ask again.") },
    { title: tr("Terminal: tarea clásica en PTY", "Terminal: classic task in a PTY"), project: "signal", notes: tr("Sin modo chat, para comparar la vista.", "No chat mode, to compare the view.") },
    { title: tr("Parent: tocar svc-orders sin rama", "Parent: touch svc-orders without a branch"), project: "delilah", chat_mode: true,
      notes: tr("Tarea libre sin rama: un git -C svc-orders commit debe crear la rama antes.", "Free task without a branch: a git -C svc-orders commit must create the branch first.") },
  ];
  for (const [i, b] of backlog.entries()) {
    const t = await call<TaskJson>(env, "POST", "/api/v1/tasks", { key: "", free: true, ...b });
    expect(t.key).toBe(`LIBRE-${i + 1}`);
  }

  const run = async (want: string, body: Record<string, unknown>) => {
    const t = await call<TaskJson>(env, "POST", "/api/v1/runs", { key: "", free: true, submodules: [], project: "signal", ...body });
    expect(t.key).toBe(want);
    return t;
  };
  // Done, with a merged PR: the default scenario stops and waits; then marked done.
  const done = await run(K.done, { title: tr("Reintentos con backoff en el webhook de Stripe", "Retries with backoff in the Stripe webhook"), branch: BRANCH.done });
  expect(done.branch).toBe(BRANCH.done);
  const live = await run(K.live, { title: LIVE_TITLE, branch: BRANCH.live, chat_mode: true, prompt: "Hola. Para probar las tarjetas de permiso, ejecuta uno a uno y espera mi respuesta a cada permiso: git status, ls -la, cat README.md. [fake:screens-live]" });
  expect(live.branch).toBe(BRANCH.live);
  await run(K.running, { title: tr("Paginación por cursor en GET /invoices", "Cursor pagination in GET /invoices"), branch: BRANCH.running, prompt: "Implementa [fake:screens-running]" });
  await run(K.paused, { title: tr("Métrica de latencia del gateway de pagos", "Payments gateway latency metric"), branch: BRANCH.paused, prompt: "Mide [fake:screens-paused]" });
  // A Jira task in the parent project, waiting for the user (default scenario).
  await call(env, "POST", "/api/v1/runs", {
    key: K.jira, title: tr("Idempotency-Key en POST /payments", "Idempotency-Key on POST /payments"), project: "delilah", submodules: ["svc-payments"],
  });

  // Setup failed: a failing setup command only while this task starts.
  type Proj = { name: string; settings: Record<string, unknown> };
  const signal = (await call<Proj[]>(env, "GET", "/api/v1/projects")).find((p) => p.name === "signal")!;
  await call(env, "PUT", "/api/v1/projects/signal/settings", {
    ...signal.settings,
    setup: "echo '> npm ci'; echo 'npm ERR! code ENOENT: no se encuentra package-lock.json' >&2; exit 1",
  });
  await run(K.setup, { title: tr("Actualizar common-lib a Java 21", "Upgrade common-lib to Java 21"), branch: BRANCH.setup });
  await waitStatus(env, K.setup, "setup-failed");
  await call(env, "PUT", "/api/v1/projects/signal/settings", signal.settings);

  await waitStatus(env, K.running, "running");
  await waitStatus(env, K.paused, "paused-by-limit");
  await waitStatus(env, K.jira, "waiting-for-user");
  // The Playground and rail captures need neither the permission card nor the PRs, which don't settle on a fresh daemon any more.
  const playgroundOnly = ONLY.length > 0 && ONLY.every((n) => n === "Playground" || n === "Rail1100" || n === "Barra1440" || n === "Barra180" || n.startsWith("Movil"));
  if (!playgroundOnly) {
    await expect
      .poll(async () => JSON.stringify(await call(env, "GET", "/api/v1/inbox")), { message: "the permission card in the inbox", timeout: 30_000 })
      .toContain("ls -la");
  }

  // Phases, so the board has something in each column.
  for (const [key, phase] of [[K.live, "implement"], [K.running, "plan"], [K.paused, "implement"], [K.jira, "review"], [K.done, "review"]] as const) {
    await call(env, "POST", `/api/v1/tasks/${key}/phase`, { phase });
  }

  // Changes in LIBRE-5's worktree (the file API only saves existing files).
  const readme = await call<{ text: string; version: string }>(env, "GET", `/api/v1/tasks/${K.live}/file?path=README.md`);
  await call(env, "PUT", `/api/v1/tasks/${K.live}/file?path=README.md`, {
    text: `${readme.text}\n## Permisos en el chat\n\nCada herramienta pide permiso con una tarjeta: permitir una vez, siempre o denegar.\n`,
    version: readme.version,
  });

  // A terminal next to the agent.
  const shell = await call<{ label: string }>(env, "POST", `/api/v1/tasks/${K.live}/sessions`, { kind: "shell" });
  seeded.shellLabel = shell.label;
  if (playgroundOnly) return;

  // LIBRE-5's PR is linked, then LIBRE-4's: its merged PR marks it done by itself. The fake gh
  // answers `--head <branch>` with that branch's PR only, and a lookup below review needs
  // `refresh`; linking moves LIBRE-5 to review, as it was when the «antes» was taken.
  await call(env, "POST", `/api/v1/tasks/${K.live}/prs/refresh`, {});
  await expect
    .poll(async () => (await call<{ task: string }[]>(env, "GET", "/api/v1/prs")).some((p) => p.task === K.live), { message: "LIBRE-5's PR linked", timeout: 30_000 })
    .toBe(true);
  await waitStatus(env, K.done, "waiting-for-user");
  await call(env, "POST", `/api/v1/tasks/${K.done}/prs/refresh`, {});
  await waitStatus(env, K.done, "done");
});

// ---------- Jira's connect form, before it is connected ----------

test("Jira-conectar", async ({ browser, env }) => {
  test.skip(ONLY.length > 0 && !ONLY.includes("Jira-conectar"), "not in DELILAH_SCREENS_ONLY");
  for (const theme of THEMES) {
    const { ctx, page } = await open(browser, env, theme);
    await nav(page).getByRole("button", { name: /^Jira/ }).click();
    await expect(page.getByRole("button", { name: /Conectar/ }).first()).toBeVisible();
    await shot(page, "Jira-conectar", theme);
    await ctx.close();
  }
  await call(env, "PUT", "/api/v1/jira", { mode: "sample" });
});

// ---------- every screen, per theme ----------

for (const theme of THEMES) {
  test(`pantallas (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && ONLY.every((n) => n === "Playground" || n === "Rail1100" || n === "Barra1440" || n === "Barra180"), "only the Playground or the rail was asked for");
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, env, theme);

    // Tablero
    await board(page);
    await expect(page.getByText(LIVE_TITLE).last()).toBeVisible();
    await shot(page, "Tablero", theme);
    // The rest of the flow drives Spanish UI text; stop here when only the board was asked for.
    if (ONLY.length && ONLY.every((n) => n === "Tablero")) {
      await ctx.close();
      return;
    }

    // Bandeja
    await nav(page).getByRole("button", { name: /^Bandeja/ }).click();
    await expect(page.getByRole("heading", { name: "Bandeja" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Permitir una vez" }).first()).toBeVisible();
    await shot(page, "Bandeja", theme);

    // Tarea: overview, chat, terminal, Cambios, PR
    await openTask(page, K.live);
    await page.getByRole("tab", { name: "Tarea", exact: true }).click();
    await expect(page.getByRole("button", { name: "Abrir cambios" }).first()).toBeVisible();
    await shot(page, "Tarea-tarea", theme);

    await chatTab(page);
    await shot(page, "Tarea-chat", theme);

    await page.getByRole("tab", { name: seeded.shellLabel || /zsh|Terminal/ }).click();
    // CLASS: xterm's own class for the terminal's input; no role to reach it.
    await page.locator(".xterm-helper-textarea").focus();
    await page.keyboard.type("export PS1='%1~ %# '; clear; git status -sb; ls\n");
    await page.waitForTimeout(1500);
    await shot(page, "Tarea-zsh", theme);

    await page.getByRole("tab", { name: "Tarea", exact: true }).click();
    await page.getByRole("button", { name: "Abrir cambios" }).first().click();
    await expect(page.getByRole("tab", { name: "Cambios" })).toBeVisible();
    await expect(page.getByText("README.md").first()).toBeVisible();
    await shot(page, "Tarea-cambios", theme);

    await page.getByRole("tab", { name: "PR", exact: true }).click();
    await expect(page.getByText("Cambios pedidos").first()).toBeVisible({ timeout: 30_000 });
    await shot(page, "Tarea-pr", theme);

    // Quick Open, over the task screen
    await chatTab(page);
    await page.keyboard.press("ControlOrMeta+p");
    const qo = page.getByRole("dialog", { name: "Abrir archivo" });
    await expect(qo).toBeVisible();
    await qo.getByRole("textbox", { name: "Nombre del archivo" }).fill("READ");
    await expect(qo.getByRole("option").first()).toContainText("README.md");
    await shot(page, "QuickOpen", theme);
    await page.keyboard.press("Escape");
    await expect(qo).toBeHidden();

    // Jira, a ticket selected
    await jiraWithTicket(page);
    await shot(page, "Jira", theme);

    // Proyectos and a project's own screen
    await nav(page).getByRole("button", { name: /^Proyectos/ }).click();
    await expect(page.getByRole("heading", { name: "Proyectos" })).toBeVisible();
    await shot(page, "Proyectos", theme);

    await nav(page).getByRole("button", { name: "signal", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Proyecto", exact: true })).toBeVisible();
    await shot(page, "ProyectoVista", theme);

    // Ajustes
    await nav(page).getByRole("button", { name: /^Ajustes/ }).click();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await shot(page, "Ajustes", theme);

    // Nueva tarea, each origin, over the board
    await board(page);
    await page.getByRole("button", { name: "Nueva tarea", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Nueva tarea" });
    await expect(dialog).toBeVisible();
    for (const [mode, label] of [["jira", "Ticket de Jira"], ["libre", "Tarea libre"], ["claude", "Con Claude"]] as const) {
      await dialog.getByRole("radio", { name: label }).click();
      await expect(dialog.getByRole("radio", { name: label })).toHaveAttribute("aria-checked", "true");
      await shot(page, `NuevaTarea-${mode}`, theme);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // A backlog task
    await nav(page).getByRole("button", { name: /^Backlog · 2/ }).click();
    await row(page, K.backlogChat).click();
    await expect(page.getByRole("button", { name: "Iniciar" })).toBeVisible();
    await shot(page, "BacklogTarea", theme);

    // Delete dialog, from the row's context menu (cancelled)
    await row(page, K.backlogPty).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Eliminar tarea…" }).click();
    const del = page.getByRole("dialog", { name: `¿Eliminar ${K.backlogPty}?` });
    await expect(del).toBeVisible();
    await shot(page, "Eliminar", theme);
    await del.getByRole("button", { name: "Cancelar" }).click();
    await expect(del).toBeHidden();

    // Logs: the statusbar's button
    await page.getByRole("button", { name: "Logs", exact: true }).click();
    const logs = page.getByRole("dialog", { name: "Logs de delilahd" });
    await expect(logs).toBeVisible();
    await expect(logs.getByText("Sin logs todavía.")).toHaveCount(0);
    await shot(page, "Logs", theme);
    await logs.getByRole("button", { name: "Cerrar" }).click();

    // A task whose setup failed
    await openTask(page, K.setup);
    await expect(page.getByRole("button", { name: "Reintentar setup" })).toBeVisible();
    await shot(page, "TareaSetup", theme);
    await ctx.close();

    // Smaller windows
    {
      const { ctx, page } = await open(browser, env, theme, 1280, 800);
      await board(page);
      await expect(page.getByText(LIVE_TITLE).last()).toBeVisible();
      await shot(page, "Tablero1280", theme);
      // At this width the sidebar folds into the rail, which has no task rows: from the board.
      await page.getByRole("link", { name: new RegExp(`^${K.live}\\b`) }).click();
      await expect(page.getByRole("tab", { name: "Tarea", exact: true })).toBeVisible();
      await chatTab(page);
      await shot(page, "Tarea1280", theme);
      await ctx.close();
    }
    {
      const { ctx, page } = await open(browser, env, theme, 1024, 700);
      await jiraWithTicket(page);
      await shot(page, "Jira1024", theme);
      await ctx.close();
    }
  });
}

// ---------- Resizable panels: the file tree, a dialog and the command palette ----------

const RESIZER_SCREENS = ["TareaArbol", "Dialogo", "Paleta", "Paleta-filtrada", "Paleta-vacia"];

for (const theme of THEMES) {
  test(`arbol, dialogo y paleta (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && !RESIZER_SCREENS.some((n) => ONLY.includes(n)), "not in DELILAH_SCREENS_ONLY");
    test.setTimeout(120_000);
    const { ctx, page } = await open(browser, env, theme);

    // The task screen with the file tree open
    await openTask(page, K.live);
    await page.getByRole("tab", { name: "Tarea", exact: true }).click();
    const tree = page.getByRole("complementary", { name: "Archivos del workspace" });
    if (!(await tree.isVisible())) await page.getByRole("button", { name: "Árbol de archivos" }).first().click();
    await expect(tree).toBeVisible();
    await shot(page, "TareaArbol", theme);

    // A dialog: the delete confirmation, cancelled (the backlog group starts folded)
    if (!(await row(page, K.backlogPty).isVisible())) await nav(page).getByRole("button", { name: /^Backlog · 2/ }).click();
    await row(page, K.backlogPty).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Eliminar tarea…" }).click();
    const del = page.getByRole("dialog", { name: `¿Eliminar ${K.backlogPty}?` });
    await expect(del).toBeVisible();
    await shot(page, "Dialogo", theme);
    await del.getByRole("button", { name: "Cancelar" }).click();
    await expect(del).toBeHidden();

    // The command palette: empty query, filtered, and a query with no match
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog", { name: "Paleta de comandos" });
    await expect(palette).toBeVisible();
    const input = palette.getByRole("combobox");
    await expect(palette.getByRole("option").first()).toBeVisible();
    await shot(page, "Paleta", theme);

    await input.fill("aju");
    await expect(palette.getByRole("option").first()).toContainText("Ajustes");
    await shot(page, "Paleta-filtrada", theme);

    await input.fill("zzzqxjw");
    await expect(palette.getByRole("option")).toHaveCount(0);
    await shot(page, "Paleta-vacia", theme);
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();
    await ctx.close();
  });
}

// ---------- Sidebar rail (spec 022): the 56 px rail at 1100 px, and the wide default ----------

for (const theme of THEMES) {
  test(`rail (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && !ONLY.some((n) => n === "Rail1100" || n === "Barra1440" || n === "Barra180"), "not in DELILAH_SCREENS_ONLY");
    {
      const { ctx, page } = await open(browser, env, theme, 1100, 760);
      await board(page);
      await shot(page, "Rail1100", theme);
      await ctx.close();
    }
    {
      const { ctx, page } = await open(browser, env, theme);
      await board(page);
      await shot(page, "Barra1440", theme);
      await ctx.close();
    }
    {
      // The narrowest wide sidebar (180 px) with a 120-character title: every row stays on one line.
      const longTitle = "Revisar la migración del servicio de facturación para que los reintentos con backoff exponencial no dupliquen cobros";
      const found = (await call<{ title: string }[]>(env, "GET", "/api/v1/tasks")).some((t) => t.title === longTitle);
      if (!found) await call(env, "POST", "/api/v1/tasks", { key: "", free: true, project: "signal", title: longTitle });
      const { ctx, page } = await open(browser, env, theme);
      await page.evaluate(() => localStorage.setItem("delilah.sidebar-width", "180"));
      await page.reload();
      await expect(nav(page).getByRole("button", { name: /^(Bandeja|Inbox)/ })).toBeVisible();
      await board(page);
      await shot(page, "Barra180", theme);
      await ctx.close();
    }
  });
}

// ---------- Playground: the floors, with demo activity ----------

type DemoSession = { id: string; task: string; kind: string; label: string; live: boolean; state: string | null };

/** The Playground scene. */
async function playgroundScene(page: Page, env: E2eEnv) {
  const real = (await call<DemoSession[]>(env, "GET", "/api/v1/sessions")).filter((s) => s.kind === "claude" && s.live);
  // The fake agents leave few states on a fresh daemon and activity is in memory, so the capture alone
  // sees a routed response: one floor (LIBRE-6) with five demo desks, one per state, and a tool each.
  const base = real.find((s) => s.task === K.running)!;
  const desks: [string, string | null, { kind: string; tool: string; target: string } | null][] = [
    ["Main", "working", { kind: "edit", tool: "Edit", target: "src/pagination.rs" }],
    ["Reviewer", "working", { kind: "read", tool: "Read", target: "docs/plan.md" }],
    ["Tests", "working", { kind: "run", tool: "Bash", target: "cargo test" }],
    ["Docs", "waiting", null],
    ["Spike", "paused", null],
  ];
  const sessions = desks.map(([label, state], i) => ({ ...base, id: i === 0 ? base.id : `demo-session-${i}`, primary: i === 0, label, state }));
  const activity: Record<string, unknown> = {};
  const tokens: Record<string, unknown> = {};
  const now = new Date().toISOString();
  desks.forEach(([, , tool], i) => {
    const id = sessions[i].id;
    if (tool) {
      activity[id] = {
        action: { id: `demo-${i}`, ...tool, background: false, since: now },
        helpers: i === 0 ? [{ id: "demo-helper", role: "researcher", action: { id: "demo-h", kind: "read", tool: "Grep", target: "paginate", background: false, since: now } }] : [],
      };
    }
    tokens[id] = { total: 30_000 + 90_000 * i, input: 20_000 + 60_000 * i, output: 10_000 + 30_000 * i, cache_write: 0, cache_read: 0 };
  });
  await page.route("**/api/v1/sessions", async (route) => {
    const all = (await (await route.fetch()).json()) as DemoSession[];
    await route.fulfill({ json: [...all.filter((s) => s.task !== K.running), ...sessions] });
  });
  await page.route("**/api/v1/activity", (route) => route.fulfill({ json: { sessions: activity, tokens } }));
  await page.reload();
  await nav(page).getByRole("button", { name: /^(Bandeja|Inbox)/ }).waitFor();
  await page.keyboard.press("ControlOrMeta+4");
  // A click on the floor opens the task's Office view (not a tab any more).
  await page.getByTitle(tr("Paginación por cursor en GET /invoices", "Cursor pagination in GET /invoices")).click();
  await expect(page.getByRole("button", { name: /^(Volver a la tarea|Back to the task)/ })).toBeVisible();
  await expect(page.getByText("Edit · src/pagination.rs").first()).toBeVisible();
}

for (const theme of THEMES) {
  test(`Playground (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && !ONLY.includes("Playground"), "not in DELILAH_SCREENS_ONLY");
    test.setTimeout(90_000);
    const { ctx, page } = await open(browser, env, theme);
    await playgroundScene(page, env);
    await shot(page, "Playground", theme);
    await ctx.close();
  });
}

// ---------- spec 027: empty board and lost daemon (routed, the daemon's data stays as it is) ----------

/** Also run without the seed (`--grep`): the board needs a project, or it shows the first run. */
async function someProject(env: E2eEnv) {
  const projects = await call<unknown[]>(env, "GET", "/api/v1/projects");
  if (!projects.length) await call(env, "POST", "/api/v1/projects", { path: env.fixtures.repo, kind: "repo", name: "signal" });
}

for (const theme of THEMES) {
  test(`TableroVacio (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && !ONLY.includes("TableroVacio"), "not in DELILAH_SCREENS_ONLY");
    await someProject(env);
    const { ctx, page } = await open(browser, env, theme);
    await page.route("**/api/v1/tasks", (route) => route.fulfill({ json: [] }));
    await page.reload();
    await nav(page).getByRole("button", { name: /^(Bandeja|Inbox)/ }).waitFor();
    await board(page);
    await expect(page.getByText(tr("Aún no hay tareas", "No tasks yet"))).toBeVisible();
    await shot(page, "TableroVacio", theme);
    await ctx.close();
  });

  test(`SinConexion (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && !ONLY.includes("SinConexion"), "not in DELILAH_SCREENS_ONLY");
    await someProject(env);
    const { ctx, page } = await open(browser, env, theme);
    await board(page);
    await page.route("**/api/**", (route) => route.abort());
    // Any request notices the loss; the Jira view asks for its settings.
    await nav(page).getByRole("button", { name: /^Jira/ }).click();
    await expect(page.getByRole("button", { name: /^(Reintentar ahora|Retry now)$/ })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+1");
    await shot(page, "SinConexion", theme);
    await ctx.close();
  });
}

// ---------- spec 018: the phone app (390×844), paired through the local daemon ----------

/**
 * A paired phone on the Bandeja. The e2e daemon does not serve the built `/m` bundle, so the
 * page is Vite's `/mobile.html` and its same-origin `/api` calls and event socket are forwarded
 * to the daemon (the same way as e2e/mobile.spec.ts).
 */
async function phone(browser: Browser, env: E2eEnv, theme: Theme): Promise<{ ctx: BrowserContext; page: Page }> {
  await call(env, "PUT", "/api/v1/mobile", { enabled: true, tailnet_host: "mac.example.ts.net" });
  const { code } = await call<{ code: string }>(env, "POST", "/api/v1/devices/pairing");
  const ctx = await browser.newContext({
    baseURL: env.ui,
    viewport: { width: 390, height: 844 },
    colorScheme: theme.scheme,
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const res = await fetch(env.api + url.pathname + url.search, {
      method: req.method(),
      headers: req.headers(),
      body: req.postDataBuffer() ? new Uint8Array(req.postDataBuffer()!) : undefined,
    });
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
  });
  await page.routeWebSocket("**/api/**", (ws) => {
    const url = new URL(ws.url());
    const server = new WebSocket(env.api.replace(/^http/, "ws") + url.pathname + url.search, ["delilah.v1"]);
    const queued: (string | Uint8Array)[] = [];
    server.onopen = () => queued.splice(0).forEach((m) => server.send(m as string));
    server.onmessage = (e) => ws.send(typeof e.data === "string" ? e.data : Buffer.from(e.data as ArrayBuffer));
    server.onclose = () => ws.close();
    ws.onMessage((m) => (server.readyState === WebSocket.OPEN ? server.send(m as string) : queued.push(m)));
    ws.onClose(() => server.close());
  });
  await page.goto("/mobile.html");
  await page.getByLabel(tr("Código", "Code")).fill(code);
  await page.getByLabel(tr("Nombre del móvil", "Phone name")).fill("screens");
  await page.getByRole("button", { name: tr("Emparejar", "Pair"), exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${tr("Esperan", "Waiting")}`) })).toBeVisible();
  return { ctx, page };
}

// One pairing per theme: the daemon rate-limits pairing attempts. The inbox is routed for each of the three states.
for (const theme of THEMES) {
  test(`Movil-bandeja (${theme.suffix})`, async ({ browser, env }) => {
    test.skip(ONLY.length > 0 && !ONLY.some((n) => n.startsWith("Movil-bandeja")), "not in DELILAH_SCREENS_ONLY");
    await someProject(env);
    const { ctx, page } = await phone(browser, env, theme);
    try {
      // A permission waiting (the fake agent answers its own on a fresh daemon, so the inbox is routed): arm "Aprobar" without sending it.
      await page.route("**/api/v1/inbox", (route) =>
        route.fulfill({
          json: [{
            id: "permission:LIBRE-5:s1:1", kind: "permission", task: "LIBRE-5", title: tr("Chat: tarjetas de permiso en vivo", "Chat: live permission cards"),
            text: null, since: new Date(Date.now() - 4 * 60_000).toISOString(), session: { id: "s1", label: "Principal", primary: true, live: true },
            permission: { id: "a1", tool: "Bash", summary: "ls -la", suggestion: null, rule: "Bash(ls:*)" },
          }],
        }),
      );
      await page.reload();
      const card = page.locator("article.m-card", { has: page.getByRole("button", { name: tr("Aprobar", "Approve") }) }).first();
      await expect(card).toBeVisible({ timeout: 30_000 });
      // "antes" is the phone before armed answers, where this tap would answer: leave the card as it is.
      if (MODE !== "antes") {
        await card.getByRole("button", { name: tr("Aprobar", "Approve") }).click();
        await expect(card.getByRole("button", { name: tr("Confirmar", "Confirm") })).toBeEnabled();
      }
      await shot(page, "Movil-bandeja", theme);

      await page.unroute("**/api/v1/inbox");
      await page.route("**/api/v1/inbox", (route) => route.fulfill({ json: [] }));
      await page.reload();
      await expect(page.getByText(tr("Nada espera tu respuesta.", "Nothing is waiting for you."))).toBeVisible();
      await shot(page, "Movil-bandeja-vacia", theme);

      await page.unroute("**/api/v1/inbox");
      await page.route("**/api/v1/inbox", (route) => route.fulfill({ status: 500, json: { error: tr("el daemon no pudo leer la bandeja", "the daemon could not read the inbox") } }));
      await page.reload();
      await expect(page.getByText(tr("el daemon no pudo leer la bandeja", "the daemon could not read the inbox"))).toBeVisible();
      if (MODE !== "antes") await expect(page.getByRole("button", { name: tr("Reintentar", "Retry") })).toBeVisible();
      await shot(page, "Movil-bandeja-error", theme);
    } finally {
      await ctx.close();
      await call(env, "PUT", "/api/v1/mobile", { enabled: false, tailnet_host: null }).catch(() => {});
    }
  });
}
