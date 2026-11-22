# Plan: subagents

1. **reviewer:** `.claude/agents/reviewer.md`, `model: sonnet`, tools Read, Grep, Glob, Bash. Its prompt: the read-only command list, the steps of REVIEW.md's "How a review runs" (range from `git merge-base main HEAD`), and a report with Critical / Important / Minor findings as `file:line`, a verdict and a review log entry for the caller to add.
2. **ui-check:** `.claude/agents/ui-check.md`, `model: sonnet`, tools Read, Grep, Glob, Bash and the Playwright MCP browser tools needed to navigate, click, snapshot, screenshot and read console messages (no file upload, form fill or `run_code`). Its prompt: start `npm run dev` if the app isn't up, walk every route of the spec's route table at 1440 and 1280 wide, in English and Turkish (and both themes when there is a theme switch), save screenshots to `.playwright-mcp/` only, never save data, and report findings with the rule they break and the screenshot.
3. **Docs:** the spec's Testing section, `AGENTS.md`, `docs/STATUS.md`.

## Review Focus

- Neither agent has Edit or Write, and each prompt forbids shell commands that write.
- ui-check's screenshot names include `.playwright-mcp/` (a bare name lands in the project root), and it cancels every dialog instead of saving.
- Both reports follow REVIEW.md's severities.
