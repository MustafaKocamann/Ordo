# Plan: building the Ordo MVP

This plan turns [spec.md](../../spec.md) into work. It covers which files change, in what order the work happens, what could go wrong, and how each part is proved done. [intent.md](intent.md) says what success looks like; the spec says how it's built. This plan adds no new requirements. Where it seems to, the spec wins and this plan gets fixed.

The code is grouped by business area, as the spec's [repo layout](../../spec.md#repo-layout) describes. Each area keeps its models, rules, queries and routes together. There are no service, repository or helper layers, and a file is split only when it gets hard to read. The MVP has one area, `crm/`. Later ERP areas sit next to it.

## 1. Files that change

**N** = new, **M** = modified, **D** = deleted. Paths are from the repo root.

### Root

| File | | What it holds |
| --- | --- | --- |
| `package.json` | N | npm workspaces (`frontend`); scripts `dev`, `test`, `seed`, `test:backend`, `test:frontend`, `test:e2e`; root dev dependencies `concurrently` and `@playwright/test` |
| `package-lock.json` | N | lock file |
| `scripts/dev.mjs` | N | runs `npm install` if `node_modules` is missing, then starts backend and frontend with `concurrently`. Node built-ins only, about 30 lines. Ports aren't checked here: uvicorn and Vite (with `strictPort`) already stop with a clear message when a port is taken. |
| `pyproject.toml` | M | renamed to `ordo`; dependencies and minimum versions from TECH_STACK; a `dev` group with pytest and httpx; `backend/ordo` packaged; pytest settings |
| `uv.lock` | N | lock file |
| `main.py` | D | the `uv init` placeholder |
| `.gitignore` | M | add `node_modules/`, `frontend/dist/`, `data/`, `*.db-wal`, `*.db-shm`, `test-results/`, `playwright-report/` |
| `shared/cases.json` | N | the data rules (valid and invalid inputs with their messages) and the rounding cases. Read by both pytest and Vitest, so the backend and frontend can't drift. |

### Backend (`backend/ordo/`): 12 files

