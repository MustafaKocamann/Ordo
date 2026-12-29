# Plan: `dev:stop` stops only this checkout's server, and says when it couldn't

Branch `fix/dev-stop`, from `fix/open-findings` (`64404ef`). The stack below it isn't pushed: `docs/improve-dashboard-ticks` (`4b89d9f`..`296570a`) and `fix/open-findings` (`33de51f`..`64404ef`). See [intent.md](intent.md).

## Steps

1. **Records on `fix/open-findings`**: its pending REVIEW, STATUS and testing changes are committed there (`64404ef`) before this branch starts.
2. **Intent, plan and the Codex prompt** ([codex-review.md](codex-review.md)).
3. **Tests first.** `scripts/dev-stop.test.mjs` with `node:test` runs as `npm run test:scripts`, the first suite of `npm test`. Its cases:
   - the checkout itself: a backslash, a quote, a space or the end after its folder;
   - case differences on Windows;
   - a sibling folder whose name starts with the checkout's;
   - a worktree inside the checkout, and a worktree elsewhere;
   - `taskkill` failing (status 1, "Access is denied.") is not a stop, gives its reason and fails the run;
   - a `kill` that throws `EPERM` is reported, not thrown.

   They fail on the current script, which exports nothing and runs on import.
4. **The fix in `scripts/dev-stop.mjs`.**
   - Export `fromCheckout(commandLine, root, others)`, `stopTree(pid, run)` and `stopListener(pid, kill)`.
   - Read the other worktrees from `git worktree list --porcelain`.
   - Run the script only when it's the program itself, not when the test imports it.
   - Set `process.exitCode = 1` when a stop fails.
   - Use only Node built-ins.
5. **The spec.**
   - `architecture.md`: `dev:stop`'s row and paragraph get the folder boundary, the worktrees, the failed stop and its exit code. The `npm test` row gets the scripts suite.
   - `testing.md`: the scripts suite.
   - `AGENTS.md`: the test table gets four suites.
6. **`npm run check`**, then STATUS and a review-log entry for the OpenCodeReview pass, its M1 and M2 fixed here.
7. **Codex reviews** with [codex-review.md](codex-review.md). Its findings are weighed against the code and fixed with a test first, or answered with the reason. Then they go in the log, and STATUS says what's left.

## Review Focus

- `fromCheckout`:
  - a sibling folder (`Ordo-yedek`) and a worktree inside the checkout are refused;
  - the checkout itself is still matched with a quote, a space, a backslash or the end after it;
  - Windows case.
- `stopTree` and `stopListener`:
  - a failed stop is never counted or printed as stopped;
  - the run exits with 1;
  - nothing throws.
- Importing `dev-stop.mjs` stops nothing (the main guard on Windows paths).
- `test:scripts` runs in `npm test`, and AGENTS.md, `testing.md` and `architecture.md` all say so.
- The climb to the top process and the guard on the script's own ancestors are unchanged.
