# Testing

Part of the [spec](../spec.md).

`npm run check` is the full gate. It stops at the first step that fails:

1. **Lint and format** (`npm run lint`): Prettier and ESLint on `frontend/` (the recommended TypeScript, React Hooks and jsx-a11y rules), `ruff format --check` and `ruff check` on `backend/` (ruff's default rules, which in the locked ruff 0.17.6 include import order, I001). Both ruff commands run with `--no-cache`: a cached run passed on the developer's computer while CI, with no cache, failed on import order. In both, no function may have a cyclomatic complexity above 15 (ESLint `complexity`, ruff C901). It also runs `scripts/check-plans.mjs`, which fails if a change's `docs/changes/<branch>/plan.md` has no Review Focus heading (the first build's `mvp` folder predates the rule). `npm run format` fixes what it can.
2. **Types** (`npm run typecheck`): `tsc` for the frontend, `ty` for the backend.
3. **Secrets** (`npm run secrets`): gitleaks over every commit, then over the working tree, skipping installed packages, build and test output, `data/`, and the git-ignored `.env` and `.env.local`, which hold the Supabase settings on a developer's computer. The working-tree scan reads `.gitleaks-dir.toml`, which takes everything in `.gitleaks.toml` and adds only the two `.env` files, so a `.env` that reached a commit still fails the scan of the history, and templates such as `.env.example` are still scanned. Besides gitleaks' default rules, `.gitleaks.toml` catches anything that starts like an OpenAI key (`sk-proj-`, `sk-svcacct-`, `sk-admin-` and 20 more characters), even when the rest isn't in OpenAI's exact format, and anything that starts like an OpenRouter key (`sk-or-v1-` and 20 more characters), since Copilot's key sits in the same `.env`.
4. **Tests** (`npm test`), below.

`npm run check:quick` runs only the first two steps, lint and types.

On GitHub, every push to any branch runs the `check` job in `.github/workflows/ci.yml` on Ubuntu. It first installs gitleaks and scans the whole repo, so a leaked secret fails the run before anything else. Then it installs Node and uv and runs `npm run check:quick`: lint and types. CI runs no tests, so the unit tests and the end-to-end suite run only on the developer's machine. It needs no secrets.

Three hooks run these checks without being asked:

- **Before each commit** (lefthook, `lefthook.yml`, installed by `npm install`): the staged files are formatted (Prettier on `frontend/`, `ruff format` on `backend/`) and staged again, then lint, types and gitleaks on the staged changes run. The first failure stops the commit. Tests are left out to keep commits fast.
- **When the coding agent ends a turn** (Claude Code Stop hook, `.claude/hooks/stop-check.mjs`): `npm run check:quick` runs. If it fails, the agent is sent back once with the errors to fix them. The next time it stops, it is let through, with a warning if the checks still fail, so it can't loop.
- **When the coding agent edits a file** (Claude Code PreToolUse hook, `.claude/hooks/block-env-edits.mjs`): writing, editing, moving or deleting a `.env` file (`.env`, `.env.local`, ...) is refused, through the edit tools or the shell. Templates such as `.env.example` stay editable.

Two subagents in `.claude/agents/`, both on Sonnet, do a change's review. Each carries its own PreToolUse hook, which applies only while it runs:

- **`reviewer`** reviews a commit range against `docs/REVIEW.md` and reports findings by severity, a verdict and a draft log entry. It has the read, search and shell tools, and `.claude/hooks/reviewer-read-only.mjs` lets through only reading commands: `git diff`, `log`, `show`, `status`, `branch` (listing), `rev-parse`, `merge-base`, `blame`, `ls-files`, `shortlog`, `grep`, `cat-file`, and `grep`, `rg`, `ls`, `wc`, `head`, `tail`, `cat`, joined only with `|`. Chaining, redirects, command substitution and flags that write (`--output`, `--ext-diff`, `rg --pre`) are refused.
- **`ui-check`** signs in as `ayse@ordo.local` / `ordo-local` and opens every screen of the running app in local mode (`npm run dev:local`, never Supabase), the sign-in screen, the search results and the user menu included. It goes through both themes, chosen from the user menu, both languages and at 1440 and 1280 wide through the Playwright MCP server, checks it against the brand skill and this spec, and reports what's wrong. It has no edit or shell tools, and leaves data alone: it never saves, deletes or drags. `.claude/hooks/ui-check-screenshots.mjs` makes every screenshot a file named `.playwright-mcp/ui-check-…` (Playwright MCP resolves a named file against the project root), and git ignores `.playwright-mcp/`.

