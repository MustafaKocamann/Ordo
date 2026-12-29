// Every Windows light-mode baseline has a Linux one at least as new. Nothing on CI compares the
// Linux set, so it fell behind four times (docs/REVIEW.md, Known traps) while the rule and
// `npm run baselines:linux` were in place. A Linux shot is behind when the last commit that
// changed its Windows shot isn't the last Linux commit or one of its ancestors. A Linux shot
// changed in the working tree or the index counts as new, so the commit that brings it passes.
// Only a Windows shot that's committed is checked, so the commit that brings a new one passes too.
// CI checks out the whole history (ci.yml), so `git log` sees every commit there too.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const DIR = "e2e/__screenshots__/light-unchanged.spec.ts";

// A Windows change that needs no Linux one (Windows' own fonts, say): the shot and that commit.
// A later Windows change to the shot is checked again.
const SAME_ON_LINUX = {};

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const shots = (platform) =>
  existsSync(`${DIR}/${platform}`)
    ? readdirSync(`${DIR}/${platform}`).filter((f) => f.endsWith(".png"))
    : [];
// Each shot's last commit, from one `git log`, newest first. `--diff-merges=c` lists what a merge
// changed itself, such as a conflict on a shot settled with a new one.
const last = new Map();
let commit = "";
for (const line of git("log", "--format=#%H", "--name-only", "--diff-merges=c", "--", DIR).split("\n")) {
  if (line.startsWith("#")) commit = line.slice(1);
  else if (line && !last.has(line)) last.set(line, commit);
}
const lastChange = (path) => last.get(path);
const isAncestor = (older, newer) => {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", older, newer]);
    return true;
  } catch {
    return false;
  }
};

const committed = new Set(
  git("ls-tree", "--name-only", "HEAD", `${DIR}/win32/`)
    .split("\n")
    .map((path) => path.split("/").at(-1)),
);
const onDisk = shots("win32");
const windows = onDisk.filter((shot) => committed.has(shot));
const linux = new Set(shots("linux"));
const changedHere = new Set(
  git("status", "--porcelain", "--", `${DIR}/linux`)
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3).split("/").at(-1)),
);

const problems = [];
for (const shot of windows) {
  if (!linux.has(shot)) {
    problems.push(`${shot}: no Linux shot`);
    continue;
  }
  if (changedHere.has(shot)) continue;
  const win = lastChange(`${DIR}/win32/${shot}`);
  const lin = lastChange(`${DIR}/linux/${shot}`);
  if (!win || !lin || SAME_ON_LINUX[shot] === win) continue;
  if (!isAncestor(win, lin))
    problems.push(
      `${shot}: Windows changed in ${win.slice(0, 7)}, Linux last in ${lin.slice(0, 7)}`,
    );
}
for (const shot of linux)
  if (!onDisk.includes(shot)) problems.push(`${shot}: no Windows shot`);

if (problems.length > 0) {
  console.error(`The Linux light-mode baselines are behind:\n  ${problems.join("\n  ")}`);
  console.error(
    "Commit the Windows set, start Docker Desktop and run `npm run baselines:linux`, then commit the Linux set (docs/specs/testing.md).\n" +
      "If the Linux run leaves a shot unchanged (a Windows-only change), name the shot and its Windows commit in SAME_ON_LINUX in scripts/check-linux-baselines.mjs.",
  );
  process.exit(1);
}
