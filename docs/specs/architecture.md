# Architecture

How Ordo is built and run. Part of the [spec](../spec.md).

## Repo layout

```
package.json          npm workspaces root ("frontend"), all commands
scripts/dev.mjs       one-command start: installs packages on a fresh clone, loads .env (or --local), then starts both
scripts/dev-stop.mjs  npm run dev:stop: stops the dev server on both ports, leftovers included
scripts/*.test.mjs    npm run test:scripts: the scripts' own tests, with node --test
pyproject.toml        Python project "ordo"
uv.lock
Dockerfile            builds the frontend, then the image Render runs
render.yaml           the Render web service, without the Supabase settings
shared/cases.json     validation, rounding, formatting and folding cases that both test suites check
shared/copilot-tools.json  Copilot's tools: names, descriptions, argument schemas, reading or changing
backend/
  ordo/
    main.py           app factory: routers, error handler, first start, the built frontend
    settings.py       settings from env (database URL, Supabase, OpenRouter, local mode, "today", test guard)
    errors.py         ApiError and the error shape
    db.py             engine for Postgres or SQLite, metadata and the users table, write lock, migrations, first start, reset
    rules.py          the website, email and phone checks more than one area uses
    auth.py           checking tokens, writing people's rows, who added what, local sign-in
    companies.py      the companies and memberships tables, the company of a request, the company routes
    seed.py           sample data and the reset command
    openrouter.py     the one request to OpenRouter, shared by Copilot and the import, and its four failure reasons
    copilot.py        Copilot's two routes, its system prompt, and its messages for the model's failures
    imports/          importing records from a CSV file or pasted rows (see import.md)
      parse.py        the limits, the header and rows, and reading an amount, a date or a whole number
      formats.py      the fields of each kind, the mapping, and the fixed rules for Data Loader's and Ordo's own headers
      rows.py         each row's outcome, by the areas' own models, linked by name, with duplicates skipped
      save.py         writing the rows to add, on the commit's one write connection
      plan.py         the model's plan for columns Ordo doesn't know: the prompt, what's sent, and the check of the answer
      routes.py       the import's routes
    migrations/       Alembic: env.py and versions/
    crm/              the sales CRM, Ordo's first business area
      tables.py       every CRM table (SQLAlchemy Core)
      organizations.py, contacts.py, deals.py, products.py, activities.py, dashboard.py, search.py
                      each holds that area's models, rules, queries and routes
    billing/          quotes, invoices and bills, the second business area
      tables.py       its tables; documents.py, what a quote and an invoice share
      quotes.py, invoices.py, bills.py
    accounting/       the books, the third business area
      tables.py       journal_entries and journal_lines
      journal.py      the chart of accounts, post and reverse, each billing action's entries, opening the books
      reports.py      a balance and an account's months, with their routes; the tables' shorthands every report reads through
      journal_page.py  the Journal's page of entries and an account's entries, with their routes
      ledger.py       an account's ledger and its month ends, with its route
      profit_loss.py  each month's revenue and each category's expenses, with its route
      balance_sheet.py  what the business owns and owes at the end of each of 12 days, with its route
      aged_balances.py  what each customer and supplier owes at the end of a day, by how long it's past due, with its route
  tests/              pytest, one file per module
frontend/
  src/
    main.tsx          entry: fonts, styles, providers
    routes.tsx        every screen under the layout; the tests render it in memory
    api.ts            fetch wrapper with the sign-in token, and ApiError
    auth.ts           the session: Supabase or local sign-in, the account, initials
    format.ts         money, date and text formatting, search folding and sorting
    i18n.ts           the interface language and t()
    company/          the setup screen, Company settings with its form and members, and api.ts
    copilot/          the Copilot panel, its conversation, its confirmation cards and tools.ts (one function per tool)
    imports/          Import records: the page, its panels, the preview's table, readText.ts (a file as text) and api.ts (the requests and the fields)
    theme.ts          light, dark or system: read, save, follow the device, put on <html>; index.html sets it before the first paint
    locales/          en.json (count forms) and tr.json (Turkish)
    styles.css        Tailwind, brand tokens, focus ring
    ui/               pieces two or more areas use: layout, sign-in gate (which also asks for the company) and screen, user menu, added-by line, table, form dialog, fields, badges, states, tokens, chartParts.tsx (`ChartArea`, the `aria-hidden` box every recharts chart sits in and that keeps its layers out of the Tab order; a chart's `axis`, `MoneyTooltip`, `TextAlternative` and `NoData`, the short line over a chart drawn with nothing in it; and the round ticks of every money axis, `moneyTicks` and `axisTicks`), and address.ts (`useAddressParams`, the one way a page changes its query). `ui/architecture.test.ts` fails when a file listed here with brackets has an export they don't name
    crm/              organizations/, contacts/, deals/, products/, activities/, pipeline/, dashboard/, search/
                      each holds its pages, its form and an api.ts (types, queries, Zod schema)
      testing.tsx     test helpers: a filled query cache, or the whole app on a fake backend
    billing/          documents/ (what a quote's and an invoice's pages and lists share), quotes/, invoices/, bills/,
                      pdf/ (the PDF, its fonts and its preview), and its own testing.tsx
    accounting/       pages.tsx: the four Accounting pages, each with its row of links; JournalPage.tsx, LedgerPage.tsx and AccountingPanel.tsx;
                      ProfitLossPage.tsx, ProfitLossChart.tsx and profitLoss.ts (its periods and change rules);
                      BalanceSheetPage.tsx, BalanceSheetChart.tsx and balanceSheet.ts (its stops, columns and parts);
                      AgedBalancesPage.tsx, AgedBalancesBar.tsx and agedBalances.ts (Aged balances' view and day in the address, its buckets and a row's bar);
                      EntryTable.tsx (one entry), ShowMore.tsx, words.ts (account names and entry sentences) and api.ts
e2e/                  Playwright tests
design/               the dashboard design drafts
docs/                 this spec (spec.md and specs/), TECH_STACK, STATUS, REVIEW, and changes/<branch>/
data/                 ordo-local.db for local mode and its backups, and the old ordo.db, left untouched (git-ignored)
.env                  DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and OPENROUTER_API_KEY and OPENROUTER_MODEL for Copilot (git-ignored)
```

