# Intent: `dev:stop` stops only this checkout's server, and says when it couldn't

## The problem

On 29 Dec 2026 the person had the unpushed stack (`origin/main..fix/open-findings`: `docs/improve-dashboard-ticks` and `fix/open-findings`) reviewed with Alibaba's OpenCodeReview (`ocr` 1.15.5, installed for this checkout only in the git-excluded `.tools/ocr/`), in delegation mode: `ocr` picked the files and the rules, and Claude did the review. Its 18 files had no High finding and two Medium ones, both in `scripts/dev-stop.mjs`, which AGENTS.md tells every agent to use:

- **M1.** Whether a process runs from this checkout is `commandLine.includes(root)`, a bare prefix. A server running from `...\Desktop\Ordo-yedek\` or from a worktree inside `...\Ordo\.claude\worktrees\` matches as well, and `taskkill /T /F` stops it and everything under it. `architecture.md` says a port held by anything else "is named and left alone".
- **M2.** Nothing checks `taskkill`'s exit status. A tree it can't stop (an elevated terminal, a process already gone) is still reported as "stopped", the run ends with 0, and the next `npm run dev` finds the port taken. On macOS and Linux an `EPERM` from `process.kill` crashes the script.

The review's own risks: a single model family reviewed the code it wrote. `ocr`'s default rules skip tests and documents, so 24 of the 42 files weren't read. A stale local `main` widens the range to merged pull requests. `ocr`'s generic rules can disagree with `docs/CODE_STANDARDS.md`. The report is in `.tools/ocr/reports/2026-12-29-fix-open-findings.md`.

## The outcome

1. **M1:** a process counts as this checkout's only when its command line names the checkout's folder followed by a path separator, a quote, a space or the end of the line, and doesn't name any of the repository's other worktrees. A sibling folder whose name starts the same and a worktree inside this folder are both named and left alone.
2. **M2:** a stop that fails is reported with the reason `taskkill` gave (or the `kill` error), isn't counted as stopped, and makes `dev:stop` exit with 1. A failed `kill` no longer crashes the script.
3. **Tests for the repository's scripts:** `scripts/dev-stop.test.mjs` runs with Node's own runner (`node --test`), as `npm run test:scripts`, the first suite of `npm test`. It has no new package and takes milliseconds. Both faults get a test that fails first.
4. **An independent second review, where the first was blind:** after `npm run check` passes, Codex reviews `origin/main..fix/dev-stop` with the prompt in [codex-review.md](codex-review.md), tests and documents included, against `docs/REVIEW.md` and `docs/CODE_STANDARDS.md`. Its findings are weighed, fixed or answered on this branch, and logged.
5. **Always against `origin/main`:** the prompt and the log use `origin/main`, never the local `main`.

## Left out

- The review's Low note (a quote's delete also drops `["accounting", "source", "invoice", id]`, which is harmless because nothing watches that query).
- OpenCodeReview's native mode. It needs an API key, and the changed files go to that provider. Codex is the second opinion instead.
- Taking up `ocr`'s generic rules where they disagree with `docs/CODE_STANDARDS.md`.
- Stopping the whole tree on macOS and Linux. The listener still gets SIGTERM there, as before.
- `ocr` in CI or in the hooks. It stays a local, by-hand tool.

## Area files

`architecture.md` (`dev:stop`, `npm test`), `testing.md` (the suites), `AGENTS.md`'s test table, `docs/REVIEW.md`'s log, `docs/STATUS.md`.
