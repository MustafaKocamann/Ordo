// Remakes the Linux light-mode baselines (e2e/__screenshots__/light-unchanged.spec.ts/linux/) in
// Playwright's Docker image, the Chromium CI has. Docker Desktop must be running.
// It uses the last commit, sent with `git archive`, so only committed files go into the
// container: no .env, no data/. Commit first, then run `npm run baselines:linux`.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "e2e", "__screenshots__", "light-unchanged.spec.ts", "linux");
const { version } = JSON.parse(readFileSync(join(root, "node_modules", "@playwright", "test", "package.json"), "utf8"));
const image = `mcr.microsoft.com/playwright:v${version}-noble`;

if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) {
  console.error("Ordo: Docker isn't running. Start Docker Desktop, then run this again.");
  process.exit(1);
}

// In the container: install, then run the screenshots twice at most. The first run in a fresh
// container warms Vite's dependency cache and can time out; the second runs warm.
const inside = `set -e
mkdir -p /work && cd /work && tar -x
git init -q .
LEFTHOOK=0 npm ci --no-audit --no-fund > /out/npm.log 2>&1
curl -LsSf https://astral.sh/uv/install.sh | sh > /out/uv-install.log 2>&1
export PATH="$HOME/.local/bin:$PATH"
uv sync > /out/uv.log 2>&1
ok=0
for n in 1 2; do
  if CI=1 npx playwright test --config e2e/playwright.config.ts light-unchanged --update-snapshots > /out/run$n.log 2>&1; then ok=1; break; fi
done
cp -r e2e/__screenshots__/light-unchanged.spec.ts/linux /out/linux
[ "$ok" = 1 ]
`;

const out = mkdtempSync(join(tmpdir(), "ordo-linux-baselines-"));
console.log(`Ordo: making the Linux baselines in ${image} (about ten minutes); logs in ${out}`);
const archive = spawn("git", ["archive", "HEAD"], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
const docker = spawn("docker", ["run", "--rm", "-i", "--ipc=host", "-v", `${out}:/out`, image, "bash", "-c", inside], {
  stdio: ["pipe", "inherit", "inherit"],
});
archive.stdout.pipe(docker.stdin);
docker.on("exit", (code) => {
  if (code !== 0 || !existsSync(join(out, "linux"))) {
    console.error(`Ordo: the run failed; see the logs in ${out}. The baselines are unchanged.`);
    process.exit(1);
  }
  rmSync(target, { recursive: true, force: true });
  cpSync(join(out, "linux"), target, { recursive: true });
  console.log("Ordo: Linux baselines remade. Look at every changed image before you commit them.");
});