The root [README](../../README.md) introduces Ordo in Turkish and includes diagrams, local startup, shared setup, deployment and checks.

**How the code is organised**, so it stays simple now and has room to grow:

- **Grouped by business area, not by technical layer.** Everything about deals lives in `crm/deals.py` on the backend and `crm/deals/` on the frontend: its models, rules, queries, routes, screens and form.
- **No service, repository or helper layers.** A route runs its queries directly. A function moves to a shared place only when a second area needs it.
- **Files are split when they become hard to read** (roughly 400 lines), not in advance.
- **Code that belongs to no area stays at the top level:** `settings`, `db`, `errors`, `companies`, `openrouter`, `copilot` and `imports` on the backend; `api`, `format`, `i18n`, `ui`, `company` and `copilot` on the frontend. Every area's routes take the request's company from `companies.CompanyId` and keep every query to it (see [Separation](companies.md#separation)). The import reads and writes the CRM's records with the CRM's own models and tables, so `imports/` imports from `crm/`, and nothing imports it but `main.py`. Copilot reaches every area, but only through the API, so it imports nothing from `crm/`, `billing/` or `accounting/` on the backend. Billing calls the journal in `accounting/` on its own connection, so `billing/` imports `accounting/journal.py` and the journal can't import billing's categories at its top (its expense keys are written out, and a test keeps them equal).
- **Growth:**
  - A new business area, such as inventory or invoicing for the ERP, is a new folder next to `crm/` on both sides. It brings its own tables, routes and screens, plus a sidebar entry. Nothing in `crm/` has to move.
  - The same queries run on Postgres and SQLite, because they're SQLAlchemy Core. What differs between the two (PRAGMAs and `BEGIN IMMEDIATE` on SQLite; the write lock, sequences and migrations on Postgres) is kept in `db.py`.

## Libraries

Popular, well-supported libraries are used for anything a mature one does well. [TECH_STACK.md](../TECH_STACK.md) has the exact package names and minimum versions. If it and this table ever disagree, TECH_STACK wins.

| Need | Library |
| --- | --- |
| UI | React, TypeScript, Vite |
| Routing | React Router |
| Server state, caching, optimistic updates | TanStack Query |
| Tables (sort, search) | TanStack Table |
| Forms and validation | React Hook Form + Zod |
| Drag and drop | dnd-kit (`@dnd-kit/core`, `@dnd-kit/sortable`) |
| Charts | Recharts |
| PDF of a quote or invoice, made in the browser | `@react-pdf/renderer` |
| Dialogs, menus, selects, popovers | Radix UI primitives |
| Styling | Tailwind CSS, with the brand tokens as theme variables |
| Icons | lucide-react |
| Toasts | sonner |
| Dates | date-fns |
| Interface languages | i18next |
| Fonts, bundled | `@fontsource/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono` |
| Sign-in and session in the browser | `@supabase/supabase-js` |
| Backend | Python 3.13 with FastAPI, uvicorn, Pydantic, SQLAlchemy Core, `email-validator` |
| The call to OpenRouter (Copilot and the import) | Python's own `urllib.request`, run in a worker thread; no new library |
| Postgres driver | `psycopg` 3 |
| Migrations | Alembic |
| Checking sign-in tokens | PyJWT, with its crypto extra |
| Deploying | Docker, Render |
| Running both in dev | concurrently |
| Tests | Vitest + Testing Library, pytest + FastAPI TestClient, `@playwright/test` |

## Running it

| Command | What it does |
| --- | --- |
| `npm run dev` | Installs packages on a fresh clone. Loads `.env`, starts the backend on port 8000 against the shared Supabase database and the frontend on port 5173, and opens the browser at the sign-in screen. |
| `npm run dev:local` | The same, in [local mode](accounts.md#local-mode): SQLite at `data/ordo-local.db` and the local accounts. It ignores the Supabase settings and needs no internet once the packages are installed, except for Copilot. |
| `npm run dev:stop` | Stops the Ordo dev server on ports 8000 and 5173 and every process under it, a leftover whose top process is gone included. A port held by anything that doesn't run from this checkout (a sibling folder such as `Ordo-yedek`, another worktree of the repository) is named and left alone. A stop that fails is named with its reason, and the run exits with 1. |
| `npm run seed` | Resets one company on the shared Supabase database to the sample data, for everyone in it, after it checks that `DATABASE_URL` and `SUPABASE_URL` name the same Supabase project and the person types that project's ID and then the company's name. Every other company stays as it is. Keeps no file backup. Works whether the app is running or not; a refresh shows the reset data. |
| `npm run seed:local` | Backs up `data/ordo-local.db`, then rebuilds the whole file with the sample company, without asking. |
| `npm test` | Runs the scripts', backend, frontend and end-to-end tests, in that order. Fails if any test fails. |

- `scripts/dev.mjs` uses only Node's built-ins. It runs `npm install` if `node_modules` is missing. Without `--local`, it loads `.env` if there is one, and stops with "Ordo: set DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env, or run npm run dev:local." if a setting is missing. With `--local`, it starts both with `ORDO_LOCAL=1` and without the Supabase settings, taking only `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` from `.env` if it has them. In both modes a missing OpenRouter key isn't an error: Ordo starts, and the [Copilot panel](copilot.md) says it isn't set up. It then starts `uv run uvicorn ordo.main:app --port 8000` and `vite --open` with `concurrently`. `uv run` installs the Python packages itself. If port 8000 or 5173 is taken, it starts nothing, names the process holding it, and points to `npm run dev:stop`.
- `scripts/dev-stop.mjs` exists because on Windows a dev server stopped from outside its terminal (a background task's stop, `Stop-Process` on `dev.mjs`) loses only its top process: uvicorn and Vite go on holding their ports, and their shells are gone, so `taskkill /T` from the top can't reach them (seen 19 Dec and four times on 29 Dec 2026). It starts from the process listening on each port, checks that its command line runs from this checkout, climbs to the highest live ancestor that is still the server's (uv, uvicorn, Python, Node, and a cmd shell only when it runs a command with `/c`, so a terminal window isn't closed), and stops that tree with `taskkill /T /F`. Elsewhere it sends the listener SIGTERM. A process is this checkout's when its command line names the checkout's folder as a whole folder (followed by a separator, a quote, a space or the end; on Windows without case and with either slash) and no other worktree from `git worktree list` names it more closely, so a worktree inside the checkout is another's; a bare prefix let `Ordo-yedek` pass (OpenCodeReview's M1, 29 Dec 2026). A `taskkill` that fails, or a `kill` refused, is printed with its reason and not counted, and the run exits with 1 (its M2). A path written in 8.3 short names (`C:\Users\AYSE~1\…`) doesn't match, so such a server is left alone: Node and npm give long paths, and leaving a server running is the safe way to be wrong (Codex's finding 4). Tried on 29 Dec 2026: a `dev.mjs` killed alone left both ports held and `dev:stop` freed them with nothing left; it stopped a live `dev:local`, left a `cmd /k` window open, and left a stand-in holding port 8000 alone.
- In dev, Vite proxies `/api` to the backend, so the browser only talks to one address.
- If a port is taken, startup stops with a message naming the port. Uvicorn does this itself, and Vite does too with `strictPort`.

## Deploying

- Ordo runs on Render's free plan as one web service, described in `render.yaml`: `runtime: docker`, `plan: free`, health check on `/api/health`. It answers at its onrender.com address.
- The `Dockerfile` has two stages. The first, on `node:24-slim`, builds the frontend. The second, on `python:3.13-slim` with `tzdata` and a pinned `uv`, installs the backend's packages without the dev ones, copies the backend, `shared/` (Copilot's tool list, which the backend reads when it starts) and the built frontend, and runs uvicorn on `$PORT`.
- FastAPI serves the built frontend and the API from the same address. Files under `/assets` are served as they are. Any other GET outside `/api/` returns `index.html`, so reloading `/deals/12` opens that deal. An unknown `/api/...` path still gets the JSON 404.
- `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `OPENROUTER_API_KEY` are entered in Render's dashboard, never written in `render.yaml` (`sync: false`). `OPENROUTER_MODEL` is set there only to use another model than `openrouter/free`. `DATABASE_URL` is the Supabase **session pooler** address, because the direct database host is IPv6 only and Render reaches it over IPv4.
- `TZ` is `Europe/Istanbul`, so the server's "today" is the team's.
- Each time the service starts, it first checks the sign-in settings, then runs the migrations, then the first start if the database is new, then opens the books if they aren't opened yet (see [Data storage](#data-storage)). A missing setting stops the start before anything is written to the database.
- On the free plan the service sleeps after about 15 minutes with no requests, and the first request after that waits about a minute while it wakes. A Supabase project on the free plan pauses after a week with no activity, and has to be resumed in Supabase's dashboard.
- `docker run --env-file .env -e PORT=8000 -p 8000:8000 ordo` runs the same image on a developer's computer, the way Render runs it.

## Data storage

- **Where the data lives** comes from the settings:
  - `npm run dev` and Render use Postgres on Supabase, at `DATABASE_URL` (`postgres://` and `postgresql://` are both accepted). Both use the same database, so a change made in development is a change for the team.
  - Local mode (`ORDO_LOCAL=1`, or `ORDO_ENV=test`) uses SQLite, at `data/ordo-local.db` unless `ORDO_DB_PATH` says otherwise; the tests use this. Local mode ignores `DATABASE_URL` and the Supabase settings, and refuses to start when `RENDER` is set.
  - Outside local mode, a missing `DATABASE_URL` stops the backend with "DATABASE_URL isn't set. Put it in .env, or run npm run dev:local."
  - The old `data/ordo.db` is left as it was. Its data doesn't move anywhere.
