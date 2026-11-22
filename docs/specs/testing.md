# Testing

Part of the [spec](../spec.md).

`npm run check` is the full gate. It stops at the first step that fails:

1. **Lint and format** (`npm run lint`): Prettier and ESLint on `frontend/` (the recommended TypeScript, React Hooks and jsx-a11y rules), `ruff format --check` and `ruff check` on `backend/` (ruff's default rules). In both, no function may have a cyclomatic complexity above 15 (ESLint `complexity`, ruff C901). `npm run format` fixes what it can.
2. **Types** (`npm run typecheck`): `tsc` for the frontend, `ty` for the backend.
3. **Secrets** (`npm run secrets`): gitleaks over every commit, then over the working tree, skipping installed packages, build and test output, and `data/` (`.gitleaks.toml`). Besides gitleaks' default rules, `.gitleaks.toml` catches anything that starts like an OpenAI key (`sk-proj-`, `sk-svcacct-`, `sk-admin-` and 20 more characters), even when the rest isn't in OpenAI's exact format.
4. **Tests** (`npm test`), below.

`npm run check:quick` runs only the first two steps, lint and types.

On GitHub, every push to any branch runs the `check` job in `.github/workflows/ci.yml` on Ubuntu. It first installs gitleaks and scans the whole repo, so a leaked secret fails the run before anything else. Then it installs Node and uv and runs `npm run check:quick`: lint and types. CI runs no tests, so the unit tests and the end-to-end suite run only on the developer's machine. It needs no secrets.

Three hooks run these checks without being asked:

- **Before each commit** (lefthook, `lefthook.yml`, installed by `npm install`): the staged files are formatted (Prettier on `frontend/`, `ruff format` on `backend/`) and staged again, then lint, types and gitleaks on the staged changes run. The first failure stops the commit. Tests are left out to keep commits fast.
- **When the coding agent ends a turn** (Claude Code Stop hook, `.claude/hooks/stop-check.mjs`): `npm run check:quick` runs. If it fails, the agent is sent back once with the errors to fix them. The next time it stops, it is let through, with a warning if the checks still fail, so it can't loop.
- **When the coding agent edits a file** (Claude Code PreToolUse hook, `.claude/hooks/block-env-edits.mjs`): writing, editing, moving or deleting a `.env` file (`.env`, `.env.local`, ...) is refused, through the edit tools or the shell. Templates such as `.env.example` stay editable.

Two subagents in `.claude/agents/`, both on Sonnet, do a change's review. Each carries its own PreToolUse hook, which applies only while it runs:

- **`reviewer`** reviews a commit range against `docs/REVIEW.md` and reports findings by severity, a verdict and a draft log entry. It has the read, search and shell tools, and `.claude/hooks/reviewer-read-only.mjs` lets through only reading commands: `git diff`, `log`, `show`, `status`, `branch` (listing), `rev-parse`, `merge-base`, `blame`, `ls-files`, `shortlog`, `grep`, `cat-file`, and `grep`, `rg`, `ls`, `wc`, `head`, `tail`, `cat`, joined only with `|`. Chaining, redirects, command substitution and flags that write (`--output`, `--ext-diff`, `rg --pre`) are refused.
- **`ui-check`** opens every screen of the running app (`npm run dev`) in both themes, both languages and at 1440 and 1280 wide through the Playwright MCP server, checks it against the brand skill and this spec, and reports what's wrong. It has no edit or shell tools, and leaves data alone: it never saves, deletes or drags. `.claude/hooks/ui-check-screenshots.mjs` makes every screenshot a file named `.playwright-mcp/ui-check-…` (Playwright MCP resolves a named file against the project root), and git ignores `.playwright-mcp/`.

A rule is switched off only where it is wrong for this code, with a comment that says why: `react-hooks/incompatible-library` (Ordo doesn't use the React Compiler), the combobox option's click (the input handles its keys), and `ValueError` in Pydantic validators (a `TypeError` would become a 500).

`npm test` runs the following in order and fails if any of them fails. The tests use their own database (`ORDO_DB_PATH` pointing at a temp file) and a fixed `ORDO_TODAY`, so they never touch real data and give the same results on any day. The end-to-end setup checks that `data/ordo.db` is byte-for-byte unchanged after every run.

1. **Backend (pytest).** At least 80% of `backend/ordo` must be covered, or the run fails.
   - Every data rule in both directions, from `shared/cases.json`.
   - The stage-change rules: probability reset and kept, close date on Won and Lost, the `stage_change` entry.
   - Move ordering within and across columns.
   - Each delete and its impact counts, and the unlink flags.
   - Every dashboard figure against hand-computed values on a small fixture.
   - Each deal's next follow-up and last activity.
   - The error shapes, and that every message the API can send is listed.
   - The stage list is written only in `deals.py`.
   - The seed's own guarantees: every stage present, late deals, overdue follow-ups, and main contacts at their organizations.
2. **Frontend (Vitest).** At least 80% of `frontend/src` (lines, statements, functions and branches, not counting `main.tsx`) must be covered, or the run fails.
   - Every screen, rendered with the real routes against a fake backend: what it shows, its empty and error states, its forms, deletes and filters, and the pipeline's keyboard pick-up and cancel. Dragging a card to another column is measured only in a real browser, so it stays an end-to-end test.
   - The Zod schemas match the rules and messages, from `shared/cases.json`.
   - Money, date and percentage formatting in both languages.
   - Search folding and alphabet sorting in both languages.
   - Late, follow-up and quiet state helpers, and repeat order.
   - The pipeline's optimistic reorder and totals.
   - The unsaved-changes guard.
   - The Turkish catalog: complete, nothing unused, no English left on screen, no invisible characters.
   - The colour tokens match `styles.css` in both modes, and no component, and no rule in `styles.css` outside its token blocks, writes a colour of its own.
   - Every text pair in the token table reaches 4.5:1 in both modes, and the focus ring 3:1.
3. **End to end (Playwright with installed Chrome; not run on CI).** The test run starts the app itself on a fresh seeded database. There is at least one test for each item in the [Quality bar](../spec.md#quality-bar):
   - Start and land on the dashboard.
   - Create, search, sort, edit and delete in each table, then refresh.
   - Confirm deletes, including their wording and the unlinks.
   - Filter contacts by status.
   - Drag between and within columns, then refresh.
   - Totals update on drop.
   - Add a deal from a column.
   - Log an activity linked to both a contact and a deal and see it in both timelines.
   - A stage change appears in the timeline and recent activity.
   - A follow-up appears and clears.
   - Dashboard figures change after a deal is won; the period switch works.
   - Form errors appear, pressing Save on an invalid form saves nothing and moves focus to the first invalid field, and unsaved changes are guarded.
   - Each empty and error state is shown, with the backend stopped for the "can't reach" one.
   - Every screen in a Turkish browser, with no English left, Turkish formats, and a server error shown in Turkish.
   - **Theme:** the switch turns a screen, an open dialog and a chart dark, the mode is still dark after a reload, also with storage blocked (from the tab's `window.name`), before the app's own script runs, and switching back brings light mode back.
   - **Light mode unchanged:** every screen in light mode matches the screenshots saved before dark mode was built, apart from the Theme switch. It uses Playwright's own screenshot comparison, with one set of baselines per platform in `e2e/__screenshots__/` (Windows Chrome locally; the Linux Chromium set was made in Playwright's Docker image, and nothing on CI compares it).
   - Next steps and quiet deals on cards and the deal page, the main contact's links, repeat order, and `/` to search. No card makes its column scroll sideways.
   - **No console errors:** a shared Playwright fixture listens for `console` messages of type error and for `pageerror` events in every test. Any of them fails that test. The "can't reach" test allows only the browser's own failed-request messages for `/api`. A separate test visits every route and opens every dialog, to cover screens no other test reaches.
   - **Keyboard only:** without the mouse, a test does each of these:
     - Tabs through every screen and checks that each focused element shows the focus ring, by checking its computed outline.
     - Creates a deal through its form.
     - Moves a pipeline card to another column and within a column.
     - Logs an activity and marks its follow-up done.
     - Deletes a record through the confirm dialog.
     - Checks where focus lands after each step.

Item 9 of the [Quality bar](../spec.md#quality-bar), using Ordo by hand, can't be automated. It includes one pass with the console open, one using only the keyboard, and one in dark mode in both languages, and is recorded in `docs/STATUS.md`.
