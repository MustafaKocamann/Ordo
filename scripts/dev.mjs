// One command to start Ordo: installs packages on a fresh clone, loads .env (or, with --local,
// leaves the Supabase settings out and keeps only Copilot's from .env), then runs the backend on port 8000 and the frontend on
// port 5173, and opens the browser.
// If a port is taken, nothing starts, and the message names the process holding it: on Windows a
// server stopped from outside its terminal can leave its backend running (19 and 29 Dec 2026).
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const local = process.argv.includes("--local");
const REQUIRED_SETTINGS = ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
// Copilot's settings, the only ones local mode takes from .env. Without them Copilot is off.
const COPILOT_SETTINGS = ["OPENROUTER_API_KEY", "OPENROUTER_MODEL"];
const envFile = join(root, ".env");

if (!existsSync(join(root, "node_modules"))) {
  console.log("Ordo: installing packages (first run only, needs internet)...");
  const install = spawnSync("npm", ["install"], { cwd: root, stdio: "inherit", shell: true });
  if (install.status !== 0) process.exit(install.status ?? 1);
}

if (local) {
  // Local mode: SQLite in data/ and the local accounts, never the shared database. Every
  // SUPABASE_* setting goes, not just today's two; names are matched in any case, as on Windows.
  process.env.ORDO_LOCAL = "1";
  for (const name of Object.keys(process.env)) {
    const upper = name.toUpperCase();
    if (upper === "DATABASE_URL" || upper.startsWith("SUPABASE_")) delete process.env[name];
  }
  if (existsSync(envFile)) {
    const fromFile = parseEnv(readFileSync(envFile, "utf8"));
    for (const name of COPILOT_SETTINGS) if (fromFile[name]) process.env[name] = fromFile[name];
  }
} else {
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (REQUIRED_SETTINGS.some((name) => !process.env[name]?.trim())) {
    console.error(
      "Ordo: set DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env, or run npm run dev:local.",
    );
    process.exit(1);
  }
}

/** Whether something already listens on the port, as uvicorn and Vite would find it. */
const taken = (port) =>
  new Promise((done) => {
    const probe = createServer()
      .once("error", () => done(true))
      .once("listening", () => probe.close(() => done(false)))
      .listen(port, "127.0.0.1");
  });

/** The process holding the port, as "PID 1234: its command line", where the system says. */
function holder(port) {
  const ask =
    process.platform === "win32"
      ? spawnSync(
          "powershell",
          [
            "-NoProfile",
            "-Command",
            `$id = (Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess; if ($id) { "PID $id" + ": " + (Get-CimInstance Win32_Process -Filter "ProcessId=$id").CommandLine }`,
          ],
          { encoding: "utf8" },
        )
      : spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" });
  return ask.stdout?.trim() || "a process the system didn't name";
}

const busy = [];
for (const port of [8000, 5173]) if (await taken(port)) busy.push(`port ${port}: ${holder(port)}`);
if (busy.length > 0) {
  console.error(`Ordo: a port is already in use, so nothing was started.\n  ${busy.join("\n  ")}`);
  console.error("If it's an Ordo server left running, stop that process (Task Manager, or Stop-Process -Id <PID>).");
  process.exit(1);
}

const { default: concurrently } = await import("concurrently");
const { result } = concurrently(
  [
    { name: "api", command: "uv run uvicorn ordo.main:app --host 127.0.0.1 --port 8000", prefixColor: "cyan" },
    { name: "web", command: "npm run dev --workspace frontend -- --open", prefixColor: "green" },
  ],
  { cwd: root, killOthersOn: ["failure", "success"] },
);
result.then(
  () => process.exit(0),
  () => process.exit(1),
);