- **SQLite:** every connection sets `PRAGMA foreign_keys = ON` and `journal_mode = WAL`, and every write starts with `BEGIN IMMEDIATE`, so writes take turns.
- **Postgres:** a pool of 5 connections plus 5 more when busy, each checked before use. Every write first takes one transaction-level advisory lock, so writes take turns there too.
- **Reads from one moment.** A route that runs more than one query to answer, such as the dashboard, a record page or a delete-impact, reads them in one transaction (`db.read()`); `test_reads_one_moment.py` fails for any GET route that doesn't, called with the query strings its `QUERIES` gives, and for a route with a body that only reads, such as the import's preview, called with its `READ_BODIES` body. On Postgres that transaction is `REPEATABLE READ` and read only, so a save that lands between two queries shows in all of them or none. SQLite's transaction already reads from one moment.
- **Schema.** On Postgres, Alembic migrations (`backend/ordo/migrations/`) run each time the backend starts, so a shared database that already holds data gets new columns without losing any. On SQLite, `metadata.create_all` makes the schema. A test checks that the migrations end with exactly the schema in `metadata`.
  - `create_all` never adds a column to a table that's already there. A local file from before companies, with no `company_id` on its tables, stops the start with "This local database is from before companies. Run npm run seed:local to rebuild it (it keeps a backup)."; `seed:local` drops and remakes every table but `users`.
  - The migration to companies (`0005`) put every row of the shared database in company 1, "Ordo", with everyone in `users` as its member, one per email, and made each unique rule unique within a company. On a database with no people and no records it makes no company. Its downgrade refuses when there's more than one company.
