# Codex review prompt for `fix/dev-stop`

The person runs this in Codex from the repository root (`C:\Users\musta\OneDrive\Desktop\Ordo`), on `fix/dev-stop`, once every suite has passed on the branch (STATUS's section for it gives the runs). One full `npm run check` follows Codex's fixes, so it covers them too. Paste everything between the two lines.

---

You are reviewing the Ordo repository (a small CRM and billing app: FastAPI and SQLite/Postgres backend, React and TanStack Query frontend). This is an independent second review. Another model has already reviewed the source files, so look hardest where that pass was blind.

**Rules**

- Review only. Don't edit, stage, commit, push, fetch, switch branches or reformat anything. The one file you write is your report (see Output).
- Don't read `.env` or any `.env.*` file. Don't run `npm run dev`, `npm run dev:local`, `npm run dev:stop`, `npm run seed`, `npm run books:check` or anything that needs `.env` or touches the shared database.
- You may run these, which write only to temporary or ignored folders: `npm run check:quick`, `npm run test:scripts`, `npm run test:frontend -- <file>`, `uv run pytest backend/tests/<file>`. Say which ones you ran and what they printed.
- Report only what you verified by reading the code or running a test. Mark anything uncertain as "unverified" and say what would settle it.

**Range**

`git diff origin/main...fix/dev-stop`. Use the local `origin/main` ref (`4f55ad5`), not the local `main`, which is behind. These are three stacked, unpushed branches:

1. `docs/improve-dashboard-ticks` (`4b89d9f`..`296570a`): faster checks (`lefthook.yml`, `package.json`), `npm run dev:stop`, `npm run books:check`, an architecture test.
2. `fix/open-findings` (`33de51f`..`64404ef`): no refetch after a delete (`leaveDeleted` in `frontend/src/api.ts`, six record pages), a ledger before the year 1000 (`backend/ordo/accounting/reports.py`), a Turkish label for the notifications region, and no Try again on a Copilot conversation that is too long.
3. `fix/dev-stop`: `scripts/dev-stop.mjs` stops only this checkout's server and reports a stop that failed. Its tests are in `scripts/dev-stop.test.mjs`.

**Read first**

- `AGENTS.md`
- `docs/spec.md`
- `docs/REVIEW.md`: "How a review runs", "Severity and verdict", "What to check", "Known traps"
- `docs/CODE_STANDARDS.md`
- `docs/changes/fix-open-findings/` and `docs/changes/fix-dev-stop/` (each folder's `intent.md`, and its `plan.md` with the Review Focus list)

**Already reviewed, don't report again**

- OpenCodeReview (delegation mode, 29 Dec 2026) read the 18 source files of the first two branches. It found M1 (a bare prefix match on the checkout's path) and M2 (a failed `taskkill` reported as stopped) in `scripts/dev-stop.mjs`, which `fix/dev-stop` fixes. Check that those fixes are right, but don't report the original faults.
- Anything `docs/REVIEW.md` already marks fixed or settled.
- A flake, F1 in the review log's entry for this branch, now fixed here:
  - In full `npm run check` runs on 29 Dec 2026, `organizations.test.tsx` failed once and `quotes.test.tsx` once. Both pass alone.
  - The cause is the `beforeAll` warm-up's `findBy…`: the first whole-app render costs about 0.8 s, and under load it outlasts the global `asyncUtilTimeout: 900` (`frontend/src/test-setup.ts`). The whole file is then skipped.
  - The fix is `WARM_UP = { timeout: 5_000 }` in `frontend/src/crm/testing.tsx`, used by all 15 warm-ups. The tests' own 900 ms is unchanged.
  - Don't report the flake. Do say whether the fix is sound, and whether any warm-up was missed.

**Where to look hardest**

1. **Tests.** That pass read none of the test files. For each fix:
   - Does a test fail without the fix, and does it assert the behaviour rather than the implementation?
   - Would it catch a regression?
   - The tests to check: `askedAfterDelete` and `listShown` in `frontend/src/crm/testing.tsx` and the six record-page delete tests, the ledger's 422 and four-digit months in `backend/tests/test_accounting_ledger.py`, Copilot's `canRetry`, the notifications label in `AppLayout.test.tsx`, `ui/architecture.test.ts`, `backend/tests/test_check_books.py` and `scripts/dev-stop.test.mjs`.
2. **The spec matches the code.** That pass read no documents either. Look for any line in `docs/specs/*.md`, `docs/spec.md`, `AGENTS.md`, `docs/STATUS.md` or `docs/REVIEW.md` that says what the code no longer does, or doesn't say what it now does. The Known traps in `docs/REVIEW.md` describe how this has gone wrong before.
3. **`leaveDeleted` under TanStack Query v5.**
   - What happens when a query in `gone` gets a new observer before the old one leaves?
   - Can the cache subscription leak?
   - Can partial key matching catch a query it shouldn't?
   - What happens if the delete's navigation doesn't happen?
4. **`scripts/dev-stop.mjs` on Windows.**
   - Path matching (case, separators, quotes, short names).
   - Worktrees from `git worktree list --porcelain`.
   - Never stopping the terminal, the script's own ancestors, or another checkout's server.
   - A failed stop and its exit code.
   - That importing the module stops nothing.
5. **`lefthook.yml` and `package.json`.**
   - Can a commit skip a check it needs? Look at the globs, and for files outside them that a check reads.
   - Does `check:quick` fail when any one part fails?
   - Does `npm test` still stop at the first failing suite?

**Output**

Write your report to `.tools/reviews/codex-2026-12-29-fix-dev-stop.md`, creating the folder. `.tools/` is excluded from git. The report holds, in English:

1. The range and the SHA of `fix/dev-stop` you reviewed.
2. The commands you ran and their results.
3. A findings table: `# | Severity | File:line | Finding | Failure scenario | Suggested fix`. Use `docs/REVIEW.md`'s severities (Critical, Important, Minor).
4. A verdict: ready, ready after fixes, or not ready.
5. What you didn't check, and why.

Then print a summary of 5 to 10 lines in Turkish: the verdict, the number of findings by severity, and the most important one.

---

## After Codex

Claude reads the report and checks each finding against the code. A real finding is fixed on `fix/dev-stop` with a test that fails first; any other finding gets its reason. Then Claude writes the results in `docs/REVIEW.md`'s log and in `docs/STATUS.md`.
