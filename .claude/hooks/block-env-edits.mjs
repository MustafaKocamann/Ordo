// Claude Code PreToolUse hook: refuses edits to .env files (.env, .env.local, ...).
// .env.example and similar templates stay editable. Exit code 2 blocks the tool call
// and sends the message back to the agent.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const tool = input.tool_name ?? "";
const toolInput = input.tool_input ?? {};

const MESSAGE =
  "Editing .env files is blocked for this agent. Ask the user to change the .env file by hand.";

const isProtectedEnvName = (name) =>
  /^\.env(\..+)?$/.test(name) && !/\.(example|sample|template)$/.test(name);

const block = () => {
  process.stderr.write(MESSAGE);
  process.exit(2);
};

if (["Edit", "MultiEdit", "Write"].includes(tool)) {
  const path = String(toolInput.file_path ?? "").replace(/\\/g, "/");
  if (isProtectedEnvName(basename(path))) block();
  process.exit(0);
}

if (tool === "Bash") {
  const command = String(toolInput.command ?? "");
  // A command that names a .env file and also writes, moves, deletes or redirects.
  // Each .env name is checked on its own, so `cp .env.example .env` is still caught.
  const envNames = [...command.matchAll(/(?:^|[\s'"=/\\])(\.env(?:\.[\w.-]+)?)(?![\w.-])/g)].map(
    (match) => match[1],
  );
  const namesEnvFile = envNames.some(isProtectedEnvName);
  const writes = /(>|\btee\b|\bsed\s+-i|\bperl\s+-i|\b(cp|mv|rm|touch|truncate)\b)/.test(command);
  if (namesEnvFile && writes) block();
}

process.exit(0);
