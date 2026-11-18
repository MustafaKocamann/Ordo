// One command to start Ordo: installs packages on a fresh clone, then runs the backend
// on port 8000 and the frontend on port 5173, and opens the browser.
// If a port is taken, uvicorn and Vite (strictPort) stop with a message naming it.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

if (!existsSync(join(root, "node_modules"))) {
  console.log("Ordo: installing packages (first run only, needs internet)...");
  const install = spawnSync("npm", ["install"], { cwd: root, stdio: "inherit", shell: true });
  if (install.status !== 0) process.exit(install.status ?? 1);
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