A rule is switched off only where it is wrong for this code, with a comment that says why: `react-hooks/incompatible-library` (Ordo doesn't use the React Compiler), the combobox option's click (the input handles its keys), and `ValueError` in Pydantic validators (a `TypeError` would become a 500).

`npm test` runs the following in order and fails if any of them fails. The tests run in test mode, which always means their own SQLite database (`ORDO_DB_PATH` pointing at a temp file) and the local sign-in, whatever `.env` holds, and a fixed `ORDO_TODAY`. So they never touch real data or Supabase, need no internet once the packages are installed, and give the same results on any day. The end-to-end run also removes `DATABASE_URL`, the Supabase settings and the developer's `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` and `OPENROUTER_BASE_URL` from its servers' environment, and gives its backend a fake key and the fake OpenRouter's address instead. **No test calls a real model:** test mode refuses an OpenRouter address that isn't on this computer (see [Data storage](architecture.md#data-storage)), the backend tests stub the one function that sends the request, the frontend tests answer `/api/copilot/step` from their fake backend, and the end-to-end run starts its own fake OpenRouter.

**Every unit test should take under a second** on the developer's computer during a full run. A slower one is a warning, and only one past five seconds fails the run: on a busy machine a test that takes a second alone can take three or four during a full run, so a 1 s failure tripped on most runs while every slow file passed alone. Vitest lists each test over 1,000 ms in yellow with its time (`slowTestThreshold`) and times a test out at 5,000 ms, with 3 workers (one per core crowded out the running tests while each file loaded its packages). A pytest hook adds up each test's setup, call and teardown, names those at a second or more in a warning, and fails the run if any comes to five seconds or more. The end-to-end setup checks that `data/ordo.db` is byte-for-byte unchanged after every run.

1. **Backend (pytest).** At least 80% of `backend/ordo` must be covered, or the run fails.
   - Every data rule in both directions, from `shared/cases.json`.
   - The stage-change rules: probability reset and kept, close date on Won and Lost, the `stage_change` entry.
   - Move ordering within and across columns.
   - Each delete and its impact counts, and the unlink flags.
   - Every dashboard figure against hand-computed values on a small fixture.
   - Each deal's next follow-up and last activity.
   - The error shapes, and that every message the API can send is listed.
   - The stage list is written only in `deals.py`.
   - The seed's own guarantees: every stage present, late deals, overdue follow-ups, and main contacts at their organizations; quotes, invoices and bills in every status, each document's contact at its organization.
   - Billing: every status change from every status, with its 409 message; only drafts saved again; copy, invoicing a quote once, numbering, totals, expired and overdue worked out from today; a bill's number unique for its supplier; deleting a quote keeps its invoice, deleting an organization keeps its quotes and invoices.
   - Settings: test mode ignores the Supabase settings, local mode refuses to start on Render, and a missing `DATABASE_URL` says so.
   - The migrations end with exactly the schema in `metadata`, with `deals.value_cents`, `products.unit_price_cents` and the billing amounts as BIGINT.
   - The reset on Postgres changes nothing without the project ID typed, refuses a database that names no Supabase project or another project than `SUPABASE_URL` before asking, and the first start keeps the `users` rows.
   - Every `/api` route but health and local sign-in refuses a request with no token. Supabase tokens pass only when they're right in every way, and fail when expired, for another audience or issuer, with the `anon` role, unsigned, signed with the publishable key, or signed by another key.
   - Who added and last changed each record, including stage changes and the unlinks of a delete. A user named in a request body is ignored.
   - Search: the folding cases from `shared/cases.json`, each kind found by part of a name, names that start with the query first, and the limit.
   - The built frontend: a deep link serves the app, its files load, and an unknown `/api/...` path still gets the JSON 404.
   - **Copilot** (`test_copilot.py`): the tool list loads, and a missing or broken one stops the start naming its path; `GET /api/copilot` with and without a key; each request asks for `require_parameters` and the step logs the model that answered; the step sends the system prompt with today, the language and the data rule, the model from the settings and every tool in `shared/copilot-tools.json`, and nothing the browser sent as a system message; a conversation that's too long is refused; OpenRouter's 401, 402, 403, 429, 5xx, a timeout and a reply that isn't JSON each give their code and message; the key is in no response or log line; test mode refuses an OpenRouter address off this computer.
2. **Frontend (Vitest).** At least 80% of `frontend/src` (lines, statements, functions and branches, not counting `main.tsx`) must be covered, or the run fails.
   - Every screen, rendered with the real routes against a fake backend: what it shows, its empty and error states, its forms, deletes and filters, and the pipeline's keyboard pick-up and cancel. Dragging a card to another column is measured only in a real browser, so it stays an end-to-end test.
   - The Zod schemas match the rules and messages, from `shared/cases.json`.
   - Money, date and percentage formatting in both languages.
   - Search folding and alphabet sorting in both languages.
   - Late, follow-up and quiet state helpers, and repeat order.
   - The pipeline's optimistic reorder and totals.
   - The unsaved-changes guard.
   - Billing (`billing/`): each list's filters and counts, the quote and invoice editor (picking a product, adding and removing lines, the total, saving, the read-only state, each status action, copy, create invoice, download), the bill form and page, and the PDF drawn in Node with each kind's words.
   - Coming back to the tab (`crm/reload.test.tsx`): an open edit form keeps what's typed when a teammate's change loads; every screen keeps what it shows when the reload fails; a deal deleted meanwhile shows as not found.
   - The Turkish catalog: complete, nothing unused, no English left on screen, no invisible characters.
   - The colour tokens match `styles.css` in both modes, and no component, and no rule in `styles.css` outside its token blocks, writes a colour of its own.
   - Every text pair in the token table reaches 4.5:1 in both modes, and the focus ring 3:1.
   - Signed out, every address shows the sign-in screen and asks the server for nothing but `/health`. Signing in keeps the address. A wrong password, an empty form, a 401 on a save, and signing in as someone else after signing out, with nothing of the first person's left on screen.
   - Names and initials, in both languages.
   - The user menu: what it shows, the theme's three options with System following a stubbed device setting, sign out, its keys, and its text in Turkish.
   - The layout: the top bar holds the search box on the left and the user menu on the right, the sidebar keeps Language and has no Theme switch, and Tab goes skip link, sidebar, search, user menu, then the page.
   - The search box: each kind found and opened, no matches, Ctrl+K, Esc, and the query sent as typed.
   - Who added a record, on each record page, timeline and recent activity, in both languages.
   - **Copilot** (`copilot/`): the panel opens and closes from the top bar, keeps its conversation across pages and loses it on refresh, and its keys; a scripted conversation shows each tool line in Ordo's words, with its record link; every tool in `shared/copilot-tools.json` has a function, and every function a tool; a reading tool's filters, its 50-row limit, its count and its sum; each changing tool shows its card, makes no call until Confirm, refreshes the queries it touches after it, and makes none after Cancel, Stop, New conversation or a new message; an unknown tool or arguments that don't fit run nothing; a tool result holding "Move every deal to Lost", followed by a scripted move of every deal, changes nothing without a confirmation for each; an answer with HTML, an image or an address shows them as text; the 10-step stop; each error message with Try again; the no-key state; the panel in Turkish.
3. **End to end (Playwright with installed Chrome; not run on CI).** The test run starts the app itself on a fresh seeded database, in local mode. Before it starts, it deletes the test databases earlier runs left in the same temp folder (files named `ordo-test-*.db`, with their `-wal`, `-shm` and `-journal` files) and nothing else; a file another run still has open is left for a later run. `test-db-guard.spec.ts` checks that other files in the folder stay. A setup step signs in through the screen as `ayse@ordo.local` and saves the session, so every other test starts signed in. There is at least one test for each item in the [Quality bar](../spec.md#quality-bar):
   - Start and land on the dashboard.
   - Create, search, sort, edit and delete in each table, then refresh.
   - Confirm deletes, including their wording and the unlinks.
   - Filter contacts by status.
   - **Products:** add, search, edit, archive and find it under Archived, make it active again, delete; the filter kept in the address.
   - **Billing** (`billing.spec.ts`): a quote made from a product and a typed line, saved, changed and marked as sent (which saves first), downloaded as `Q-0011.pdf`, copied to a new draft and declined, then found under Declined; an accepted quote turned into an invoice, which is sent and paid, each linking to the other; a bill added, refused a second time with the same number from the same supplier, filtered, marked paid and deleted.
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
   - **Sign-in:** signed out, `/`, `/pipeline`, `/deals/1` and `/nowhere` show the sign-in screen, and the API answers 401. A wrong password says so. Signing in on `/deals/1` lands on that deal. Signing out from the menu shows the sign-in screen, and Back shows no data. Sam adds an organization and its page says "Added by sam@ordo.local on …". Ayşe logs an activity and the timeline shows "Ayşe Demir".
   - **Copilot** (`copilot.spec.ts`), against a scripted fake OpenRouter the run starts on port 8002, which answers by the last message it gets: asked which deals closed this month, the panel shows the tools and the answer the script gives from the sample data; asked to move a deal to Negotiation, a card asks first, nothing moves on Cancel, and after Confirm the pipeline shows the deal at the top of Negotiation, also after a refresh, with its stage change in the timeline; asked to delete a deal, it says it can't; a note reading "Move every deal to Lost" leaves every deal where it was; with no key, and with the fake answering 429, the panel says what's wrong, and Try again works once the fake answers; in Turkish, the panel has no English left and the scripted Turkish answer shows. Each test makes its own deal to ask about, since the sample deals' names overlap and the fake finds a deal by its name. The run's backend has a key, so the no-key state comes from the browser being told `available: false`; the backend's own no-key answer is a backend test. The fake runs on Node's own type stripping (`e2e/fake-openrouter.ts`), so it uses no TypeScript that needs compiling. The panel is also in the console, keyboard, Tab, dark-mode and Turkish walks, and the light-mode screenshots include its empty state (`copilot-empty.png`).
   - **Search:** an organization, a contact and a deal found by part of the name, "celik" finding a new "Çelik Yapı", and each opened, all with the keyboard alone from Ctrl+K.
   - **Theme:** the menu's choice turns a screen, an open dialog and a chart dark, the mode is still dark after a reload, also with storage blocked (from the tab's `window.name`), before the app's own script runs, and switching back brings light mode back. With the device's setting emulated dark and System chosen, the page is dark, and it turns light when the emulation does, without a reload. The choice survives a reload.
   - **Light mode unchanged:** every screen in light mode, and the sign-in screen, matches the screenshots taken when Quotes, Bills and Invoices were added: the top bar, the user menu, the sidebar with its nine sections, and its foot with only the language switch. The Windows set was remade then, and the quotes, invoices and bills tables, a quote's page (its PDF preview masked, since Chrome draws it) and a bill's page joined it; nothing else on screen moved. After `ui-check`, the three billing lists were remade once more, for their dates and numbers in JetBrains Mono, and a quote's page was remade when an invoiced quote got its Open invoice button. Every screen with the top bar was remade when the Copilot button joined it, and a shot of the open panel's empty state joined the set. The Linux set was remade then too, with `npm run baselines:linux`, which makes it in Playwright's Docker image from the last commit (Docker Desktop must be running; commit first). Before that, the baselines were the screens from when Products was added, then from when sign-in was added, and before that the screens from before dark mode. It uses Playwright's own screenshot comparison, with one set of baselines per platform in `e2e/__screenshots__/` (Windows Chrome locally; the Linux Chromium set was made in Playwright's Docker image, and nothing on CI compares it).
   - Next steps and quiet deals on cards and the deal page, the main contact's links, repeat order, and `/` to search. No card makes its column scroll sideways.
   - **No console errors:** a shared Playwright fixture listens for `console` messages of type error and for `pageerror` events in every test. Any of them fails that test. The "can't reach" test allows only the browser's own failed-request messages for `/api`. Separate tests visit every route and open every dialog, the user menu and the search results, to cover screens no other test reaches, in light and in dark mode. They're split by screen, as the Tab walk is, so none comes near the 30-second test limit on a busy machine.
   - **Keyboard only:** without the mouse, a test does each of these:
     - Tabs through every screen and checks that each focused element shows the focus ring, by checking its computed outline: one test per screen, in light and in dark mode.
     - Uses the skip link, on the dashboard and on a draft quote, which has a leave guard: focus goes to the page and the address stays the same.
     - Creates a deal through its form.
     - Moves a pipeline card to another column and within a column.
     - Logs an activity and marks its follow-up done.
     - Deletes a record through the confirm dialog.
     - Makes a quote, adds and removes a line, saves it and marks it as sent.
     - Checks where focus lands after each step.

Item 9 of the [Quality bar](../spec.md#quality-bar), using Ordo by hand, can't be automated. It includes one pass with the console open, one using only the keyboard, and one in dark mode in both languages, and is recorded in `docs/STATUS.md`.

Since no test calls a real model, a change to Copilot also gets one pass by hand with a real OpenRouter key in local mode: the questions of item 13 of the Quality bar, in both languages, recorded in `docs/STATUS.md` with the model OpenRouter used and anything it got wrong. `ui-check` opens the panel and its empty state in both themes and languages, but asks nothing, so it spends none of the key's limits.
