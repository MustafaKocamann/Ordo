import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ViteUserConfig as UserConfig } from "vitest/config";

// The e2e tests run their own copy on other ports, so both ports come from the environment.
const apiPort = process.env.ORDO_API_PORT ?? "8000";
const webPort = Number(process.env.ORDO_WEB_PORT ?? 5173);

// Started from Git Bash (/c/...), Node sees the folder as c:\..., and v8 then counts every file twice,
// once at 0%: coverage reads about 42% though every test passes (26 Nov and 22 Dec 2026).
function refuseLowercaseDrive(mode: string) {
  if (mode !== "test" || process.platform !== "win32" || !/^[a-z]:/.test(process.cwd())) return;
  throw new Error(
    `The tests started in ${process.cwd()}, with a lowercase drive letter (Git Bash's /c/...), where coverage counts every file twice. Run them from a C:\\ path, in PowerShell or cmd.`,
  );
}

const config = {
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
    fs: { allow: [".."] },
  },
  // The PDF library is imported only when a quote or invoice opens. Bundling it at the start
  // keeps the dev server from stopping then to bundle it and reload the page.
  optimizeDeps: { include: ["@react-pdf/renderer"] },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    // A unit test should take under a second. One that takes longer is listed in yellow with its
    // time; only one past five seconds fails, as a hang rather than a slow machine.
    slowTestThreshold: 1_000,
    testTimeout: 5_000,
    // Each test file loads jsdom and the app's packages in its own process. With a worker per
    // core those loads crowd out the running tests and whole-app tests go over the limit; three
    // workers finish the suite about as fast.
    maxWorkers: 3,
    minWorkers: 1,
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // main.tsx only loads the fonts and styles and mounts the app; routes.tsx holds the screens.
      exclude: [
        "src/main.tsx",
        "src/test-setup.ts",
        "src/crm/testing.tsx",
        "src/billing/testing.tsx",
        "src/copilot/testing.tsx",
        "src/**/*.test.{ts,tsx}",
      ],
      reporter: ["text-summary"],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
} satisfies UserConfig;

export default defineConfig(({ mode }) => {
  refuseLowercaseDrive(mode);
  return config;
});