| File | | What it holds |
| --- | --- | --- |
| `__init__.py` | N | package marker |
| `main.py` | N | `create_app()`: includes `crm.router`, registers the error handler, serves `GET /api/health` (which also returns today's date, so the frontend uses the same "today"), and runs the first-start check on startup |
| `settings.py` | N | `ORDO_DB_PATH`, `ORDO_TODAY`, `ORDO_ENV`; `today()` and `now()`; the test guard (with `ORDO_ENV=test`, refuse any database that isn't `ordo-test-*.db` in the system temp folder) |
| `errors.py` | N | `ApiError` and the handler that gives every error the spec's `{error: {code, message, fields}}` shape, replacing FastAPI's default 422 body |
| `db.py` | N | engine and metadata; SQLite set up so schema changes run inside transactions; `foreign_keys` and WAL on every connection. Also `ensure_initialized()` (first start in one transaction, marked in `ordo_meta`, with `BEGIN IMMEDIATE`) and `reset(build)` (backup copy, then replace all data in one transaction). |
| `seed.py` | N | builds the sample data (fixed random seed, dates relative to `today()`); `python -m ordo.seed` calls `db.reset()` |
| `crm/__init__.py` | N | `router`: the five area routers, under `/api` |
| `crm/tables.py` | N | the four CRM tables and their indexes; the whole CRM schema in one place |
| `crm/organizations.py` | N | request and response models with their validation, list with counts, read, create, update, delete with unlink and its delete-impact count, and the routes |
| `crm/contacts.py` | N | the same for contacts, including setting `contact_deleted` on activities |
| `crm/deals.py` | N | the same for deals, plus the stage list and `GET /api/stages`, the stage-change rules, the same-organization check, `move` with column renumbering, `expected_cents()`, and `is_late` |
| `crm/activities.py` | N | models, timelines, create, edit, delete, follow-up done; `stage_change` entries are read-only; `record_stage_change()` for `deals.py` to call |
| `crm/dashboard.py` | N | `GET /api/dashboard`: every figure for a period, the funnel from stage history, follow-ups and recent activity |

Expected size: `deals.py` is the largest, at around 300–400 lines. If it outgrows that, the pipeline move can move to `crm/pipeline.py`.

### Backend tests (`backend/tests/`): one file per module

`conftest.py` sets `ORDO_ENV=test` and a temporary `ordo-test-*.db` before anything imports the app. It fixes `ORDO_TODAY`, provides a TestClient, and stops the whole run if the database path resolves to `data/ordo.db`. The test files are listed under [Proof](#4-proof).

### Frontend (`frontend/`)

| File | | What it holds |
| --- | --- | --- |
| `package.json`, `tsconfig.json`, `index.html` | N | workspace package and config |
| `vite.config.ts` | N | React and Tailwind plugins, `/api` proxy (port from env, so e2e can use its own), `strictPort`, `open: true`, Vitest settings (jsdom) |
| `src/main.tsx` | N | entry: fonts, styles, TanStack Query client, toaster, and the route list |
| `src/styles.css` | N | Tailwind, brand colour tokens, type scale, panel shadow, the `:focus-visible` ring |
| `src/api.ts` | N | `fetch` wrapper; turns the error shape into an `ApiError` with field messages; never calls `console.error` for expected 4xx |
| `src/format.ts` | N | the one money formatter (whole dollars, halves up), dates ("18 Nov 2026", "3 days ago", "12 days late"), and today from the server |
| `src/ui/AppLayout.tsx` | N | sidebar, skip link, focus to the page heading after a route change |
| `src/ui/DataTable.tsx` | N | search, sorting, `aria-sort`, URL state, row menu |
| `src/ui/FormDialog.tsx` | N | dialog, submit behaviour, server errors onto fields, and the unsaved-changes guard (`beforeunload`, `useBlocker`, "Discard changes?") |
| `src/ui/ConfirmDelete.tsx` | N | the delete dialog, showing the impact counts |
| `src/ui/fields.tsx` | N | text, combobox, date, money and percent fields |
| `src/ui/badges.tsx` | N | stage, late and follow-up badges |
| `src/ui/states.tsx` | N | empty state, error boundary, backend unreachable with retry, record not found, page not found |
| `src/crm/organizations/` | N | `OrganizationsPage.tsx`, `OrganizationPage.tsx`, `OrganizationForm.tsx`, `api.ts` (types, query hooks, Zod schema) |
| `src/crm/contacts/` | N | `ContactsPage.tsx` (with status filter), `ContactPage.tsx`, `ContactForm.tsx`, `api.ts` |
| `src/crm/deals/` | N | `DealsPage.tsx`, `DealPage.tsx` (with the stage selector), `DealForm.tsx`, `api.ts` (with the stages and `expectedCents()`) |
| `src/crm/activities/` | N | `Timeline.tsx`, `ActivityForm.tsx`, `api.ts` |
| `src/crm/pipeline/` | N | `PipelinePage.tsx` (board, columns, cards) and `board.ts`: moving a card in the cached columns, totals, and rollback, as plain functions that unit tests can call |
| `src/crm/dashboard/` | N | `DashboardPage.tsx` (figures, lists, period selector), `charts.tsx` (revenue, won and lost, funnel, open pipeline bar) and `api.ts` |

Unit tests sit next to the code they test, listed under [Proof](#4-proof). A piece goes into `ui/` only when two or more areas use it. Everything else stays in its area's folder.

### End-to-end tests (`e2e/`)

| File | | What it holds |
| --- | --- | --- |
| `playwright.config.ts` | N | installed Chrome (`channel: "chrome"`). `webServer` starts the backend on 8001 and the frontend on 5174 with `ORDO_ENV=test`, a temporary `ordo-test-*.db` and a fixed `ORDO_TODAY`. `reuseExistingServer: false`, so tests never attach to a running copy of the app. One worker, because tests share a database. |
| `global-setup.ts` | N | stops the run unless the test database path passes the guard, and records a fingerprint (size, modified time, hash) of `data/ordo.db`. It returns the teardown, which fails the run if `data/ordo.db` changed and deletes the test database. |
| `fixtures.ts` | N | the console-error fixture every test uses; `reseed()`, which passes the test database path explicitly; the browser clock set to the same "today" |
| `*.spec.ts` | N | listed under [Proof](#4-proof) |

### Docs

| File | | What changes |
| --- | --- | --- |
| `docs/STATUS.md` | M | after every phase: what's done, how to run it, anything found |
| `docs/spec.md` | M | only if a decision changes during the build, for example the chosen dashboard draft |
| `README.md`, `docs/intent.md` | none | `README.md` is the course's guide and stays as it is |

## 2. Order of work

Each phase ends with:
- its tests passing and `npm test` green,
- the app checked in the browser with no console errors,
- `docs/STATUS.md` updated.

Phases 3 to 6 each deliver a working slice: the backend module, its screens and its e2e tests together.

**Dependency order.** Each step uses only what an earlier step built:
- settings and errors come before the database;
- the database and schema come before the seed;
- the stage list comes before the seed, which writes deals at every stage;
- organizations and contacts come before deals, because the deal form picks from both;
- deals come before the pipeline and the dashboard, which read them.

Shared screen pieces (`api.ts`, `format.ts`, `states.tsx`) are built in the first phase that uses them, not left for later.

### Phase 0: Decisions before code

- **Dashboard draft:** pick one of the three drafts in `design/dashboard/`, and record the choice in the spec. It's needed by phase 6, so it doesn't hold up phases 1 to 5.
- **Spec concerns:** confirm the defaults for concerns 3–10, or change them. The build uses the defaults until told otherwise.

*Done when:* the draft is chosen. The concerns can be settled at any point before phase 8.

### Phase 1: Skeleton

1. **Python project:**
   - Rename the project in `pyproject.toml` and add the dependencies and the dev group.
   - Delete the root `main.py`.
   - `uv sync`.
2. **npm workspace:** root `package.json` with the `frontend` workspace; `npm install`.
3. **Backend:**
   - `settings.py` with the test guard, then `errors.py`, then `main.py` with `/api/health`.
   - `test_settings.py` and `test_errors.py`.
4. **Frontend:**
   - `main.tsx` with the routes as empty pages.
   - `AppLayout`, `styles.css` and the fonts.
   - `api.ts`, the fetch wrapper. The first screens already call `/api/health`.
   - In `states.tsx`: the not-found page, the error boundary, and the "can't reach" panel. Every later page sits inside these.
   - `api.test.ts`.
5. **Running and testing:**
   - `scripts/dev.mjs` and `npm run dev`.
   - `npm test` running all three levels.
   - The Playwright config, `global-setup.ts` and the console-error fixture. These come before any test that writes data.
6. **STATUS:** `docs/STATUS.md` gets "how to run" and the prerequisites (Node, uv, Google Chrome for tests).

*Done when:*
- On a fresh clone on Windows, `npm run dev` opens the browser on an empty dashboard.
- `npm test` passes with one smoke test per level.
- A test run pointed at `data/ordo.db` stops before touching it.

### Phase 2: Data

1. **Schema:** `crm/tables.py`.
2. **Database:** `db.py` with transactional schema changes, `ordo_meta`, `ensure_initialized()` and `reset()`.
3. **Stages and money:** `crm/deals.py` starts here, with the stage list, `GET /api/stages` and `expected_cents()`. The seed needs the stages and their default probabilities. The rest of `deals.py` comes in phase 4.
4. **Shared cases:** `shared/cases.json` with every data rule and every rounding case.

   Expected revenue per deal is `(value_cents × probability + 50) // 100`, so half a cent rounds up. For example, $123.45 at 10% gives 1,234.5 cents, which becomes $12.35. Totals add up the already-rounded cents, and screens round to whole dollars once, also with halves up. See the spec's [Money and rounding](../../spec.md#money-and-rounding).
5. **Sample data:** `seed.py` with the full sample data and stage history; `npm run seed`.
6. **Formatting:** `format.ts`, checked against the rounding cases. The tables in phase 3 already show money and dates.
7. **Tests:** `test_db.py`, `test_seed.py`, the rounding part of `test_deals.py`, `format.test.ts`, and the restart, reseed and first-start parts of `start.spec.ts`.

*Done when:*
- The seed's guarantees hold in tests.
- A restart keeps the data.
- `npm run seed` brings the sample data back and leaves a backup first.
- A first start stopped partway is completed in full by the next start.
- Deleting every record doesn't bring the sample data back.

### Phase 3: Organizations and contacts

1. **Backend:** `crm/organizations.py` and `crm/contacts.py`, with their rules, delete impact and unlink. Organization pages list their deals straight from the deals table, so they don't wait for phase 4.
2. **Shared screen pieces:** `DataTable`, `FormDialog`, `ConfirmDelete`, `fields`, `badges`, and the "record not found" state in `states.tsx`.
3. **Screens:**
   - Organizations: table, page and form.
   - Contacts: table with status filter, page and form. The contact's timeline is added in phase 4.
4. **Tests:** `test_organizations.py`, `test_contacts.py`, the first rows of `crm/cases.test.ts`, `FormDialog.test.tsx`, `DataTable.test.tsx`, and the organizations and contacts e2e specs.

*Done when:* criteria 2 and 3 in the intent pass for organizations and contacts, and a form can be completed by keyboard alone.

### Phase 4: Deals and activities

1. **Backend:**
   - `crm/deals.py`: stages, stage-change rules, the same-organization check, `expected_cents()`.
   - `crm/activities.py`: timelines, links to a contact, a deal or both, follow-ups, read-only stage changes.
2. **Screens:**
   - The deals table with the Late badge, and the deal page with the stage selector.
   - The deal form, with the contact picker limited to the deal's organization.
   - The timeline and the activity form on deal and contact pages.
3. **Tests:** the rest of `test_deals.py`, `test_activities.py`, the deals and activities rows of `crm/cases.test.ts`, `DealForm.test.tsx`, `ActivityForm.test.tsx`, and the deals and activities e2e specs. The activities spec checks the dashboard part (follow-ups, recent activity) in phase 6.

*Done when:*
- Criterion 5 passes.
- Criterion 2 passes for deals.
- Deleting a contact or deal leaves activities as the spec describes.

### Phase 5: Pipeline

1. **Backend:** `move` in `crm/deals.py`, with renumbering of both columns.
2. **Board:** `PipelinePage.tsx` and `board.ts`.
3. **Dragging:** dnd-kit sortable across and within columns, with keyboard dragging and announcements.
4. **Updates:** an optimistic move with immediate totals, and rollback with a toast on failure.
5. **Tests:** the move part of `test_deals.py`, `board.test.ts`, and `pipeline.spec.ts`. The half-cent check covers the card, column, board and deal page here. The dashboard figure is added in phase 6.

*Done when:* criterion 4 passes, by mouse and by keyboard, including after a refresh.

### Phase 6: Dashboard

1. **Endpoint:** `crm/dashboard.py`, checked against a hand-computed fixture for all three periods.
2. **Screen:** the chosen draft in `DashboardPage.tsx` and `charts.tsx`, built with Recharts. It has:
   - the revenue chart front and centre,
   - the won-and-lost bar chart and the trapezoid funnel,
   - the figures, follow-ups and recent activity,
   - the period selector kept in the URL,
   - a text alternative for every chart.
3. **Tests:** `test_dashboard.py`, `charts.test.tsx`, `dashboard.spec.ts`, and the dashboard parts left over from the pipeline and activities specs.

*Done when:*
- Criteria 6 and 8 pass for the dashboard.
- A won deal or a new follow-up shows up on it.

### Phase 7: Empty states, error states and polish

1. **States:** check that every empty and error state in the spec is in place, and add any that are missing. Most arrive with their screens in phases 1 and 3–6. Then write `forms.spec.ts` and `states.spec.ts`.
2. **Polish:** a pass over every screen against the brand skill, the contrast tokens and the keyboard rules. The dashboard and the pipeline come first.

*Done when:* criterion 7 passes, and every screen has been checked by eye at 1280 and 1440 px.

### Phase 8: Proof and hand-over

1. **E2E coverage:** `keyboard.spec.ts` and `console.spec.ts`, which need every screen, then fill any gap so that every success criterion has a test.
2. **Fresh clone:** run `npm test` from a fresh clone.
3. **Manual walk-through (criterion 9):** one pass with the console open and one using only the keyboard.
4. **STATUS:** record the date and anything found in `docs/STATUS.md`.

*Done when:* all nine success criteria are met and recorded.

## 3. Risks

| Risk | What could happen | How it's handled |
| --- | --- | --- |
| **The structure grows in the wrong direction** | Helpers, layers and tiny modules creep back in "for later". Or the opposite: `crm/deals.py` grows into one huge file. | Follow the spec's rules on organising code. Check during each phase's review: a new file needs a reason (a second user, or a file past roughly 400 lines). Shared code moves to `ui/`, `format.ts` or the backend top level only when a second area needs it. |
| **Tests delete or change real data** | A test, `reseed()` or `npm run seed` reaches `data/ordo.db`. This could happen because `ORDO_DB_PATH` was missing, a script ran with the wrong environment, or Playwright attached to the app running on port 8000. The salesperson's data would be wiped. | Several layers, so one mistake isn't enough:<br>1. Every test runner sets `ORDO_ENV=test` and a temporary `ordo-test-*.db` before the app is imported.<br>2. With `ORDO_ENV=test`, `settings.py` refuses any other database.<br>3. `conftest.py` and `global-setup.ts` stop the run if the path is `data/ordo.db`.<br>4. `reseed()` passes the path explicitly.<br>5. Tests use their own ports and never reuse a running server.<br>6. The teardown fails the run if `data/ordo.db` changed at all.<br>7. `npm run seed` keeps a backup.<br>The guards have tests of their own. |
| **An interrupted first start leaves Ordo empty for good** | The window, terminal or machine stops after the tables are created but before the sample data is written. A "seed if there are no tables" rule then never seeds again. | The first start counts as done only when the `ordo_meta` row is written. Schema, seed and that row go in one transaction, so a stop leaves nothing half-made. On every start, a missing row means "not finished": half-made tables are dropped and the first start runs again. `BEGIN IMMEDIATE` stops two processes doing it at once. A marked database is never reseeded automatically, even if empty. A reset is one transaction too. |
| **SQLite schema changes escape the transaction** | Python's `sqlite3` driver, in its default mode, doesn't open a transaction before `CREATE TABLE`. The first-start fix would then silently not work. | Configure the driver in `db.py` as SQLAlchemy's SQLite docs describe for transactional DDL. A test fails the seed partway and checks that no CRM table is left behind. |
| **Rounding differs between backend and frontend** | Python's `round()` rounds halves to even (`round(2.5) == 2`), while JavaScript rounds halves up. Figures then differ by a cent or a dollar between screens. | Integer cents everywhere and `(x × p + 50) // 100` on both sides. Never `round()` or float maths for money. One display formatter with `roundingMode: "halfExpand"`. Both suites check the rounding cases in `shared/cases.json`. |
| **The repo lives in OneDrive** | OneDrive syncs `node_modules`, `.venv` and the SQLite file while they change, which can lock files or damage the database's WAL files | Test databases go in the system temp folder. If problems appear with `data/`, move the repo outside OneDrive. Say so in `docs/STATUS.md`. |
| **Windows process handling** | `npm`, `uv` and `vite` are `.cmd` files on Windows. Child processes can survive Ctrl+C and keep ports busy. | Start everything through `concurrently` with `--kill-others`. Test `npm run dev` and `npm test` on Windows first; this machine is Windows. |
| **Validation drifts between Zod and Pydantic** | The form accepts something the API refuses, or shows different wording | Each area's Zod schema and Pydantic models use the same messages. Both test suites check every rule in `shared/cases.json`. |
| **Drag and drop across columns** | Multi-column sorting with keyboard support and optimistic updates is the hardest UI. Cards can jump, totals can lag, or a failed save can leave the board wrong. | Follow dnd-kit's multi-container pattern. The server returns both renumbered columns, and the cache takes that response. `board.ts` is unit-tested; e2e tests drag by mouse and keyboard, then refresh. |
| **"Today" differs between server, browser and tests** | Late badges, overdue follow-ups and month boundaries disagree, or tests pass only on some days | One `today()` in `settings.py`, overridable with `ORDO_TODAY`. The frontend takes today from `/api/health`. Playwright sets the browser clock to the same date. |
| **Dashboard figures are wrong unnoticed** | The figures look plausible but don't match the data | Compute everything in `crm/dashboard.py`. Check every figure against a hand-worked fixture. An e2e test changes data and checks the figures move. |
| **The funnel doesn't fit a chart library** | Recharts' `Funnel` may not support the spec's widths, gaps and side labels | Try Recharts with a custom shape first. Otherwise draw it as a small SVG inside `charts.tsx`; the drafts already contain the geometry. |
| **The console-error rule is too strict in development** | Libraries print development warnings, or the "can't reach" test logs browser network errors | The fixture fails only on `console.error`, `pageerror` and the app's own failed files, with the one documented exception. Warnings are fixed in phase 7. |
| **Library versions** | The minimum versions in TECH_STACK haven't been checked against the registries. Majors with breaking changes behave differently from older examples (Zod 4, Recharts 3, React Router 7, Tailwind 4). | Install the latest in phase 1 and lock them. Read each library's current docs. If a minimum turns out wrong, correct TECH_STACK. |
| **Shared test database** | Tests depend on each other's leftovers, or run slowly | One worker; `reseed()` before each spec file; each test creates the records it changes, with unique names. |
| **Unsaved-changes guard in tests** | `beforeunload` dialogs block Playwright navigation | Handle the dialog explicitly in the tests that check it. Elsewhere, no form is left dirty. |
| **Scope and polish time** | The first-look polish gets squeezed at the end | The dashboard and pipeline get their own phases, and phase 7 starts with them. There's no deadline, so quality decides when a phase is done. |

## 4. Proof

`npm test` runs all three levels and fails if any test fails. Every test uses its own database and a fixed "today", so it never touches real data. These lists are the minimum. Tests can be added at any time, but none of these can be dropped without updating this plan.

### Backend unit tests (pytest, `backend/tests/`)

| File | Proves |
| --- | --- |
| `test_db.py` | **First start:** a new database is created, seeded and marked. A first start that fails partway leaves no CRM table, and the next start completes it in full. Tables without the `ordo_meta` row are rebuilt. A marked database is left alone, even when emptied. Two starts at once don't both seed. Schema changes really are inside the transaction.<br>**Reset:** a backup is written first, and only the last five are kept. A reset that fails partway leaves the old data exactly as it was. |
| `test_settings.py` | **Test guard:** with `ORDO_ENV=test`, `data/ordo.db`, any path outside the temp folder, and any file not named `ordo-test-*.db` are refused before anything is opened. Without `ORDO_ENV=test`, the normal path works.<br>**Today:** `ORDO_TODAY` sets `today()`. |
| `test_errors.py` | Every error has the spec's shape and code (422, 409, 404, 403, 500), and a 500 never includes a stack trace |
| `test_organizations.py` | Its rows of `shared/cases.json`; name unique ignoring capitals and spaces (409); list counts and open value; read with contacts and deals; update; delete keeps contacts and deals unlinked; delete-impact counts match what then happens |
| `test_contacts.py` | Its rows of `shared/cases.json`; status lead by default; organization optional; email unique ignoring capitals (409); delete keeps deals with no main contact and activities with `contact_deleted` set |
| `test_deals.py` | **Rules:** its rows of `shared/cases.json`; organization required; main contact at the deal's organization, checked only when a link changes; a deal whose organization was deleted must get one on its next edit; `is_late`.<br>**Stages:** order and default probabilities 10/30/60/80/100/0. A stage change sets the default probability unless the probability was changed in the same save. Won or Lost sets the close date to today unless it was changed in the same save. One `stage_change` entry per change.<br>**Move:** within and across columns, positions 0…n−1 in both columns, new deals at the top.<br>**Rounding:** every rounding case in `shared/cases.json`, including half a cent rounding up ($123.45 at 10% → 1,235 cents), column totals adding up exactly to the board total, and large values staying exact.<br>**Delete:** activities kept with `deal_deleted` set. |
| `test_activities.py` | Its rows of `shared/cases.json`; needs a contact or a deal; contact at the deal's organization when both are given; "when it happened" not in the future; done needs a follow-up date, and clearing the date clears done; timelines newest first, including stage changes; an activity linked to both is in both timelines; `stage_change` entries can't be edited or deleted (403); orphans stay in recent activity and follow-ups |
| `test_dashboard.py` | On a small hand-worked fixture: revenue won, deals won, win rate (and none when nothing closed), open pipeline, expected revenue, overdue count, monthly series for all three periods, funnel values, counts and shares (deals created at a later stage and lost deals counted correctly), follow-up groups, recent activity order and limit |
| `test_seed.py` | Amounts per record type; every stage present; 6–8 late deals; overdue, today and upcoming follow-ups; main contacts at their organizations; stage history consistent with each deal's stage; no orphans; the same output for the same "today" |

### Frontend unit tests (Vitest, next to the code)

| File | Proves |
| --- | --- |
| `src/format.test.ts` | Money: whole dollars with halves up ($301.50 → $302, $301.49 → $301), `$12,500`, `$1.2M`; dates: "18 Nov 2026", "3 days ago", "12 days late" |
| `src/api.test.ts` | The error shape becomes an `ApiError` with field messages; expected 4xx responses never call `console.error` |
| `src/crm/cases.test.ts` | Every area's Zod schema gives the same verdict and message as the backend for every rule in `shared/cases.json`, and `expectedCents()` matches every rounding case |
| `src/ui/FormDialog.test.tsx` | Save stays enabled; pressing it on an invalid form saves nothing, shows every message, announces the count and focuses the first invalid field; server field errors land on their fields without losing input; closing a dirty form asks first |
| `src/ui/DataTable.test.tsx` | Search across text columns, sort and reverse, `aria-sort`, URL state |
| `src/crm/deals/DealForm.test.tsx` | Changing the stage fills in the default probability unless one was typed; Won or Lost sets the close date to today; the contact picker only offers the organization's contacts and clears when the organization changes |
| `src/crm/activities/ActivityForm.test.tsx` | Contact and deal pickers limited as the spec says; Done only appears with a follow-up date |
| `src/crm/pipeline/board.test.ts` | Moving within and across columns; totals and expected revenue for open deals only; probability shown at the new stage's default; rollback restores the exact previous order |
| `src/crm/dashboard/charts.test.tsx` | Funnel band widths proportional to value, with the one-fifth minimum; labels and shares; every chart has a text alternative |

### End-to-end tests (Playwright, `e2e/`)

Every test runs with the console-error fixture, so any console error fails it.

| Spec file | Intent criterion | Proves |
| --- | --- | --- |
| `start.spec.ts` | 1, 2 | The app opens on the dashboard with sample data on every screen. Changes survive a backend restart. `npm run seed` brings back the sample data. A backend killed during its first start comes back with the full sample data, not an empty app. |
| `organizations.spec.ts` | 2, 3 | Add, search, sort, edit and delete; the delete dialog's wording; contacts and deals kept and unlinked; the organization page lists its contacts and deals; changes survive a refresh |
| `contacts.spec.ts` | 2, 3 | Add a lead, a qualified contact and a customer; filter by status; the contact page shows the organization and timeline; delete keeps deals and activities as the spec says |
| `deals.spec.ts` | 2, 3 | Add, search, sort, edit and delete; the Late badge; the deal page shows organization, contact and timeline |
| `pipeline.spec.ts` | 4 | Dragging to another column changes stage and probability, and the deals list shows both. Dragging higher and lower within a column works, and positions survive a refresh. Totals update on drop. A deal added from a column starts at that stage. Late cards stand out. A deal with half a cent of expected revenue shows the same rounded figure on its card, column, board, deal page and dashboard. |
| `activities.spec.ts` | 5 | Log a note, call and email on a contact and on a deal; an activity linked to both is in both timelines, newest first; a stage change appears in the timeline and recent activity; edit and delete an activity; a follow-up appears on the dashboard and clears when done |
| `dashboard.spec.ts` | 6, 8 | The figures match the seeded data; winning a deal and adding a follow-up change them; the period switch changes the monthly charts; the line chart, bar chart and funnel render |
| `forms.spec.ts` | 7 | Invalid input shows messages next to fields and saves nothing; the API refuses invalid data sent directly; a duplicate name shows the server's message on the field; closing, leaving or refreshing with unsaved changes asks first |
| `states.spec.ts` | 7 | Every empty state in the spec appears; with the backend stopped, the "can't reach" panel shows and recovers on retry; a failed save rolls back with a toast; a missing record and an unknown address show their pages |
| `keyboard.spec.ts` | 7, 9 | Without the mouse: tab through every screen with the focus ring visible on each focused element; create a deal; move a card across and within columns; log an activity and mark its follow-up done; delete through the confirm dialog; focus lands where the spec says after each step |
| `console.spec.ts` | 9 | Visit every route and open every dialog, so screens no other test reaches are checked for console errors |
| *global setup* | all | Every run: the test database passes the guard before any test starts, and `data/ordo.db` is byte-for-byte unchanged after the last one |

### Manual proof (criterion 9)

Before the MVP is called done, someone uses it end to end in Chrome the way a salesperson would. They go through every section and every action, check each screen by eye at 1280 and 1440 px, do one pass with the console open and one using only the keyboard, and record the date and anything found in `docs/STATUS.md`. Passing tests is necessary, but it isn't enough.
