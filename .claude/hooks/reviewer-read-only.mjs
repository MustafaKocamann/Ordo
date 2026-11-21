// Claude Code PreToolUse hook for the `reviewer` subagent (.claude/agents/reviewer.md):
// lets through only shell commands that read. Anything else is refused with exit code 2,
// and the message goes back to the agent.
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const command = String(input.tool_input?.command ?? "").trim();

const PROGRAMS = new Set(["git", "grep", "rg", "ls", "wc", "head", "tail", "cat"]);
const GIT_READS = new Set([
  "diff",
  "log",
  "show",
  "status",
  "branch",
  "rev-parse",
  "merge-base",
  "blame",
  "ls-files",
  "shortlog",
  "grep",
  "cat-file",
]);
const BRANCH_LISTING = new Set(["-a", "-r", "-v", "-vv", "--all", "--remotes", "--list", "--show-current"]);
// Flags that write a file or run another program.
const WRITING_FLAGS = /^(--output(=|$)|--ext-diff$|--pre(=|$)|--open-in-pager|-O|--paginate$)/;

const refuse = (why) => {
  process.stderr.write(
    `The reviewer only reads. ${why} Allowed: git diff, log, show, status, branch (listing only), ` +
      "rev-parse, merge-base, blame, ls-files, shortlog, grep and cat-file; grep, rg, ls, wc, head, " +
      "tail and cat; joined only with |. Use the Read, Grep and Glob tools for everything else.",
  );
  process.exit(2);
};

// Splits on | outside quotes, and refuses ; & < > and new lines outside single quotes.
// Command substitution is refused anywhere, since bash runs it inside double quotes too.
const splitPipeline = (text) => {
  if (/`|\$\(/.test(text)) refuse("Command substitution isn't allowed.");
  const stripped = text.replace(/\s2>\s*\/dev\/null/g, "").replace(/\s2>&1/g, "");
  const segments = [""];
  let quote = null;
  for (const char of stripped) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "|") {
      segments.push("");
      continue;
    } else if (/[;&<>\n]/.test(char)) {
      refuse("Chaining commands and redirecting output aren't allowed.");
    }
    segments[segments.length - 1] += char;
  }
  return segments.map((segment) => segment.trim());
};

const checkSegment = (segment) => {
  const words = segment.split(/\s+/).filter(Boolean);
  const [program, subcommand, ...rest] = words;
  if (!program || !PROGRAMS.has(program)) refuse(`\`${program ?? ""}\` isn't a reading command.`);
  if (words.some((word) => WRITING_FLAGS.test(word))) refuse("That flag writes or runs something.");
  if (program !== "git") return;
  if (!GIT_READS.has(subcommand)) refuse(`\`git ${subcommand ?? ""}\` isn't a reading command.`);
  if (subcommand === "branch" && rest.some((word) => !BRANCH_LISTING.has(word))) {
    refuse("`git branch` may only list branches.");
  }
};

if (!command) process.exit(0);
splitPipeline(command).forEach(checkSegment);
process.exit(0);
