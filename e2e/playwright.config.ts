import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUTH_FILE, guardTestDb, ROOT } from "./global-setup";

export const TODAY = "2026-11-18";
export const API_PORT = 8001;
export const WEB_PORT = 5174;
export const FAKE_OPENROUTER_PORT = 8002;

// Set once in the main process; workers inherit it, so everyone uses the same file.
process.env.ORDO_DB_PATH ??= join(tmpdir(), "ordo-e2e", `ordo-test-e2e-${Date.now()}.db`);
process.env.ORDO_ENV = "test";
process.env.ORDO_TODAY = TODAY;
guardTestDb(process.env.ORDO_DB_PATH);
// Test mode ignores these, and the servers never get them: the run can't reach Supabase.
for (const name of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]) delete process.env[name];
// Nor the real model: the developer's OpenRouter settings are dropped, and the backend gets the
// fake's address and key instead (test mode refuses any host but this machine).
for (const name of ["OPENROUTER_API_KEY", "OPENROUTER_MODEL", "OPENROUTER_BASE_URL"]) delete process.env[name];

// On CI: Playwright's own Chromium, and an HTML report to upload when the run fails.
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: ".",
  // The setup signs Ayşe in through the screen once; every spec starts with that session.
  projects: [
    { name: "setup", testMatch: "auth.setup.ts" },
    { name: "app", testMatch: "*.spec.ts", dependencies: ["setup"], use: { storageState: AUTH_FILE } },
  ],
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  // Screenshots differ between Chrome on Windows and Chromium on Linux (CI), so each platform
  // keeps its own baselines. A low threshold, so a token that is only slightly off still shows.
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFileName}/{platform}/{arg}{ext}",
  expect: {
    timeout: 7_000,
    toHaveScreenshot: { threshold: 0.02, maxDiffPixels: 0, animations: "disabled", caret: "hide" },
  },
  reporter: CI
    ? [["list"], ["html", { open: "never", outputFolder: join(ROOT, "playwright-report") }]]
    : [["list"]],
  globalSetup: "./global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    channel: CI ? undefined : "chrome",
    locale: "en-US",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node e2e/fake-openrouter.ts",
      url: `http://127.0.0.1:${FAKE_OPENROUTER_PORT}/health`,
      cwd: ROOT,
      env: { FAKE_OPENROUTER_PORT: String(FAKE_OPENROUTER_PORT) },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `uv run uvicorn ordo.main:app --host 127.0.0.1 --port ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      cwd: ROOT,
      env: { OPENROUTER_API_KEY: "e2e-fake-key", OPENROUTER_BASE_URL: `http://127.0.0.1:${FAKE_OPENROUTER_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "npm run dev --workspace frontend",
      url: `http://127.0.0.1:${WEB_PORT}`,
      cwd: ROOT,
      env: { ORDO_API_PORT: String(API_PORT), ORDO_WEB_PORT: String(WEB_PORT) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
