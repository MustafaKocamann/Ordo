// Claude Code Stop hook: runs `npm run check:quick` when the agent finishes a turn.
// On the first failure it blocks the stop, so the agent gets the errors and fixes them.
// When the agent stops again after that block (stop_hook_active), it is let through,
// and any remaining failure is shown to the user as a warning. This prevents an endless loop.
// A turn that changed nothing since the last pass is let through without running the checks:
// the fingerprint is HEAD, every change against it and every untracked file's content. Only a
// pass is remembered, so a failure always runs again.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

function fingerprint() {
  try {
    const git = (...args) =>
      execFileSync("git", args, { cwd: projectDir, maxBuffer: 256 * 1024 * 1024 });
    const hash = createHash("sha256");
    hash.update(git("rev-parse", "HEAD"));
    hash.update(git("diff", "HEAD", "--binary"));
    for (const file of git("ls-files", "-o", "--exclude-standard", "-z").toString().split("\0"))
      if (file) hash.update(file).update(readFileSync(join(projectDir, file)));
    return {
      value: hash.digest("hex"),
      file: join(projectDir, git("rev-parse", "--git-path", "ordo-check-quick-pass").toString().trim()),
    };
  } catch {
    return null; // Not a git checkout, or a file vanished mid-read: run the checks.
  }
}

const seen = fingerprint();
if (seen && existsSync(seen.file) && readFileSync(seen.file, "utf8") === seen.value) process.exit(0);

const result = spawnSync("npm run check:quick", {
  shell: true,
  cwd: projectDir,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

if (result.status === 0) {
  if (seen) writeFileSync(seen.file, seen.value);
  process.exit(0);
}

const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
const tail = output.split("\n").slice(-150).join("\n");

if (input.stop_hook_active) {
  process.stdout.write(
    JSON.stringify({
      systemMessage: `npm run check:quick still fails after one fix attempt:\n${tail}`,
    }),
  );
  process.exit(0);
}

process.stdout.write(
  JSON.stringify({
    decision: "block",
    reason: `npm run check:quick failed. Fix these errors, then finish the turn:\n${tail}`,
  }),
);
process.exit(0);
