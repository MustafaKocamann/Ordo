# Intent: subagents

## Problem

Reviews and visual checks are done by the main coding agent, in the same context that wrote the change. It can edit files while reviewing, and it has no fixed way to look at the running app against the brand and the spec.

## Outcome

Two Claude Code subagents in `.claude/agents/`, both on Sonnet:

- **reviewer:** reviews a branch's changes against `docs/REVIEW.md` and reports findings by severity with a verdict and a log entry. It only reads: Read, Grep, Glob, and read-only shell commands (`git diff`, `git log`, `git show`, `grep`). It changes no file or data.
- **ui-check:** opens the running app through the Playwright MCP server, screenshots every screen, and reports what breaks the brand skill or `docs/spec.md`. Screenshots go to the git-ignored `.playwright-mcp/`; it changes no code.

## Left out

- A hard technical block on writing shell commands for the reviewer: subagent tool lists allow or deny Bash as a whole, so the read-only rule is in its instructions, and it has no Edit or Write tool.
- Running the agents from CI or a hook. They're called by hand or by the main agent.
