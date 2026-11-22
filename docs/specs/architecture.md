# Architecture

How Ordo is built and run. Part of the [spec](../spec.md).

## Repo layout

```
package.json          npm workspaces root ("frontend"), all commands
scripts/dev.mjs       one-command start: installs packages on a fresh clone, then starts both
pyproject.toml        Python project "ordo"
uv.lock
shared/cases.json     validation, rounding and formatting cases that both test suites check
backend/
  ordo/
    main.py           app factory: routers, error handler, first-start check
    settings.py       settings from env (DB path, "today", test guard)
    errors.py         ApiError and the error shape
    db.py             engine, SQLite setup, metadata, first start, reset
    seed.py           sample data and the reset command
    crm/              the sales CRM, Ordo's first business area
      tables.py       every CRM table (SQLAlchemy Core)
      organizations.py, contacts.py, deals.py, activities.py, dashboard.py
                      each holds that area's models, rules, queries and routes
  tests/              pytest, one file per module
frontend/
  src/
    main.tsx          entry: fonts, styles, providers
    routes.tsx        every screen under the layout; the tests render it in memory
    api.ts            fetch wrapper and ApiError
    format.ts         money, date and text formatting, search folding and sorting
    i18n.ts           the interface language and t()
    theme.ts          light or dark mode: read, save, put on <html>; index.html sets it before the first paint
    locales/          en.json (count forms) and tr.json (Turkish)
    styles.css        Tailwind, brand tokens, focus ring
    ui/               pieces two or more areas use: layout, table, form dialog, fields, badges, states, tokens
    crm/              organizations/, contacts/, deals/, activities/, pipeline/, dashboard/
                      each holds its pages, its form and an api.ts (types, queries, Zod schema)
      testing.tsx     test helpers: a filled query cache, or the whole app on a fake backend
e2e/                  Playwright tests
design/               the dashboard design drafts
docs/                 this spec (spec.md and specs/), TECH_STACK, STATUS, REVIEW, and changes/<branch>/
data/                 ordo.db and its backups (git-ignored)
```

`README.md` is the course's guide and stays as it is.

**How the code is organised**, so it stays simple now and has room to grow:

- **Grouped by business area, not by technical layer.** Everything about deals lives in `crm/deals.py` on the backend and `crm/deals/` on the frontend: its models, rules, queries, routes, screens and form.
- **No service, repository or helper layers.** A route runs its queries directly. A function moves to a shared place only when a second area needs it.
- **Files are split when they become hard to read** (roughly 400 lines), not in advance.
- **Code that belongs to no area stays at the top level:** `settings`, `db` and `errors` on the backend; `api`, `format`, `i18n` and `ui` on the frontend.
- **Growth:**
  - A new business area, such as inventory or invoicing for the ERP, is a new folder next to `crm/` on both sides. It brings its own tables, routes and screens, plus a sidebar entry. Nothing in `crm/` has to move.
  - Moving to Supabase later changes `db.py` and `settings.py`. The queries are SQLAlchemy Core, so they carry over to Postgres. SQLite-only details (PRAGMAs, `BEGIN IMMEDIATE`) are kept in `db.py`.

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
| Dialogs, menus, selects, popovers | Radix UI primitives |
| Styling | Tailwind CSS, with the brand tokens as theme variables |
| Icons | lucide-react |
| Toasts | sonner |
| Dates | date-fns |
| Interface languages | i18next |
| Fonts, bundled | `@fontsource/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono` |
| Backend | Python 3.13 with FastAPI, uvicorn, Pydantic, SQLAlchemy Core, `email-validator` |
| Running both in dev | concurrently |
| Tests | Vitest + Testing Library, pytest + FastAPI TestClient, `@playwright/test` |

## Running it

| Command | What it does |
| --- | --- |
| `npm run dev` | Installs packages on a fresh clone. Starts the backend on port 8000 and the frontend on port 5173, and opens the browser at the dashboard. |
| `npm run seed` | Backs up the database, then resets it to the sample data. Works whether the app is running or not; a refresh shows the reset data. |
| `npm test` | Runs the backend, frontend and end-to-end tests, in that order. Fails if any test fails. |

- `scripts/dev.mjs` uses only Node's built-ins. It runs `npm install` if `node_modules` is missing. It then starts `uv run uvicorn ordo.main:app --port 8000` and `vite --open` with `concurrently`. `uv run` installs the Python packages itself.
- In dev, Vite proxies `/api` to the backend, so the browser only talks to one address.
- If a port is taken, startup stops with a message naming the port. Uvicorn does this itself, and Vite does too with `strictPort`.

## Data storage

- SQLite file at `data/ordo.db`. The path can be changed with `ORDO_DB_PATH`; the tests use this.
- Every connection sets `PRAGMA foreign_keys = ON`. `journal_mode = WAL` is also set, so reseeding and reading at the same time don't block each other.
- **First start.** A first start counts as done only when an `ordo_meta` row saying so has been written.
  - The schema, the sample data and that row are written in one transaction, so an interrupted first start leaves nothing behind.
  - On every start, the backend checks for that row. If it's missing, the first start never finished: the backend removes any half-made Ordo tables and runs the first start again.
  - If the row is there, the data is left alone, even when every table is empty because the user deleted everything. The empty states then show.
- **Reset.** `npm run seed` first copies the current database to `data/backups/ordo-YYYYMMDD-HHMMSS.db`, keeping the last five copies. It then replaces all data in one transaction, so an interrupted reset leaves the previous data as it was.
- **Test guard.** Test runs set `ORDO_ENV=test`. With that set, the backend refuses to start or reset unless `ORDO_DB_PATH` points into the system temp folder at a file named `ordo-test-*.db`. Tests can never open `data/ordo.db`.
- There are no migrations yet (`metadata.create_all`). A migration tool comes with the move to Supabase.
- "Today" is the local date of the machine. `ORDO_TODAY=YYYY-MM-DD` overrides it for tests. Every rule that mentions today goes through one function, and the frontend uses the server's today.

## API

JSON under `/api`. Lists return everything, because the volume is at most about 1,000 rows. List rows include the names of linked records, so tables need one request.

Each area's endpoints are listed in its own file. These belong to no area:

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Lets the frontend tell "backend down" from other errors, and gives the server's today |

Money goes over the wire as integer cents (`value_cents`, `expected_cents`), already rounded as in [Money and rounding](deals.md#money-and-rounding). Dates are `YYYY-MM-DD`, and datetimes are local ISO without a zone. Lists the server sorts by name come in SQLite's order; the screen sorts them again in the chosen language's alphabet.

**Errors** always have the same shape. FastAPI's default 422 body is replaced by a handler:

```json
{ "error": { "code": "validation_error", "message": "Check the highlighted fields.", "fields": { "email": "Enter a valid email address" } } }
```

| Status | Code | When |
| --- | --- | --- |
| 422 | `validation_error` | a data rule fails |
| 409 | `conflict` | a uniqueness rule fails (also fills `fields`) |
| 404 | `not_found` | the record doesn't exist |
| 403 | `read_only` | editing or deleting a `stage_change` |
| 500 | `server_error` | anything else; the message never includes a stack trace |

Every message the API can send is listed in `shared/cases.json` and translated in `tr.json`. A backend test fails on a new message that isn't listed.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **Node and uv are installed once.** One command can only start Ordo if Node 24+ and uv are already there, and the very first run needs internet to install packages. After that it runs offline. Fonts are bundled with `@fontsource` packages, because they can't come from Google Fonts at run time. `npm run dev` installs missing packages by itself on the first run (see [Running it](#running-it)).
