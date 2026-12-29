// `npm run dev:stop`: stops the Ordo dev server on ports 8000 and 5173, with every process
// under it. On Windows, stopping `npm run dev` or `dev:local` from outside its terminal kills
// only the top process, and uvicorn and Vite go on holding their ports with no parent (19 Dec,
// three times on 29 Dec 2026); taskkill can't walk a tree down from a process that's gone.
// So this starts from the process listening on each port, checks its command line runs from
// this checkout, climbs to the highest live ancestor that is still part of the server (uv,
// uvicorn, Python, Node, and cmd shells running a command, never a terminal window), and
// stops that tree. A port held by anything else
// is named and left alone.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORTS = [8000, 5173];
const SERVER_PARTS = new Set(["uv.exe", "uvicorn.exe", "python.exe", "node.exe", "cmd.exe"]);

function powershell(command) {
  const run = spawnSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" });
  return run.stdout?.trim() ?? "";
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

function stopWindows() {
  const table = processes();
  const mine = own(table);
  const fromHere = (id) => table.get(id)?.commandLine.toLowerCase().includes(root.toLowerCase());
  let stopped = 0;
  for (const port of PORTS) {
    const id = listener(port);
    if (!id) {
      console.log(`port ${port}: free`);
      continue;
    }
    if (!fromHere(id)) {
      console.log(`port ${port}: held by PID ${id}, which isn't this checkout's Ordo, so it was left alone`);
      continue;
    }
    const head = top(id, table, mine);
    spawnSync("taskkill", ["/PID", String(head), "/T", "/F"], { encoding: "utf8" });
    console.log(`port ${port}: stopped PID ${head} (${table.get(head).name}) and everything under it`);
    stopped += 1;
  }
  return stopped;
}

function stopPosix() {
  let stopped = 0;
  for (const port of PORTS) {
    const ids = spawnSync("lsof", ["-t", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" })
      .stdout.split("\n")
      .filter(Boolean)
      .map(Number);
    if (ids.length === 0) console.log(`port ${port}: free`);
    for (const id of ids) {
      const commandLine = spawnSync("ps", ["-o", "command=", "-p", String(id)], { encoding: "utf8" }).stdout;
      if (!commandLine.includes(root)) {
        console.log(`port ${port}: held by PID ${id}, which isn't this checkout's Ordo, so it was left alone`);
        continue;
      }
      process.kill(id, "SIGTERM");
      console.log(`port ${port}: stopped PID ${id}`);
      stopped += 1;
    }
  }
  return stopped;
}

const stopped = process.platform === "win32" ? stopWindows() : stopPosix();
if (stopped === 0) console.log("No Ordo dev server was running.");
