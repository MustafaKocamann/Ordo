// `npm run test:scripts`: dev-stop.mjs's two guards, which process is this checkout's and what a
// failed stop says (OpenCodeReview's M1 and M2, 29 Dec 2026). Nothing here starts or stops a process.
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { exitCode, fromCheckout, stopListener, stopPort, stopTree } from "./dev-stop.mjs";

const ROOT = "C:\\Users\\ayse\\Desktop\\Ordo";
const windows = { windows: true };

describe("fromCheckout on Windows", () => {
  it("matches a process under the checkout's folder, however the path ends", () => {
    for (const commandLine of [
      `"C:\\Program Files\\nodejs\\node.exe" ${ROOT}\\node_modules\\vite\\bin\\vite.js`,
      `"${ROOT}\\.venv\\Scripts\\python.exe" -m uvicorn ordo.main:app`,
      `node ${ROOT} --port 5173`,
      `cmd.exe /c cd ${ROOT}`,
      `node C:/Users/ayse/Desktop/Ordo/scripts/dev.mjs`,
    ]) {
      assert.equal(fromCheckout(commandLine, ROOT, [], windows), true, commandLine);
    }
  });

  it("ignores case, as Windows paths do", () => {
    assert.equal(fromCheckout(`node c:\\users\\AYSE\\desktop\\ordo\\scripts\\dev.mjs`, ROOT, [], windows), true);
  });

  it("leaves a sibling folder whose name starts with the checkout's alone", () => {
    assert.equal(fromCheckout(`node ${ROOT}-yedek\\scripts\\dev.mjs`, ROOT, [], windows), false);
    assert.equal(fromCheckout(`node ${ROOT}2\\node_modules\\vite\\bin\\vite.js`, ROOT, [], windows), false);
  });

  it("leaves a worktree inside the checkout alone", () => {
    const worktree = `${ROOT}\\.claude\\worktrees\\tidy`;
    assert.equal(fromCheckout(`node ${worktree}\\scripts\\dev.mjs`, ROOT, [worktree], windows), false);
    assert.equal(fromCheckout(`node ${ROOT}\\scripts\\dev.mjs`, ROOT, [worktree], windows), true);
  });

  it("run from a worktree, matches the worktree's server and not the main checkout's", () => {
    const worktree = `${ROOT}\\.claude\\worktrees\\tidy`;
    assert.equal(fromCheckout(`node ${worktree}\\scripts\\dev.mjs`, worktree, [ROOT], windows), true);
    assert.equal(fromCheckout(`node ${ROOT}\\scripts\\dev.mjs`, worktree, [ROOT], windows), false);
  });

  it("leaves a path in 8.3 short names alone, never stopping what it can't place", () => {
    // Codex's finding 4: a short spelling of the checkout counts as another's. Node and npm give
    // long paths, and leaving a server running is the safe way to be wrong.
    assert.equal(fromCheckout("node C:\\Users\\AYSE~1\\Desktop\\Ordo\\scripts\\dev.mjs", ROOT, [], windows), false);
  });

  it("leaves a process that doesn't name the checkout alone", () => {
    assert.equal(fromCheckout("python -m http.server 8000", ROOT, [], windows), false);
    assert.equal(fromCheckout("", ROOT, [], windows), false);
  });
});

describe("fromCheckout elsewhere", () => {
  it("matches on a path boundary, with case", () => {
    const root = "/home/ayse/ordo";
    assert.equal(fromCheckout(`node ${root}/scripts/dev.mjs`, root, [], { windows: false }), true);
    assert.equal(fromCheckout(`node ${root}-old/scripts/dev.mjs`, root, [], { windows: false }), false);
    assert.equal(fromCheckout(`node /home/ayse/Ordo/scripts/dev.mjs`, root, [], { windows: false }), false);
  });
});

describe("stopTree", () => {
  it("stops the tree from its top process with taskkill", () => {
    const calls = [];
    const result = stopTree(4242, (command, args) => {
      calls.push([command, ...args]);
      return { status: 0, stdout: "SUCCESS", stderr: "" };
    });
    assert.deepEqual(result, { stopped: true });
    assert.deepEqual(calls, [["taskkill", "/PID", "4242", "/T", "/F"]]);
  });

  it("says why when taskkill fails, and doesn't count it as stopped", () => {
    const result = stopTree(4242, () => ({
      status: 1,
      stdout: "",
      stderr: "ERROR: The process with PID 4242 could not be terminated.\r\nReason: Access is denied.\r\n",
    }));
    assert.equal(result.stopped, false);
    assert.match(result.reason, /Access is denied/);
  });

  it("says why when taskkill can't be started", () => {
    const result = stopTree(4242, () => ({ status: null, stdout: null, stderr: null, error: new Error("spawn taskkill ENOENT") }));
    assert.deepEqual(result, { stopped: false, reason: "spawn taskkill ENOENT" });
  });
});

describe("stopListener", () => {
  it("sends the listener SIGTERM", () => {
    const sent = [];
    assert.deepEqual(
      stopListener(77, (pid, signal) => sent.push([pid, signal])),
      { stopped: true },
    );
    assert.deepEqual(sent, [[77, "SIGTERM"]]);
  });

  it("reports a kill the system refuses instead of throwing", () => {
    const refused = Object.assign(new Error("kill EPERM"), { code: "EPERM" });
    const result = stopListener(77, () => {
      throw refused;
    });
    assert.deepEqual(result, { stopped: false, reason: "EPERM" });
  });
});

// Codex's finding 3 (29 Dec 2026): what a port's stops add up to, and the run's exit status.
describe("stopPort", () => {
  const quiet = () => {
    mock.method(console, "log", () => {});
    return mock.method(console, "error", () => {});
  };

  it("counts a failed stop as failed, with its reason on stderr, and not as stopped", (t) => {
    t.after(() => mock.restoreAll());
    const errors = quiet();
    const tally = stopPort(8000, [12], {
      owned: () => true,
      stop: () => ({ stopped: false, reason: "Access is denied." }),
      label: (id) => `PID ${id} (node.exe)`,
    });
    assert.deepEqual(tally, { stopped: 0, failed: 1 });
    assert.match(errors.mock.calls[0].arguments[0], /port 8000: couldn't stop PID 12 \(node\.exe\): Access is denied\./);
    assert.equal(exitCode(tally), 1);
  });

  it("stops only the listeners this checkout owns", (t) => {
    t.after(() => mock.restoreAll());
    quiet();
    const asked = [];
    const tally = stopPort(5173, [12, 13], {
      owned: (id) => id === 13,
      stop: (id) => (asked.push(id), { stopped: true }),
      label: (id) => `PID ${id}`,
    });
    assert.deepEqual(asked, [13]);
    assert.deepEqual(tally, { stopped: 1, failed: 0 });
    assert.equal(exitCode(tally), 0);
  });

  it("says a port is free, and a run that stopped nothing exits 0", (t) => {
    t.after(() => mock.restoreAll());
    const logs = mock.method(console, "log", () => {});
    const tally = stopPort(8000, [], { owned: () => true, stop: () => ({ stopped: true }), label: String });
    assert.deepEqual(tally, { stopped: 0, failed: 0 });
    assert.equal(exitCode(tally), 0);
    assert.deepEqual(
      logs.mock.calls.map((call) => call.arguments[0]),
      ["port 8000: free", "No Ordo dev server was running."],
    );
  });

  it("exits 1 when any stop failed, though another stopped", () => {
    assert.equal(exitCode({ stopped: 1, failed: 1 }), 1);
  });
});
