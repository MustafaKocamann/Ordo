# Ordo


## Read first

1. `docs/spec.md`: a short summary of Ordo as it is today (the problem, what it is, who uses it, its constraints, what's not in it yet and the quality bar), with an index of the area files. It is the main source for the product. Read it before anything else.
2. The current change's folder, if there is one (see [Changes](#changes)).
3. The area files in `docs/specs/` that the current change touches, and no others. The index in `docs/spec.md` says what each one holds. With no change in progress, read the ones your task touches.

## Where to find things

- `docs/spec.md`: the product as it is today, in summary, with the index of area files
- `docs/specs/<area>.md`: the detail, one file per area (such as `deals.md`, `pipeline.md`, `interface.md`, `testing.md`), each ending with the decisions that shape it
- `docs/changes/<branch-name>/`: the current change's intent and plan
- `docs/TECH_STACK.md`: the stack
- [docs/CODE_STANDARDS.md](docs/CODE_STANDARDS.md): how to write code here. Read it before changing code.
- `.claude/skills/brand/SKILL.md`: the look (fonts, colours, tone), for UI work. Load it as the `brand` skill.
- `docs/STATUS.md`: what's done so far
- `docs/REVIEW.md`: how changes are reviewed, what to check, and the findings still open
- `.claude/agents/`: two subagents, both on Sonnet. `reviewer` reviews a branch against `docs/REVIEW.md` and only reads. `ui-check` walks the running app in local mode (`npm run dev:local`, signed in as `ayse@ordo.local`) through the Playwright MCP server and saves its screenshots to `.playwright-mcp/`. Use them for a change's review.
- If port 8000 or 5173 is taken, `npm run dev` and `npm run dev:local` start nothing and name the process holding it. On Windows, stopping a dev server from outside its terminal (a background task's stop, `Stop-Process`) leaves its backend and Vite holding their ports, so stop a dev server you started with `npm run dev:stop`: it stops the Ordo server on both ports, every process under it, and nothing else. Run it only for a server you started.
- `npm run dev` runs against Supabase and needs `.env` with `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Without them, use `npm run dev:local`: SQLite and two local accounts, `ayse@ordo.local` and `sam@ordo.local`, password `ordo-local`. Agents work in local mode and never change the team's data.

Update `docs/STATUS.md` when you finish a piece of work

## Changes

Every change has its own branch and its own folder, `docs/changes/<branch-name>/`, named after the branch (a `/` in the name becomes `-`). The folder holds:

- `intent.md`: what the change is for and why: the problem, the outcome, and what's left out. It's written and agreed first.
- `plan.md`: how the change gets built, step by step, with a Review Focus list for the reviewer.

Rules:

- **Read only the current change's folder**, the one for the branch you're on (`git branch --show-current`). Other folders are history: what they decided is already in the spec. Don't read them unless you're asked to.
- **No folder for your branch means no change is in progress.** Work from the spec alone: `docs/spec.md` and the area files your task touches. A new change starts with a new branch and a folder with its `intent.md`, which names the area files the change touches.
- **When a change is done, the spec describes the product with the change in it.** In the same branch, update every area file the change affects, and `docs/spec.md` too if the summary or the index no longer holds, so the spec is never behind the code. New detail goes in the area file it belongs to, and a new decision under that file's Decisions. A new area gets its own file and a row in the index. Record the work in `docs/STATUS.md`.
- Where the change's intent and the spec disagree while the work is going on, the intent says what the change should do. Once it's done, the spec is the only source.
- **A choice made while building that departs from the spec or the plan goes into the area file in the same commit,** not at the end. Twice the review found the spec still saying what the code no longer did (see the Known traps in `docs/REVIEW.md`).
- **Deploy stage: after the review fixes and before the merge, follow [docs/IMPROVE.md](docs/IMPROVE.md).**
- **The person may merge a change as soon as CI passes, before its review.** That's the way it's done here, not a slip, so don't flag it as something that went wrong. The review, its fixes and the IMPROVE pass then go on a follow-up branch from `main`, as IMPROVE.md's opening says, and a commit that wasn't pushed moves there with `git cherry-pick`.

`docs/changes/mvp/` holds the first build: its intent, its plan, and the plan for the Turkish interface.

## Checks and testing

`npm run check` runs every check and exits non-zero at the first one that fails (lint and types run side by side, as `npm run check:quick`, and both finish). Run it before you call a piece of work done, and fix failures until it passes. A pass here isn't enough for a change: push its branch and wait for CI to pass on its last commit before you ask for a review. CI runs `npm run check:quick` and the secrets scan only, so the tests have to pass here. The GitHub CLI is installed and signed in here: read the last commit's run with `gh run list --branch <branch> --limit 1` (or `gh pr checks <number>`), and report CI as passed only when that run says success. If `gh` can't read it, ask the person, and don't report CI as passed until they say so. Either way, write the result in the change's entry in `docs/REVIEW.md`'s Review log and in `docs/STATUS.md`, in the same commit (see the Review log's intro). In order:

| Script | What it checks |
| --- | --- |
| `npm run lint` | A Review Focus heading in every change's `plan.md`, every screen in each end-to-end walk (`scripts/check-walks.mjs`), no Linux light-mode baseline older than its Windows one (`scripts/check-linux-baselines.mjs`), Prettier and ESLint on `frontend/`, `ruff format --check` and `ruff check` on `backend/` (without ruff's cache), and a cyclomatic complexity of at most 15 per function |
| `npm run typecheck` | `tsc` on the frontend, `ty` on the backend |
| `npm run secrets` | gitleaks over every commit and the uncommitted files |
| `npm test` | every test, with at least 80% unit test coverage on the backend and the frontend |

Hooks run some of these for you (see `docs/specs/testing.md`): lefthook runs formatting, then lint, types and gitleaks side by side before each commit, skipping the frontend's or the backend's tools when none of their files is staged; when you end a turn, `npm run check:quick` (lint and types) runs, unless nothing has changed since it last passed, and if it fails you're sent back once to fix it; editing `.env` files is blocked. The `reviewer` subagent can run only reading commands, and `ui-check` can save screenshots only in `.playwright-mcp/`.

`npm run format` fixes formatting and the safe lint findings. Don't switch a rule off to pass a check: fix the code. If a rule is wrong for one line, disable it on that line with the reason (`-- reason` in ESLint, a comment above a `# noqa` in Python).

`npm test` runs every test and exits non-zero if any of them fails or coverage is under 80%.

It runs four suites in order and stops at the first one that fails:

| Script | Suite | Tests in |
| --- | --- | --- |
| `npm run test:scripts` | The repository's Node scripts (`node --test`) | `scripts/*.test.mjs` |
| `npm run test:backend` | Backend unit tests (pytest) | `backend/tests/test_*.py` |
| `npm run test:frontend` | Frontend unit and component tests (Vitest) | `frontend/src/**/*.test.{ts,tsx}` |
| `npm run test:e2e` | End-to-end tests (Playwright, in Google Chrome) | `e2e/*.spec.ts` |

- Put new tests where these patterns find them, or `npm test` won't run them.
- The end-to-end tests start their own backend (port 8001) and frontend (port 5174) on a temporary database, so they don't touch `data/` or a running `npm run dev` or `npm run dev:local`.
- To run one end-to-end file: `npm run test:e2e -- <file name>`.
