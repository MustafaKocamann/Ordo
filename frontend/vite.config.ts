import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The e2e tests run their own copy on other ports, so both ports come from the environment.
const apiPort = process.env.ORDO_API_PORT ?? "8000";
const webPort = Number(process.env.ORDO_WEB_PORT ?? 5173);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
    fs: { allow: [".."] },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    // Every unit test takes under a second; a slower one fails here instead of passing slowly.
    testTimeout: 1_000,
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // main.tsx only loads the fonts and styles and mounts the app; routes.tsx holds the screens.
      exclude: [
        "src/main.tsx",
        "src/test-setup.ts",
        "src/crm/testing.tsx",
        "src/**/*.test.{ts,tsx}",
      ],
      reporter: ["text-summary"],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
});
