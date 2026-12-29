// `npm run dev:stop`: stops the Ordo dev server on ports 8000 and 5173, with every process
// under it. On Windows, stopping `npm run dev` or `dev:local` from outside its terminal kills
// only the top process, and uvicorn and Vite go on holding their ports with no parent (19 Dec,
// three times on 29 Dec 2026); taskkill can't walk a tree down from a process that's gone.
// So this starts from the process listening on each port, checks its command line runs from
// this checkout, climbs to the highest live ancestor that is still part of the server (uv,
// uvicorn, Python, Node, and cmd shells running a command, never a terminal window), and
// stops that tree. A port held by anything else is named and left alone; a stop that fails is
// named with its reason, and the run exits with 1.
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORTS = [8000, 5173];
const SERVER_PARTS = new Set(["uv.exe", "uvicorn.exe", "python.exe", "node.exe", "cmd.exe"]);
const ON_WINDOWS = process.platform === "win32";

function pathForm(text, windows) {
  return windows ? text.replaceAll("/", "\\").toLowerCase() : text;
}

/** Whether `commandLine` names `folder` as a whole folder: `Ordo\`, `Ordo"` or `Ordo` at the end, never `Ordo-yedek`. */
function names(commandLine, folder, windows) {
  const line = pathForm(commandLine, windows);
  const path = pathForm(folder, windows).replace(/[\\/]+$/, "");
  for (let at = line.indexOf(path); at >= 0; at = line.indexOf(path, at + 1)) {
    const next = line[at + path.length];
    if (next === undefined || /[\\/"'\s]/.test(next)) return true;
  }
  return false;
}

/**
 * Whether a process runs from the checkout at `root` (OpenCodeReview's M1, 29 Dec 2026): its
 * command line names that folder, and no other worktree of the repository (`others`) names it
 * more closely, so a worktree inside the checkout, or the checkout around a worktree, is another's.
 */
export function fromCheckout(commandLine, root, others = [], { windows = ON_WINDOWS } = {}) {
  const owner = [root, ...others]
    .filter((folder) => names(commandLine, folder, windows))
    .sort((a, b) => b.length - a.length)[0];
  return owner === root;
}

/** Stops `pid` and every process under it; a failure gives taskkill's reason (OpenCodeReview's M2). */
export function stopTree(pid, run = spawnSync) {
  const result = run("taskkill", ["/PID", String(pid), "/T", "/F"], { encoding: "utf8" });
  if (result.status === 0) return { stopped: true };
  const said = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
  return { stopped: false, reason: said || result.error?.message || `taskkill exited with ${result.status}` };
}

/** Sends the listener SIGTERM; a refusal (`EPERM`) or a process already gone (`ESRCH`) is reported, not thrown. */
export function stopListener(pid, kill = (id, signal) => process.kill(id, signal)) {
  try {
    kill(pid, "SIGTERM");
    return { stopped: true };
  } catch (error) {
    return { stopped: false, reason: error.code ?? error.message };
  }
}

function powershell(command) {
  const run = spawnSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" });
  return run.stdout?.trim() ?? "";
}

/** The repository's other worktrees, which are never this checkout's. */
function otherWorktrees() {
  const run = spawnSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" });
  return (run.stdout ?? "")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("worktree "))
    .map((line) => resolve(line.slice("worktree ".length)))
    .filter((folder) => pathForm(folder, ON_WINDOWS) !== pathForm(resolve(root), ON_WINDOWS));
}

/** Every process as id -> { name, parent, commandLine }, from one call. */
function processes() {
  const json = powershell(
    "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress",
  );
  const table = new Map();
  for (const row of JSON.parse(json || "[]")) {
    table.set(row.ProcessId, { name: (row.Name ?? "").toLowerCase(), parent: row.ParentProcessId, commandLine: row.CommandLine ?? "" });
  }
  return table;
}

function listener(port) {
  const id = powershell(
    `(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`,
  );
  return id ? Number(id) : undefined;
}

/** This process and its ancestors, which must never be stopped. */
function own(table) {
  const mine = new Set();
  for (let id = process.pid; id && table.has(id) && !mine.has(id); id = table.get(id).parent) mine.add(id);
  return mine;
}

/** A process the server started: a cmd.exe only when it runs a command (`/c`), so a terminal
 * window someone typed `npm run dev` into is never stopped with the server. */
function isServerPart(entry) {
  if (!SERVER_PARTS.has(entry.name)) return false;
  return entry.name !== "cmd.exe" || /\s\/c\s/i.test(entry.commandLine);
}

function top(id, table, mine) {
  let current = id;
  for (;;) {
    const parentId = table.get(current).parent;
    const parent = table.get(parentId);
    if (!parent || mine.has(parentId) || !isServerPart(parent)) return current;
    current = parentId;
  }
}

function leftAlone(port, id) {
  console.log(`port ${port}: held by PID ${id}, which isn't this checkout's Ordo, so it was left alone`);
}

/**
 * Stops each listener on `port` that this checkout `owned`, and adds up what came of it: a stop
 * that fails is printed with its reason and counted as failed (OpenCodeReview's M2, Codex's 3).
 * `tree` says the stop took the processes under it too.
 */
export function stopPort(port, ids, { owned, stop, label, tree = false }) {
  const tally = { stopped: 0, failed: 0 };
  if (ids.length === 0) console.log(`port ${port}: free`);
  for (const id of ids) {
    if (!owned(id)) {
      leftAlone(port, id);
      continue;
    }
    const result = stop(id);
    if (result.stopped) {
      console.log(`port ${port}: stopped ${label(id)}${tree ? " and everything under it" : ""}`);
      tally.stopped += 1;
    } else {
      console.error(`port ${port}: couldn't stop ${label(id)}: ${result.reason}`);
      tally.failed += 1;
    }
  }
  return tally;
}

/** The run's exit status: 1 when any stop failed. */
export function exitCode({ stopped, failed }) {
  if (stopped === 0 && failed === 0) console.log("No Ordo dev server was running.");
  return failed > 0 ? 1 : 0;
}

function add(a, b) {
  return { stopped: a.stopped + b.stopped, failed: a.failed + b.failed };
}

function stopWindows(others) {
  const table = processes();
  const mine = own(table);
  const head = (id) => top(id, table, mine);
  return PORTS.map((port) => {
    const id = listener(port);
    return stopPort(port, id ? [id] : [], {
      owned: (pid) => fromCheckout(table.get(pid)?.commandLine ?? "", root, others),
      stop: (pid) => stopTree(head(pid)),
      label: (pid) => `PID ${head(pid)} (${table.get(head(pid)).name})`,
      tree: true,
    });
  }).reduce(add, { stopped: 0, failed: 0 });
}

function stopPosix(others) {
  const commandLine = (pid) => spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout ?? "";
  return PORTS.map((port) => {
    const ids = (spawnSync("lsof", ["-t", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" }).stdout ?? "")
      .split("\n")
      .filter(Boolean)
      .map(Number);
    return stopPort(port, ids, {
      owned: (pid) => fromCheckout(commandLine(pid), root, others),
      stop: (pid) => stopListener(pid),
      label: (pid) => `PID ${pid}`,
    });
  }).reduce(add, { stopped: 0, failed: 0 });
}

function main() {
  const others = otherWorktrees();
  process.exitCode = exitCode(ON_WINDOWS ? stopWindows(others) : stopPosix(others));
}

// Run as `node scripts/dev-stop.mjs`, not when the tests import it.
if (process.argv[1] && pathForm(resolve(process.argv[1]), ON_WINDOWS) === pathForm(fileURLToPath(import.meta.url), ON_WINDOWS)) main();
