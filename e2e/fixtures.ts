// Shared test pieces: the console-error check every test runs with, reseed(), signing in,
// choosing a theme from the account menu, and the browser clock set to the same "today" as the server.
import { test as base, expect, type Page } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AUTH_FILE, guardTestDb, ROOT } from "./global-setup";

export { expect };
export const TODAY = process.env.ORDO_TODAY ?? "2026-11-18";
export const API = `http://127.0.0.1:8001/api`;
/** The local accounts' password (see docs/specs/accounts.md, Local mode). */
export const LOCAL_PASSWORD = "ordo-local";

type SavedState = { origins: { localStorage: { name: string; value: string }[] }[] };

/** Ayşe's token, from the session auth.setup.ts saved, for the API calls a test makes itself. */
export function authHeaders(): Record<string, string> {
  const state = JSON.parse(readFileSync(AUTH_FILE, "utf8")) as SavedState;
  const session = state.origins.flatMap((o) => o.localStorage).find((item) => item.name === "ordo.session");
  if (!session) throw new Error(`No session in ${AUTH_FILE}; auth.setup.ts runs first.`);
  return { Authorization: `Bearer ${(JSON.parse(session.value) as { access_token: string }).access_token}` };
}

/** Signs in through the sign-in screen, which must be showing. */
export async function signIn(page: Page, email: string, password = LOCAL_PASSWORD) {
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Ordo" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/**
 * Signs the page out and in again as Lale, who is in no company after a reseed: every address
 * then shows the setup screen. The sign-in screen's words are in the page's language.
 */
export async function signInAsLale(page: Page, words = { email: "Email", password: "Password", button: "Sign in" }) {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("ordo.session"));
  await page.reload();
  await page.getByLabel(words.email).fill("lale@ordo.local");
  await page.getByLabel(words.password).fill(LOCAL_PASSWORD);
  await page.getByRole("button", { name: words.button, exact: true }).click();
}

/**
 * Opens the account menu and picks a theme by its name in the page's language. The menu stays
 * open after a choice, so Esc closes it, and focus goes back to the button.
 */
export async function chooseTheme(page: Page, theme: string, menuName = "Account menu") {
  const button = page.getByRole("button", { name: menuName });
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitemradio", { name: theme }).click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: theme })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
}

type Fixtures = {
  /** Set to true in a test that stops the backend on purpose: the browser's own failed-request messages for /api are then allowed. */
  allowApiNetworkErrors: boolean;
  /**
   * The statuses a test gets on purpose beyond 401, 404, 409 and 422: a 403 from /api (a member
   * removed from their company, a stage change), or Copilot's 429, 502 or 503. Anywhere else they
   * fail the test, as an unexpected one is a bug (REVIEW.md, companies' M3, Copilot's M9).
   */
  expectedApiErrors: number[];
};

export const test = base.extend<Fixtures>({
  allowApiNetworkErrors: [false, { option: true }],
  expectedApiErrors: [[], { option: true }],
  // The test's own API calls go as Ayşe, as the browser's do.
  request: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ extraHTTPHeaders: authHeaders() });
    await use(request);
    await request.dispose();
  },
  page: async ({ page, allowApiNetworkErrors, expectedApiErrors }, use) => {
    const errors: string[] = [];
    // Chrome prints its own "Failed to load resource" line for every 4xx response. For API
    // responses the screen handles on purpose (401, 404, 409, 422) that line is not Ordo's
    // error. A 403, and Copilot's 429, 502 and 503, only where a test expects them.
    const handled = new Set<string>();
    page.on("response", (res) => {
      const url = res.url();
      const code = res.status();
      if (url.includes("/api/") && [401, 404, 409, 422].includes(code)) handled.add(url);
      if (url.includes("/api/") && code === 403 && expectedApiErrors.includes(403)) handled.add(url);
      // Copilot shows the model's limit and outages in its panel, with Try again.
      if (url.includes("/api/copilot/") && [429, 502, 503].includes(code) && expectedApiErrors.includes(code))
        handled.add(url);
    });
    page.on("console", (msg) => {
      const text = msg.text();
      // React Router keeps one blocker; a second one warns and the first stops guarding (three
      // ui-check walks found it before this did: billing's skip link, multi-user's I2, the address's U1).
      if (msg.type() === "warning" && text.includes("only supports one blocker")) {
        errors.push(`console.warn: ${text} (${msg.location()?.url ?? ""})`);
        return;
      }
      if (msg.type() !== "error") return;
      const url = msg.location()?.url ?? "";
      if (/^Failed to load resource/.test(text)) {
        if (handled.has(url)) return;
        if (allowApiNetworkErrors && url.includes("/api/")) return;
      }
      errors.push(`console.error: ${text} (${url})`);
    });
    page.on("pageerror", (err) => errors.push(`uncaught: ${err.message}`));
    page.on("response", (res) => {
      const url = res.url();
      if (res.status() >= 400 && !url.includes("/api/")) errors.push(`failed file: ${res.status()} ${url}`);
    });

    // The browser's "now" is today's date at the current time of day, so it never runs ahead of the server.
    const time = new Date().toTimeString().slice(0, 8);
    await page.clock.setFixedTime(new Date(`${TODAY}T${time}`));

    await use(page);
    expect(errors, "the browser console must stay free of errors").toEqual([]);
  },
});

/** Put the sample data back in the test database. The path is passed explicitly and checked. */
export function reseed() {
  const db = process.env.ORDO_DB_PATH!;
  guardTestDb(db);
  execFileSync("uv", ["run", "python", "-m", "ordo.seed"], {
    cwd: ROOT,
    env: { ...process.env, ORDO_ENV: "test", ORDO_DB_PATH: db, ORDO_TODAY: TODAY },
    stdio: "pipe",
  });
}

/** A database next to the shared test database, for tests that run their own backend. */
export function spareDbPath(label: string) {
  const path = join(dirname(process.env.ORDO_DB_PATH!), `ordo-test-${label}-${Date.now()}.db`);
  guardTestDb(path);
  return path;
}

/** Starts a separate backend on its own port and database. stop() kills the whole process tree. */
export async function startBackend(port: number, dbPath: string, waitForHealth = true) {
  guardTestDb(dbPath);
  const child = spawn("uv", ["run", "uvicorn", "ordo.main:app", "--host", "127.0.0.1", "--port", String(port)], {
    cwd: ROOT,
    env: { ...process.env, ORDO_ENV: "test", ORDO_DB_PATH: dbPath, ORDO_TODAY: TODAY },
    stdio: "ignore",
  });
  const stop = () =>
    new Promise<void>((done) => {
      if (child.exitCode !== null) return done();
      child.once("exit", () => done());
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else child.kill("SIGKILL");
    });
  if (waitForHealth) {
    const until = Date.now() + 30_000;
    for (;;) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) break;
      } catch {
        // not up yet
      }
      if (Date.now() > until) {
        await stop();
        throw new Error(`Backend on port ${port} didn't start`);
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  return { stop, url: `http://127.0.0.1:${port}/api` };
}

/** A unique name so tests never collide with each other's records. */
export function unique(prefix: string) {
  return `${prefix} ${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 1000)}`;
}

export async function apiPost<T>(page: Page, path: string, body: unknown): Promise<T> {
  const res = await page.request.post(`${API}${path}`, { data: body, headers: authHeaders() });
  expect(res.ok(), `${path}: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}