- **First start.** A first start counts as done only when an `ordo_meta` row saying so has been written.
  - The sample company, its records and that row are written in one transaction, after the schema is in place, so an interrupted first start leaves no rows behind.
  - On every start, the backend checks for that row. If it's missing, the first start never finished: the backend deletes any rows it left and runs the first start again.
  - If the row is there, the data is left alone, even when every table is empty because the team deleted everything. The empty states then show.
  - On Postgres, the id counters are then moved past the largest id, so the next record added gets a free id. A counter only ever moves forward (to the larger of one past the largest id and its own next value): Postgres doesn't undo a counter's move when the transaction rolls back, so a reset that failed and brought the old rows back could otherwise hand out ids already taken.
- **Opening the books.** After the first start check, every start runs `open_books_if_new` in one write transaction (see [Opening the books](accounting.md#opening-the-books)). For each company with no `books_opened_at`, it writes the journal entries of the invoices and bills already there and then sets it; with every company opened, it writes nothing. A company made before the journal gets its entries once, and a start that stops partway leaves none, so the next start does it again in full. A first start's sample data comes with its books already (the seed ends with the same function), so this does nothing there.
- **Reset.** It runs in one transaction, so an interrupted reset leaves the previous data as it was. People's rows in `users` are kept. The journal's entries and lines go with the records and the seed writes the sample data's again; `db.py` is the one place entries are deleted.
  - On Supabase it replaces **one company's** records, chosen by name, with the sample records, and keeps that company's profile and members and every other company as they are. The sample records get new ids past each table's largest, their links moved alike, and the id counters are moved past them.
  - On SQLite (`seed:local`, and the end-to-end tests' reseed) it rebuilds the whole file without asking: the sample company with its fixed ids, its records, and in local mode Ayşe's and Sam's memberships. Lale belongs to none.
  - On Supabase, `npm run seed` first finds the project the database is in: the session pooler names it in the user (`postgres.<project ID>`), a direct connection in the host (`db.<project ID>.supabase.co`). If `DATABASE_URL` names no project, or another one than `SUPABASE_URL`, it says so, prints "Nothing was changed." and asks nothing.
  - Then it asks: "This replaces one company's data in Supabase project {ID} with the sample data, for everyone in it. Type the project ID to go on: ". Then it lists the companies, one per line with its number of members, and asks: "Type the name of the company to reset: ". A wrong answer, an empty one or no answer to either prints "Nothing was changed." and changes nothing, and so does a name two companies have. Case and spaces around the answers don't matter. It keeps no file backup.
  - Only someone with the database password in `DATABASE_URL` can run it: Postgres refuses the connection otherwise.
  - In local mode, `npm run seed:local` first copies the database to `data/backups/ordo-local-YYYYMMDD-HHMMSS.db`, keeping the last five copies, and doesn't ask.
- **OpenRouter settings.** `OPENROUTER_API_KEY` (none by default), `OPENROUTER_MODEL` (`openrouter/free` by default) and `OPENROUTER_BASE_URL` (`https://openrouter.ai/api/v1` by default). Copilot's requests go only to `{OPENROUTER_BASE_URL}/chat/completions`. No setting is checked at start: without a key, Copilot is off and everything else works.
- **Test guard.** Test runs set `ORDO_ENV=test`. With that set, the backend uses SQLite and the local sign-in whatever the other settings say, refuses an `OPENROUTER_BASE_URL` that isn't on `127.0.0.1` or `localhost`, so no test can reach a real model, and refuses to start or reset unless `ORDO_DB_PATH` points into the system temp folder at a file named `ordo-test-*.db`. Tests can never open a file in `data/` or reach Supabase.
- "Today" is the date where the server runs: on Render, the `TZ` zone. `ORDO_TODAY=YYYY-MM-DD` overrides it for tests. Every rule that mentions today goes through one function, and the frontend uses the server's today.

## API

JSON under `/api`. Every route needs a signed-in user except `GET /api/health` and, in local mode, `POST /api/local/sign-in` (see [Signing in](accounts.md#signing-in)). Every route but those two and the [company routes](companies.md#api) also needs the person to belong to a company, and keeps to it (see [Separation](companies.md#separation)). No response carries `company_id`. Lists return everything, because the volume is at most about 1,000 rows. List rows include the names of linked records, so tables need one request.

Each area's endpoints are listed in its own file. These belong to no area:

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Lets the frontend tell "backend down" from other errors, and gives the server's today and how to sign in: `auth` is `{"mode": "local"}`, or `{"mode": "supabase", "url": …, "key": …}` with the publishable key. Open without signing in. |

Money goes over the wire as integer cents (`value_cents`, `expected_cents`), already rounded as in [Money and rounding](deals.md#money-and-rounding). Dates are `YYYY-MM-DD`, and datetimes are local ISO without a zone. Lists the server sorts by name come in the database's order; the screen sorts them again in the chosen language's alphabet.

**Errors** always have the same shape. FastAPI's default 422 body is replaced by a handler:

```json
{ "error": { "code": "validation_error", "message": "Check the highlighted fields.", "fields": { "email": "Enter a valid email address" } } }
```

| Status | Code | When |
| --- | --- | --- |
| 422 | `validation_error` | a data rule fails |
| 409 | `conflict` | a uniqueness rule fails (also fills `fields`) |
| 401 | `unauthorized` | no token, or one that doesn't pass: "Sign in to continue." |
| 401 | `wrong_password` | local sign-in with a wrong pair: "Wrong email or password." |
| 404 | `not_found` | the record doesn't exist |
| 403 | `read_only` | editing or deleting a `stage_change` |
| 403 | `no_company` | the person belongs to no company: "Set up your company to continue." |
| 422 | `copilot_too_long` | a Copilot conversation over 100 messages or 256 KB |
| 503 | `copilot_off` | Copilot has no OpenRouter key |
| 429 | `copilot_limit` | OpenRouter says the key's limit is reached |
| 502 | `copilot_key_refused`, `copilot_no_credit`, `copilot_unreachable` | OpenRouter refuses the key (401, 403), wants credit (402), or can't be reached, takes over 60 seconds or sends something else |
| 413 | `import_too_large` | an import's text over 1 MB |
| 422 | `import_too_many_rows`, `import_no_rows` | an import with over 1,000 rows, or none |
| 422 | `import_known` | asking the model about a file the fixed rules already settle |
| 503 | `import_model_off` | asking the model with no OpenRouter key |
| 502 | `import_model_failed` | the model can't be reached, fails, or answers with no mapping inside the rules |
| 409 | `import_changed` | accepting an import that would now add a different number of rows than its preview showed |
| 422 | `import_nothing` | accepting an import with no rows to add |
| 404 | `not_found` | a number the database's integer can't hold where a route takes an id, in the address, the query or a body (past 2⁶³ − 1 on SQLite, past 2³¹ − 1 on Postgres, where an id is bound as `::INTEGER`): no record can have it, so it is one that isn't there. Two handlers in `errors.py` answer it; a number that isn't an id, such as an `offset`, and the Accounting ids with a `le=MAX_ID` answer 422 first |
| 500 | `server_error` | anything else, an `OverflowError` or `DataError` that isn't the database's integer included; the message never includes a stack trace |

Every message the API can send is listed in `shared/cases.json` and translated in `tr.json`. A backend test fails on a new message that isn't listed.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **A number the database can't hold is a missing record, in one place.** SQLite raises `OverflowError` for a Python int past 2⁶³ − 1 before it looks for the row, which was a 500 on about 40 routes (`GET /api/invoices/99999999999999999999`). On Postgres the same request is a `DataError` ("integer out of range"): SQLAlchemy's psycopg dialect binds an Integer as `::INTEGER` (`render_bind_cast`), and psycopg sends a big number as `numeric`, so even an id between 2³¹ and 2⁶³ fails there. `errors.install` answers both, recognised by the database's own words, as the 404 "Not found." every missing record gets; any other `OverflowError` or `DataError` is raised again to `server_error` (a 500, and a test client sees it). One place covers the routes added later too, and `test_huge_ids.py` tries every integer in the OpenAPI schema (31 Dec 2026). The Postgres handler is tested with the error psycopg raises, not against a running Postgres (the reviewer found the gap; it was first written as "Postgres needs no handler", unrun). A body's link (`organization_id`) past the limit is a 404 rather than the 422 a missing one gets: only a hand-made request can send it. A number that is no id, an `offset`, is bounded in the schema (`le=MAX_ID`, a 422): no record is missing, the page is out of range.
- **The README is the starting point for newcomers.** It covers the product and the commands for running it. This architecture spec holds the full technical details.
- **Node and uv are installed once.** One command can only start Ordo if Node 24+ and uv are already there, and the very first run needs internet to install packages. After that, `npm run dev:local` runs offline; `npm run dev` needs the internet for Supabase.
- **Settings are checked before the database.** A server that starts with a working `DATABASE_URL` but no publishable key would migrate and seed the shared database, then fail every `/api/health`. Checking the sign-in settings first means a wrong setup changes nothing.
- **The database comes from the settings.** The team needs one shared database, so `npm run dev` and Render use Supabase. The tests need their own throwaway database and must never reach Supabase or need a secret, so test mode always means SQLite in the temp folder, whatever `.env` says. Local mode uses the same path for a developer working without the settings.
- **Migrations with Alembic.** The shared database holds the team's data, so it can't be rebuilt from `create_all` when a column changes. SQLite in the tests and local mode is made fresh each time, so it keeps `create_all`, and a test keeps the two equal.
- **`value_cents` is a 64-bit integer.** `INTEGER` is 32-bit on Postgres, which stops at $21,474,836.47, and values go up to $100 billion. Sums are cast back to it, since Postgres sums 64-bit integers as `numeric`.
- **Writes take turns on Postgres too.** SQLite's `BEGIN IMMEDIATE` makes writes wait for each other, which the renumbering of pipeline columns relies on. Postgres takes no such lock, so every write takes one advisory lock first. At a small team's pace the wait is too short to notice.
- **Companies are kept apart by the backend.** Every query filters by the request's company; row level security isn't used for it, since the backend connects as the owner and the tests run on SQLite (see [Decisions](companies.md#decisions)).
- **Row level security is on, and Supabase's Data API gets no rights.** Supabase publishes every table in `public` through its REST API, which answers anyone holding the publishable key, and the key is public. Ordo never uses that API: the backend reaches Postgres directly. So the first migration turns row level security on for every table, with no policies, and takes the `anon` and `authenticated` roles' rights away, now and for tables made later, where those roles exist.
- **Copilot calls OpenRouter with Python's own `urllib.request`.** It's one JSON request per step, with no streaming, so a client library would add nothing but a dependency. `httpx` stays a test-only package. The call runs in a worker thread with a 60-second timeout, so a slow model doesn't hold up the rest of the API.
- **The test guard covers the model too.** The tests must never call a real model or spend the key's limits, so test mode accepts only an OpenRouter address on this computer, where the tests run their own fake.
- **The books are opened at start, in a transaction of their own.** The team's database holds invoices and bills from before the journal, and every migration so far only changes the schema: writing rows is an application step, like the first start. A marked, single transaction means the opening runs once and never half. The cost is one write transaction on every start, which at this size is too short to notice.
- **One web service.** FastAPI serves the built frontend as well as the API, so there's one address, no cross-origin setup, and one free Render service.
- **`TZ` is Europe/Istanbul.** Render's servers run in UTC, which would make "today" (late deals, overdue follow-ups, the dashboard's months) turn over three hours late for the team.
- **The reset asks for the project ID, then the company, and keeps no backup on Supabase.** It replaces one company's data, for everyone in it, and other companies share the database, so it names the company by its name, typed, and changes no other. Before companies it replaced everyone's data, so it asks for something that can't be typed by habit and names the one project it will change: the Supabase project ID. It used to ask for the host, but the session pooler's host is shared by every project in a region, so typing it named no project. The ID is checked against both `DATABASE_URL` and `SUPABASE_URL` first, so a `.env` that mixes two projects is refused before anyone is asked. A file backup of a shared database on one developer's computer would be a copy of the team's data in the wrong place. Fonts are bundled with `@fontsource` packages, because they can't come from Google Fonts at run time. `npm run dev` installs missing packages by itself on the first run (see [Running it](#running-it)).
