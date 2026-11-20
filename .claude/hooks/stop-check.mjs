// Claude Code Stop hook: runs `npm run check:quick` when the agent finishes a turn.
// On the first failure it blocks the stop, so the agent gets the errors and fixes them.
// When the agent stops again after that block (stop_hook_active), it is let through,
// and any remaining failure is shown to the user as a warning. This prevents an endless loop.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

const result = spawnSync("npm run check:quick", {
  shell: true,
  cwd: projectDir,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

if (result.status === 0) process.exit(0);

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
