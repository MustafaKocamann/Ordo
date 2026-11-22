# Ordo

This is the description of Ordo as it is today: the problem it solves, what it does, how it's built, and how we know it works. It is the main source for the product. Every change updates it in the same branch, so it always describes the product as it stands. How a change came about (its intent and its plan) lives in that change's folder under `docs/changes/`.

## Contents

- [Problem](#problem)
- [What Ordo is](#what-ordo-is)
- [Who uses it](#who-uses-it)
- [Constraints](#constraints)
- [Not in Ordo yet](#not-in-ordo-yet)
- [Quality bar](#quality-bar)
- [Decisions](#decisions)
- [Architecture](#architecture)
- [Data model](#data-model)
- [Business rules](#business-rules)
- [API](#api)
- [Frontend](#frontend)
- [Visual design](#visual-design)
- [Sample data](#sample-data)
- [Testing](#testing)

## Problem

A small wholesale and manufacturing business keeps track of its trade customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## What Ordo is

Ordo is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for one person, running on their own computer. Think of it as a private Salesforce that does the everyday CRM essentials really well. It feels sharp, modern and professional, and is a pleasure to use.

### Five sections

- **Dashboard**, the landing page: how sales are going at a glance. Deals won and revenue won month by month over a period the user picks, the open pipeline and its expected revenue, a sales funnel showing how much value reaches each stage, recent activity, and the follow-ups that are coming up or overdue. See [Dashboard](#dashboard).
- **Pipeline:** the deals as cards on a board, one column per stage. Dragging a card to another column changes the deal's stage; dragging it within a column changes its place, and it stays where it was dropped. A new deal can be added straight into a column. The board and each column show their totals, which change as soon as a card moves. See [Pipeline](#pipeline).
- **Deals:** the potential sales, with each one's stage, value and close date. A deal still open after its close date stands out.
- **Contacts:** the people we deal with, including leads and customers, with a filter by status.
- **Organizations:** the companies we do business with, with their contacts and deals.

Every table has a search box, columns sorted by clicking their headings, a way to add a new record, and edit and delete on each row. Each record opens on its own page with the records linked to it. Contacts and deals have a timeline of everything that happened with them, where activities are logged.

### Four kinds of record

- **Organization:** a company we do business with. Name, website, industry and notes. It has many contacts and many deals.
- **Contact:** a person we deal with. Name, email, phone, job title, the organization they belong to, and a status: lead, qualified or customer. A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal:** a potential sale. Name, its organization and main contact, its stage (New, Qualified, Proposal, Negotiation, Won or Lost), its value in US dollars, its probability of close, and its expected or actual close date. A new deal must have an organization; the main contact is optional. Either can become empty later if the linked record is deleted.
- **Activity:** something that happened, or needs to happen, with a contact or a deal. A note, call or email, linked to a contact, a deal or both, with a description, when it happened, and optionally a follow-up date and whether it's done. Ordo also writes an activity by itself each time a deal changes stage.

The exact fields are in [Data model](#data-model), and the rules in [Business rules](#business-rules).

## Who uses it

- One salesperson at a small wholesale and manufacturing business, using Ordo on their own computer every day. The rest of the sales team joins later.
- Volume is hundreds of records per table over a year (about 100 to 1,000). Tables load all their data at once and stay fast, with no server-side paging.
- No other systems are involved.

## Constraints

- The technology in [TECH_STACK.md](TECH_STACK.md).
- It runs locally with one documented command that works on Mac, Linux and Windows, and needs no internet connection to use.
- Every change is kept: it's still there after a browser refresh, and every time the app starts.
- One documented command resets the data to the sample data, to start again from scratch.
- Quality comes before speed.
- Light mode by default, with a dark mode the user can choose, for a laptop or desktop screen.

## Not in Ordo yet

These are left out on purpose. A change that adds one starts with its own intent.

- Sign-in, user accounts, several people sharing the same data, or a record of who did what.
- Making Ordo available beyond the computer it runs on.
- Following the device's own dark mode setting, or a layout for phones.
- AI features.
- Email, calendar or phone integrations. Plain `mailto:` and `tel:` links are fine; they hand off to the computer's own apps.
- Currencies other than US dollars.
- Reports beyond the dashboard.
- Tags or custom fields.
- Changing the pipeline stages.
- Importing or exporting data.

## Quality bar

Ordo meets each of these, and every change keeps them true. The test that matters most is the first look: someone seeing Ordo for the first time, on the dashboard and the pipeline, should be impressed. Where a trade-off is needed, polish on those two screens comes first, without breaking anything below.

1. Someone non-technical can start Ordo with the one documented command, open it in a browser and land on the dashboard, with sample data on every screen.
2. Organizations, contacts and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. Deleting asks first, says what will happen to linked records, and keeps them unlinked as in [Deleting](#deleting). The reset command brings back the sample data.
3. Contacts can be filtered by status, and each record's page shows the records it's linked to.
4. Dragging a deal to another column on the pipeline changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column, including higher or lower in its own column, stays there after a refresh. The board's and the columns' totals and expected revenue change as soon as the card moves. A deal added in a column starts at that stage, and late deals stand out.
5. An activity or follow-up logged on a contact or deal appears in its timeline, newest first, and so does an entry for each change of stage. An activity linked to both a contact and a deal appears in both timelines. Follow-ups show on the dashboard as upcoming or overdue until they're marked done.
6. The dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. Changing the period of the monthly charts updates them.
7. Every data rule is enforced by both the forms and the backend: an invalid form can't be saved and says what's wrong next to each field, and invalid data sent straight to the API is refused. Leaving a form with unsaved changes asks first. Every empty state and error state appears when it should, and none of them is a blank or broken screen.
8. Every screen is sharp, modern and professional, and follows the brand, in light and in dark mode. The dashboard is visually stunning, with a line chart, a bar chart and a visual of the pipeline.
9. Someone uses it end to end in a real browser, the way a salesperson would: every section and every action, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough. A change that alters what the user sees gets the same check on what it changed, recorded in `docs/STATUS.md` with the date and anything found.
10. The **Theme** switch on every page changes Ordo between light and dark at once, across every section, dialog, chart and message, and the choice is still there after a refresh and after a restart. Light mode looks exactly as it did before dark mode existed, apart from the switch.

## Decisions

Choices that shape the behaviour described below, with the reason for each.

- **Node and uv are installed once.** One command can only start Ordo if Node 24+ and uv are already there, and the very first run needs internet to install packages. After that it runs offline. Fonts are bundled with `@fontsource` packages, because they can't come from Google Fonts at run time. `npm run dev` installs missing packages by itself on the first run (see [Running it](#running-it)).
- **Stage colours.** The brand gives five colours, but there are six stages. Raspberry means "highlight or alert", and white text on Cerulean (≈4.0:1) or Raspberry (≈3.6:1) fails WCAG AA for normal text. So New gets Sea Mist, the brand's own neutral, and the others get Cerulean (Qualified), Marigold (Proposal), Coral (Negotiation), Sea Green (Won) and Raspberry (Lost). The Late marker also uses Raspberry, which never collides with Lost because only open deals can be late. Small text on these fills uses the darker tones in [Colour tokens](#colour-tokens).
- **Same-organization rules are checked only when a link changes.** A deal's main contact, and the contact on an activity linked to both, must be at the deal's organization. A contact can later move, and an organization can be deleted, so checking on every save could make fixing a deal's value fail because of a contact who moved months ago. The rule is checked only when the organization or contact on that record changes. A deal left with no organization must get one the next time it's edited.
- **Won and Lost get today's close date.** A deal dragged to Won would otherwise keep its expected date, which puts the revenue in the wrong month. Moving a deal into Won or Lost sets its close date to today; the user can still edit it. Moving it back out keeps the date, which can make the deal late straight away.
- **Stage history is stored.** "How much value reaches each stage" needs to know which stages each deal went through, including deals later lost. Stage changes are stored as activities, which the timeline needs anyway. The sample data includes believable history.
- **The Won and Lost columns show every closed deal.** At this volume (up to about 1,000 deals) that's fine; each column scrolls on its own. A time filter for closed columns is for later.
- **"When it happened" can't be in the future.** Things still to do are follow-ups. Otherwise a future-dated note would sit at the top of recent activity.
- **Refresh and closing the tab use the browser's own dialog.** Browsers only allow their generic "Leave site?" dialog for those. Ordo's own dialog is used everywhere else.
- **Languages.** A Turkish browser opens Ordo in Turkish; any other opens it in English. The sample data stays in English, since it's data, not interface. Money stays in US dollars, written the Turkish way in Turkish. English text is the key to its translation, so it changes only on purpose, and every English test checks it.
- **A deal's value goes up to $100 billion.** Above that, the database, the browser and value × probability can no longer all stay exact.
- **Dark mode colours.** The brand gives dark mode its page (`#04232E`), black panels and Sea Mist ink, and says to lighten the bright colours for small text on dark. The lighter text tones and the dark tints are Ordo's own, each checked at 4.5:1. Two choices go beyond the brand, for readability. Dialogs, menus and toasts sit on a lighter `raised` surface, because a black dialog over the dimmed dark page barely stands out (≈1.1:1). And panels have no shadow in dark mode, since a shadow can't show on black. Fills that carry text keep their light-mode colour and text in both modes, so the stage colours read the same.
- **Dark mode is chosen, never followed.** Light is the default, and Ordo ignores the device's own dark setting. The user picks the mode with the Theme switch.

## Architecture

### Repo layout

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
docs/                 this spec, TECH_STACK, STATUS, REVIEW, and changes/<branch>/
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

### Libraries

Popular, well-supported libraries are used for anything a mature one does well. [TECH_STACK.md](TECH_STACK.md) has the exact package names and minimum versions. If it and this table ever disagree, TECH_STACK wins.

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

### Running it

| Command | What it does |
| --- | --- |
| `npm run dev` | Installs packages on a fresh clone. Starts the backend on port 8000 and the frontend on port 5173, and opens the browser at the dashboard. |
| `npm run seed` | Backs up the database, then resets it to the sample data. Works whether the app is running or not; a refresh shows the reset data. |
| `npm test` | Runs the backend, frontend and end-to-end tests, in that order. Fails if any test fails. |

- `scripts/dev.mjs` uses only Node's built-ins. It runs `npm install` if `node_modules` is missing. It then starts `uv run uvicorn ordo.main:app --port 8000` and `vite --open` with `concurrently`. `uv run` installs the Python packages itself.
- In dev, Vite proxies `/api` to the backend, so the browser only talks to one address.
- If a port is taken, startup stops with a message naming the port. Uvicorn does this itself, and Vite does too with `strictPort`.

### Data storage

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

## Data model

All tables have `id INTEGER PRIMARY KEY` and also `created_at` and `updated_at` (local ISO datetime, set by the backend). Text is trimmed before saving, and empty optional text is stored as `NULL`.

### organizations

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| name_key | TEXT NOT NULL UNIQUE | lower-case name with runs of spaces collapsed; backs "no two organizations share a name" |
| website | TEXT | valid http(s) address; `https://` is added if the user leaves it out |
| industry | TEXT | free text; the form suggests industries already in use |
| notes | TEXT | |

### contacts

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| email | TEXT | valid address |
| email_key | TEXT UNIQUE | lower-case email; several NULLs allowed |
| phone | TEXT | digits, spaces and `+ - ( )` only, at least one digit |
| job_title | TEXT | |
| organization_id | INTEGER NULL → organizations, ON DELETE SET NULL | |
| status | TEXT NOT NULL | `lead`, `qualified` or `customer`; default `lead` |

### deals

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| organization_id | INTEGER NULL → organizations, ON DELETE SET NULL | required whenever it's set or changed through the API (see [Decisions](#decisions)) |
| contact_id | INTEGER NULL → contacts, ON DELETE SET NULL | main contact, optional |
| stage | TEXT NOT NULL | `new`, `qualified`, `proposal`, `negotiation`, `won`, `lost` |
| value_cents | INTEGER NOT NULL | 0 to $100 billion in cents |
| probability | INTEGER NOT NULL | 0 to 100 |
| close_date | TEXT NOT NULL | `YYYY-MM-DD` |
| position | INTEGER NOT NULL | place within its stage column, 0 = top |

### activities

Stage changes are stored here too, as read-only entries, so timelines and recent activity come from one table.

| Column | Type | Rules |
| --- | --- | --- |
| kind | TEXT NOT NULL | `note`, `call`, `email`, or `stage_change` (system only) |
| description | TEXT NOT NULL | for `stage_change`, generated in English: "Moved from Proposal to Negotiation" |
| happened_at | TEXT NOT NULL | local ISO datetime, not in the future |
| contact_id | INTEGER NULL → contacts, ON DELETE SET NULL | |
| deal_id | INTEGER NULL → deals, ON DELETE SET NULL | |
| contact_deleted | INTEGER NOT NULL DEFAULT 0 | set when its contact is deleted; drives the "Deleted contact" label |
| deal_deleted | INTEGER NOT NULL DEFAULT 0 | set when its deal is deleted; drives the "Deleted deal" label |
| from_stage, to_stage | TEXT NULL | `stage_change` only; used by the funnel and to word the entry in either language |
| follow_up_date | TEXT NULL | `YYYY-MM-DD` |
| follow_up_done | INTEGER NOT NULL DEFAULT 0 | |

Indexes: `contacts.organization_id`, `deals.organization_id`, `deals.contact_id`, `deals(stage, position)`, `activities.contact_id`, `activities.deal_id`, `activities.happened_at`, `activities.follow_up_date`.

## Business rules

### Stages

| Stage | Order | Default probability | Open? |
| --- | --- | --- | --- |
| New | 1 | 10% | yes |
| Qualified | 2 | 30% | yes |
| Proposal | 3 | 60% | yes |
| Negotiation | 4 | 80% | yes |
| Won | 5 | 100% | no |
| Lost | 6 | 0% | no |

The stage list lives in `backend/ordo/crm/deals.py`, the single source. `GET /api/stages` serves it to the frontend, so the two can't drift. A backend test fails if another file writes out its own list of stage keys.

### Changing a deal's stage

This applies to every way a deal can change stage: dragging, the stage selector on the deal page, the deal form and the API.

1. If the stage changed and the probability wasn't changed in the same save, the probability becomes the new stage's default. A probability set by hand is otherwise kept. On the server, "wasn't changed" means the submitted probability equals the stored one. In the form, changing the stage fills in the new default straight away, unless the user has already typed a probability in this form.
2. If the new stage is Won or Lost and the close date wasn't changed in the same save, the close date becomes today. The form shows this as it happens.
3. A `stage_change` activity is written in the same transaction, with the deal's ID, `from_stage`, `to_stage` and `happened_at` = now. It is linked to the deal only.
4. The deal goes to the top of its new column, unless the move gave it an exact place.

### Money and rounding

Money is stored and calculated as whole cents (integers). Floating-point numbers are never used for money, on either side.

- **Expected revenue of one deal** = value × probability ÷ 100. The result is rounded to a whole cent, with halves rounded up, using integer arithmetic only: `(value_cents × probability + 50) // 100`. Examples:
  - $123.45 at 10% is 1,234.5 cents, which becomes **1,235 cents ($12.35)**.
  - $100.05 at 30% is 3,001.5 cents, which becomes **3,002 cents ($30.02)**.
  - $1,234.50 at 30% is exactly 37,035 cents ($370.35), so nothing is rounded.
- **Totals** (a pipeline column, the board, the dashboard) are the sum of the deals' already-rounded cents. A column's total is never rounded again, so the column totals add up exactly to the board total.
- **On screen**, figures show whole dollars, rounded from cents with halves rounded up: `(cents + 50) // 100`. So $301.50 shows as $302, and $301.49 as $301. Each figure is rounded once for display only; nothing displayed is used for further sums. A column's shown total can therefore differ by up to $1 from the sum of its shown cards. The stored cents always agree.
- **Which code does it:** one function on each side, `expected_cents()` in the backend and `expectedCents()` in the frontend. The display rounding is one formatter. Python's built-in `round()` rounds halves to the nearest even number (`round(0.5) == 0`), so it is never used for money. The frontend formatter passes `roundingMode: "halfExpand"` explicitly, which rounds halves up for amounts of zero or more.

### Late deals

A deal is late when its stage is open and its close date is before today. Late deals carry a "Late" badge in the deals table, on pipeline cards and on the deal page, together with how late they are ("12 days late").

### Next steps and quiet deals

These help the salesperson see which open deals need attention.

- **Next step:** a deal's earliest follow-up that isn't done. An open deal without one shows "No next step".
- **Quiet:** an open deal whose last activity was 14 days ago or more. The last activity is the latest `happened_at` among its activities, including stage changes; a deal with no activity counts from the day it was made. It shows "21 days quiet" until something is logged.

Both show on pipeline cards and the deal page, for open deals only.

### Pipeline order

- `POST /api/deals/{id}/move` with `{stage, index}` puts the deal at that index in that column.
- The server renumbers the positions of the source column and the target column (0…n−1) in one transaction. At this volume that's cheap and never drifts.
- The move applies the stage-change rules when the stage differs.
- A deal created from a pipeline column goes to the top of that column. A deal created anywhere else goes to the top of its stage's column.

### Linking and consistency

- Links always point at records that exist: a form only offers existing records to link to, and deleting follows the rules in [Deleting](#deleting).
- A deal's main contact must belong to the deal's organization. This is checked only when the deal is created, or when its organization or main contact changes (see [Decisions](#decisions)).
- An activity needs a contact, a deal, or both. This is checked when it's created or when its links change. An orphaned activity can still be edited, marked done or deleted without relinking.
- When an activity has both, the contact must belong to the deal's organization. This is checked under the same conditions.
- When an activity is logged from a deal, the contact picker offers that organization's contacts, with the deal's main contact preselected. When it's logged from a contact, the deal picker offers deals of the contact's organization, with none preselected. A contact with no organization can't be linked to a deal, and the picker says why.
- `stage_change` entries can't be created, edited or deleted through the API.
- A follow-up can only be marked done if it has a follow-up date. Clearing the date also clears "done".

### Deleting

Deleting always asks first and says what will happen to linked records. It never removes linked records: they are kept and unlinked. Each delete runs in one transaction; the foreign keys' `SET NULL` is only a safety net.

| Deleting | What happens to linked records |
| --- | --- |
| Organization | Its contacts and deals stay, with no organization. |
| Contact | Deals where they're the main contact stay, with no main contact. Their activities stay. `contact_deleted` is set on each one. |
| Deal | Its activities, including stage changes, stay. `deal_deleted` is set on each one. |
| Activity | Nothing else changes. |

`GET /api/{resource}/{id}/delete-impact` returns the counts for the confirmation dialog. Examples of the dialog's wording:

- "Delete Northgate Supply? Its 4 contacts and 3 deals will be kept, without an organization. This can't be undone."
- "Delete Dana Reyes? 2 deals will be kept with no main contact. 5 activities will be kept: 3 stay on their deals, and 2 will only show on the dashboard, labelled Deleted contact."

An activity linked to both a contact and a deal stays in the timeline of whichever is left. An activity with neither left shows only in the dashboard's recent activity and follow-ups, labelled "Deleted contact" or "Deleted deal", so the history is kept.

### Follow-ups

A follow-up is an activity with a follow-up date that isn't done.

- **Overdue:** the date is before today.
- **Due today:** the date is today.
- **Upcoming:** the date is within the next 14 days.

Follow-ups further out show only in their timelines. "Done" can be ticked on the dashboard, in a timeline, or in the activity form, and unticked the same way.

### Data rules

Each rule is checked by the Zod schema in the form, so mistakes are caught before saving, and again by the backend, which refuses invalid data. Both use the messages below, so the user sees the same wording whichever catches the problem. `shared/cases.json` holds cases that both test suites check.

| Field | Rule | Message |
| --- | --- | --- |
| Any required field | not blank after trimming | "Enter a name" / "Choose an organization" / "Enter a value" etc., naming the field |
| Organization name | unique, ignoring capitals and extra spaces | "An organization with this name already exists" |
| Website | valid http(s) address | "Enter a valid web address, like example.com" |
| Email | valid address | "Enter a valid email address" |
| Email | unique among contacts, ignoring capitals | "Another contact already uses this email" |
| Phone | digits, spaces and `+ - ( )`, at least one digit | "Use only digits, spaces and + - ( )" |
| Value | number ≥ 0 with at most 2 decimals | "Enter an amount of $0 or more" |
| Value | at most $100 billion | "Enter an amount up to $100 billion" |
| Probability | whole number 0–100 | "Enter a whole number from 0 to 100" |
| Close date | a valid date | "Choose a close date" |
| Main contact | belongs to the deal's organization | "This contact isn't at the deal's organization" |
| Activity links | a contact or a deal | "Link this to a contact or a deal" |
| Activity contact + deal | contact belongs to the deal's organization | "This contact isn't at the deal's organization" |
| When it happened | not in the future | "This can't be in the future. Use a follow-up date for things still to do" |
| Done | needs a follow-up date | "Add a follow-up date first" |

Required fields: organization name; contact name and status (lead by default); deal name, organization, stage, value and close date; activity type, description, when it happened, and a contact or a deal.

Uniqueness can only be fully checked on the server. The form shows the server's message next to the field without losing anything typed.

## API

JSON under `/api`. Lists return everything, because the volume is at most about 1,000 rows. List rows include the names of linked records, so tables need one request.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Lets the frontend tell "backend down" from other errors, and gives the server's today |
| `GET /api/stages` | Stages, order, default probabilities, open/closed |
| `GET, POST /api/organizations` | List (with contact count, open deal count, open value) / create |
| `GET /api/organizations/industries` | Industries already in use, for the form's suggestions |
| `GET, PUT, DELETE /api/organizations/{id}` | Read (with its contacts and deals) / update / delete |
| `GET /api/organizations/{id}/delete-impact` | Counts for the delete dialog |
| `GET, POST /api/contacts` | List (with organization name) / create |
| `GET, PUT, DELETE /api/contacts/{id}` | Read (with organization and deals) / update / delete |
| `GET /api/contacts/{id}/delete-impact` | |
| `GET, POST /api/deals` | List / create. Each deal carries its organization and contact names, `is_late`, `expected_cents`, `next_follow_up` and `last_activity_on` |
| `GET, PUT, DELETE /api/deals/{id}` | Read / update / delete |
| `GET /api/deals/{id}/delete-impact` | |
| `POST /api/deals/{id}/move` | `{stage, index}`; returns the deal and the new order of both columns |
| `GET /api/activities?contact_id=&deal_id=` | A timeline, newest first (by `happened_at`, then `id`) |
| `POST /api/activities` | Log an activity |
| `PUT, DELETE /api/activities/{id}` | Edit / delete (not for `stage_change`) |
| `PATCH /api/activities/{id}/follow-up` | `{done: bool}` |
| `GET /api/dashboard?period=last_12_months\|last_6_months\|calendar_year` | Every figure on the dashboard, computed on the server |

Money goes over the wire as integer cents (`value_cents`, `expected_cents`), already rounded as in [Money and rounding](#money-and-rounding). Dates are `YYYY-MM-DD`, and datetimes are local ISO without a zone. Lists the server sorts by name come in SQLite's order; the screen sorts them again in the chosen language's alphabet.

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

## Frontend

### Layout and navigation

- A left sidebar holds the Ordo wordmark and the five sections, each with an icon: Dashboard, Pipeline, Deals, Contacts, Organizations. The current section is highlighted. At its foot are the **Theme** switch (Light / Dark), the **Language / Dil** switch and a note that the data is sample data, with the reset command.
- The main area has a page header with the title on the left and the primary action ("New deal" etc.) on the right.
- It's designed for 1440px wide and works down to 1280px. Below that, the pipeline board scrolls sideways and nothing else breaks.

| Route | Screen |
| --- | --- |
| `/` | Dashboard |
| `/pipeline` | Pipeline |
| `/deals`, `/deals/:id` | Deals table, deal page |
| `/contacts`, `/contacts/:id` | Contacts table, contact page |
| `/organizations`, `/organizations/:id` | Organizations table, organization page |
| `*` | Not found |

### Tables

All three tables share one component built on TanStack Table.

- **Search:** one box that searches every text column, client-side, as you type. It ignores capitals and letter marks, and treats I, İ, ı and i as the same letter, so "istanbul" finds "İstanbul" and "celik" finds "Çelik". Pressing `/` anywhere on the page moves focus to the box, unless focus is already in a field or a dialog is open. A small `/` hint shows in the box while it's empty.
- **Sorting:** click a heading to sort; click again to reverse. `aria-sort` is set, and an arrow shows the direction. Text sorts in the chosen language's alphabet (in Turkish, Ç after C and Ş after S), with numbers in text by size.
- **URL state:** search, sort and the contacts status filter live in the URL query, so Back and refresh keep them. Changes to the address apply at once, so the search box and the rows never fall out of step.
- **Rows:** clicking a row opens the record. Each row also has a "⋯" menu with Edit and Delete.
- **Formatting:** numbers and money are right-aligned in JetBrains Mono.

| Table | Columns | Default sort |
| --- | --- | --- |
| Organizations | Name, Industry, Website, Contacts, Open deals, Open value | Name |
| Contacts | Name, Organization, Job title, Email, Phone, Status | Name |
| Deals | Name, Organization, Main contact, Stage, Value, Probability, Close date (with Late badge) | Close date |

The contacts status filter is a segmented control: All, Lead, Qualified and Customer, each with its count.

### Record pages

Each page has a header panel with the record's fields and its actions, plus panels for its linked records. Links to deleted or empty relations show "No organization" or "No main contact" in muted text.

- **Organization:** details and notes, then its contacts (name, job title, status) and its deals (name, stage, value, close date). It has no timeline of its own. Edit and Delete.
- **Contact:** details, with the email as a `mailto:` link and the phone as a `tel:` link; the organization link; their deals as main contact; and the timeline. Edit and Delete.
- **Deal:** stage badge, value, probability, expected value (value × probability), close date with Late badge, organization link, and main contact link with their email and phone as `mailto:` and `tel:` links. For an open deal, its next step, and the quiet badge when it applies (see [Next steps and quiet deals](#next-steps-and-quiet-deals)). A stage selector that applies the stage-change rules, and the timeline. The actions are Repeat order, Edit and Delete.
  - **Repeat order** opens the deal form for a new deal with the same name, organization, main contact and value, at New with its usual probability, closing 30 days from today. Saving opens the new deal. Wholesale customers reorder the same things, so this saves typing the deal again.

### Timeline

- **Order:** newest first.
- **Each entry:** an icon for its kind, the description, when it happened (relative, like "3 days ago", with the exact date on hover), and the other linked record if there is one. For example, a deal timeline shows the contact.
- **Follow-ups:** the date shows as a chip coloured by state (overdue, due today, upcoming, done), with a checkbox to mark it done.
- **Stage changes:** shown in a quieter style, with no edit or delete, and worded from their two stages in the chosen language.
- **Logging:** a "Log activity" button opens the activity form.

### Forms

All forms open in a Radix dialog and use React Hook Form with the shared Zod schemas.

- **Organization:** name\*, website, industry (combobox suggesting existing values), notes.
- **Contact:** name\*, email, phone, job title, organization (combobox with "No organization"), status\* (segmented, Lead by default).
- **Deal:**
  - name\* and organization\*.
  - Main contact: a combobox limited to the organization's contacts, disabled until an organization is chosen, and cleared if the organization changes to one the contact isn't at.
  - Stage\*, value\* (with a `$` prefix), probability\* (with a `%` suffix) and close date\*.
- **Activity:** type\* (Note, Call, Email), description\*, when it happened\* (defaults to now), contact and deal (pickers as in [Linking](#linking-and-consistency)), follow-up date, and Done (shown only when there's a follow-up date).

Pickers search the same way as tables: capitals, letter marks and the Turkish I don't matter.

Behaviour:

- Required fields are marked.
- Fields are checked on blur and then on every change. Messages show under the field.
- Save is never disabled, so it can always be reached with Tab. Pressing it, or Enter in a field, while the form is invalid saves nothing. Instead it shows every field's message, says how many fields need fixing above the buttons (read out by screen readers), and moves focus to the first invalid field. While a save is in progress, the button shows "Saving…" and ignores further presses, but keeps its focus.
- Server errors map onto fields using `error.fields`, with `error.message` above the buttons. Nothing typed is lost.
- **Unsaved changes:** closing a dirty form asks "Discard changes?" with "Keep editing" and "Discard". This covers Cancel, ×, Esc and clicking outside. A `beforeunload` handler covers refresh and closing the tab with the browser's own dialog (see [Decisions](#decisions)). React Router's `useBlocker` covers leaving the page while a form is dirty.
- After saving, the dialog closes, a short toast confirms ("Deal saved"), and the affected queries refresh.

### Pipeline

- **Summary bar:** open deals count, total open value, and expected revenue (Σ value × probability of open deals).
- **Columns:** six, in stage order. Each header shows a stage colour dot, the name, the count, the total value and the expected revenue, plus a "+" button that opens the deal form with that stage set.
- **Cards:** deal name, organization, value, probability, close date, and the Late badge when late. An open deal's card also shows its next step as one short line with a calendar icon, coloured by the follow-up's state, or "No next step" in muted text, plus the quiet badge when it applies. Clicking a card opens the deal.
- **Dragging:** cards move with dnd-kit sortable, by mouse and by keyboard (space to lift, arrows to move, space to drop). A card can go anywhere in any column, and the drop place is kept.
- **Updates:** the move is applied to the query cache at once, so cards, column totals and board totals change on drop. Then `POST /move` is sent. If it fails, the cache rolls back and a toast says "Couldn't move the deal. It's back where it was."
- **Layout:** each column scrolls on its own, and the page itself doesn't scroll vertically. Nothing on a card is wider than the card, so no column scrolls sideways.

### Dashboard

The period selector (Last 12 months, Last 6 months, This year) is a segmented control in the page header. Last 12 months is the default. It's kept in the URL and applies to everything marked *(period)*.

**Figures** (all from `GET /api/dashboard`):

| Figure | Definition |
| --- | --- |
| Revenue won *(period)* | Σ value of Won deals with close date in the period |
| Deals won *(period)* | count of the same |
| Win rate *(period)* | Won ÷ (Won + Lost) closed in the period; "–" when there are none |
| Open pipeline | Σ value of open deals, and their count |
| Expected revenue | Σ value × probability ÷ 100 of open deals |
| Overdue follow-ups | count |

**Charts:**

- **Line chart, "Revenue won" *(period)*:** revenue won per month with a light area fill. In "This year" view, months still to come are left blank. A dashed Marigold line shows expected revenue by expected close month for open deals.
- **Bar chart, "Deals won and lost" *(period)*:** grouped bars per month, Sea Green for won and Raspberry for lost.
- **Funnel, "Sales funnel" *(period)*:** the classic funnel shape, as stacked trapezoid bands from New at the top to Won at the bottom, with a small gap between bands.
  - **Width:** each band's top edge is as wide as the value that reached that stage, relative to New. It narrows to the next stage's width, so the outline tapers with the data. No band is narrower than a fifth of the funnel, so short stages stay readable. The Won band narrows slightly to close the shape.
  - **Labels:** the stage name sits centred inside the band. Beside the funnel, joined to each band by a faint dotted line, is the value (JetBrains Mono), then "74 deals · 78% moved on". The last part is the share of that stage's deals that reached the next stage, and the Won row has no share.
  - **Colours:** stage colours with Midnight text. Qualified uses `cerulean-strong` instead of Cerulean, because white text on Cerulean fails contrast.
  - **Figures:** each band counts deals created in the period that reached that stage.
  - A deal has reached every stage up to the furthest one in its stage history.
  - A deal created at a later stage counts as having reached the earlier ones.
  - Lost deals count up to the furthest open stage they reached.
- **Open pipeline by stage:** a single stacked bar under the Open pipeline figure, in stage colours.

**Lists:**

- **Follow-ups:** overdue first, then due today, then upcoming, as defined in [Follow-ups](#follow-ups). Each shows the description, the linked contact or deal (or the "Deleted…" label), the date chip and a Done checkbox.
- **Recent activity:** the last 10 entries by `happened_at`, including stage changes, each linking to its record.

**Layout** (draft A, Ledger, in `design/dashboard/draft-a-ledger.html`):

- The revenue chart runs full width at the top.
- Below it is a row of four figure panels: win rate, open pipeline with its stage bar, expected revenue, and overdue follow-ups.
- Then the funnel sits beside the won-and-lost chart, and follow-ups sit beside recent activity.

### Empty states

Each empty state has an illustration-free icon, one line saying what goes there, and the action that fills it.

| Where | Message | Action |
| --- | --- | --- |
| A table with no records | "No deals yet." (etc.) | "New deal" |
| Search or filter with no matches | "No contacts match "smith"." | "Clear search" |
| Pipeline column | "No deals in Proposal." | "+ Add deal" |
| Timeline | "Nothing logged yet." | "Log activity" |
| Record page panel | "No contacts at this organization yet." | "New contact" |
| Follow-ups | "No follow-ups due. You're up to date." | none |
| Dashboard with no deals | Charts show their axes with a short line instead of bars ("No deals closed in this period") | "New deal" |

### Error states

| Situation | What the user sees |
| --- | --- |
| Backend can't be reached | A full-width panel: "Ordo can't reach its server. Check that it's running, then try again." with "Try again". Retries also run quietly every few seconds. |
| A save or delete fails | A toast with the message. An optimistic change is rolled back. |
| A record that doesn't exist (`/deals/999`, or a deal deleted in another tab) | "This deal doesn't exist. It may have been deleted." with "Back to deals" |
| An unknown address | "Page not found" with "Go to the dashboard" |
| An unexpected crash in a screen | An error boundary shows "Something went wrong on this page." with "Reload". The sidebar keeps working. |

No raw error text, stack trace or blank screen is ever shown.

## Visual design

These rules follow the brand skill (`.claude/skills/brand/SKILL.md`), which wins over general design taste. Ordo has a light mode, the default, and a dark mode (see [Light and dark mode](#light-and-dark-mode)). Both use the same tokens; only their values change.

### Typography

- **Instrument Sans:** all UI text. The scale is 28 page title, 20 section, 16 body and inputs, 14 table and secondary text, 12 labels.
- **Instrument Serif:** accents only, such as a greeting on the dashboard. Never for labels or data.
- **JetBrains Mono:** money, counts, percentages, dates in tables, and IDs. Uses tabular figures.

### Colour tokens

Each token has a light and a dark value. A dash means the value is the same in both modes. Contrast figures are against the panel: white in light mode, black in dark mode.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `page` | `#F0F4F5` | `#04232E` | page background |
| `panel` | `#FFFFFF` | `#000000` | panels and cards |
| `raised` | `#FFFFFF` | `#123845` | dialogs, menus, popovers and toasts |
| `ink` | `#073B4C` (Midnight) | `#CDD8DB` (Sea Mist) | main text, ≈12:1 light, ≈14:1 dark |
| `ink-muted` | `#52707A` | `#8CA6AE` | secondary text, ≈5.3:1 light, ≈8.2:1 dark |
| `grid` | `#E3EAEC` | `#1C3D48` | chart gridlines and dividers |
| `sea-green` | `#06D6A0` | – | Won, primary fill (Midnight text) |
| `sea-green-text` | `#037A5B` | `#3EE2B6` | Sea Green as text, ≈5.3:1 light, ≈12.8:1 dark |
| `sea-tint` | `#E1F8F1` | `#07382D` | Won chip background |
| `marigold` | `#FFC145` | – | Proposal, fill (Midnight text) |
| `marigold-text` | `#8A5A00` | `#FFCF6E` | the quiet badge and "due today", ≈5.9:1 light, ≈14:1 dark |
| `marigold-tint` | `#FFF3D6` | `#3B2C0B` | Proposal chip background |
| `coral` | `#F78C6B` | – | Negotiation, fill (Midnight text) |
| `coral-text` | `#B4471F` | `#FFA184` | ≈5.4:1 light, ≈10.7:1 dark |
| `coral-tint` | `#FDE9E2` | `#3E1F16` | Negotiation chip background |
| `cerulean` | `#118AB2` | – | Qualified, information, large fills |
| `cerulean-strong` | `#0C6A8A` | `#5BC0E3` | small text and the focus ring, ≈6.1:1 light, ≈10:1 dark |
| `cerulean-tint` | `#E2F1F7` | `#0A3242` | Qualified chip background |
| `raspberry` | `#EF476F` | – | Lost, alerts, large fills |
| `raspberry-strong` | `#C42350` | `#FF7D9B` | Late badge, overdue, errors, ≈5.7:1 light, ≈8.7:1 dark |
| `raspberry-tint` | `#FDE6EC` | `#3F1220` | Lost and Late chip background |
| `sea-mist` | `#CDD8DB` | – | New, neutral fills |
| `mist-tint` | `#EEF2F3` | `#123642` | neutral chips |
| `column` | `#E8EEF0` | `#0B303C` | pipeline column background, so muted text on it reaches 4.5:1 |
| `veil` | `#FFFFFF` | `#12404E` | a soft lift, used at 60–70%: column counts, the sidebar's hover and its sample-data note |
| `scrim` | Midnight at 30% | black at 60% | behind dialogs |
| `tooltip` / `tooltip-ink` | Midnight / white | Sea Mist / Midnight | chart tooltips, the reverse of the page |
| `secondary` / `secondary-hover` | `#EEF2F3` / `#E2E9EB` | `#21505F` / `#2A5D6D` | secondary buttons (Cancel), so they stand out on a raised dialog in dark mode; ink on them reaches 4.5:1 |
| `field-hover` | `#A9BABF` | `#EEF2F3` | an input's border on hover, which stands out more than its `sea-mist` border at rest in both modes |
| `midnight`, `white` | `#073B4C`, `#FFFFFF` | – | text on fills that carry text |
| `cerulean-deep`, `raspberry-deep` | `#0C6A8A`, `#C42350` | – | Qualified in the funnel, and the Delete button, both with white text |
| `sea-green-hover`, `raspberry-deep-hover` | `#05C492`, `#A91D44` | – | the primary and Delete buttons on hover |

**Fills that carry text** keep their light-mode colour and text in both modes: Midnight on Sea Green, Marigold, Coral and Sea Mist, white on `cerulean-deep` for Qualified in the funnel, and white on `raspberry-deep` for the Delete button. So the stage colours and the primary and delete buttons look the same in both modes. One known exception, kept from light mode: Midnight on Raspberry for Lost in the funnel is ≈3.3:1, below 4.5:1, and needs its own change.

Components and the rules in `styles.css` use these tokens, never a colour of their own. Code that needs a colour as a value, such as a chart or SVG fill, takes it from `frontend/src/ui/tokens.ts`, which holds both modes' values, and a test keeps that file equal to `styles.css`.

The contrast figures are approximate. In both modes every text pair reaches 4.5:1, on every surface it's shown on (page, panel, raised, column, tints and veil), checked with a contrast tool.

**Stage colours:** New Sea Mist, Qualified Cerulean, Proposal Marigold, Negotiation Coral, Won Sea Green and Lost Raspberry (see [Decisions](#decisions)). **Chart series** follow the brand order: Sea Green, Marigold, Coral, then Cerulean and Raspberry.

### Shapes and surfaces

- **Panels:** 16px radius, no outline, separated from the page by colour and, in light mode, a very soft shadow (`0 1px 2px rgb(7 59 76 / 0.04), 0 8px 24px rgb(7 59 76 / 0.06)`). In dark mode they have no shadow and stand apart by colour alone.
- **Controls:** 10px radius. Badges and chips are pill-shaped.
- **Borders to avoid (brand):** no border on one edge of a panel, and no line across the top of the page. Late deals stand out with a badge and coloured date, not a stripe.
- **Gradients:** at most one subtle fill, under the revenue line.
- **Spacing:** a 4px scale. Tables have comfortable 48px rows.
- **Focus:** a visible 2px `cerulean-strong` ring on every interactive element (see [Keyboard and focus](#keyboard-and-focus)).

### Wording

- Plain business English, with short labels and no exclamation marks.
- Money always shows its currency: `$12,500`, and `$1.2M` on chart axes.
- Dates read "18 Nov 2026" in tables and "3 days ago" in timelines.
- The page tells the browser not to translate it (`translate="no"`). Chrome's translator swaps the text for its own, which makes React crash on the next change and leaves updated figures stale. Ordo has its own Turkish instead.

### Light and dark mode

- **Choosing:** Ordo opens in light mode. The **Theme** switch at the foot of the sidebar, next to **Language / Dil**, has two options, **Light** and **Dark**. Picking one changes the mode at once on the screen in use, with no reload. The choice is kept in this browser. If the browser blocks storage, the tab keeps it until it's closed. The device's own dark setting is not followed.
- **No flash:** after a refresh or a restart, Ordo opens straight in the saved mode, without showing light mode first.
- **Everything follows:** every section, dialog, menu, toast, empty and error state, chart and chart tooltip, and the not-found and error pages. `<html>` carries the mode and the matching `color-scheme`, so the browser's own parts follow too: date pickers, scrollbars and autofill.
- **Charts** take their colours from `tokens.ts` for the current mode and redraw when it changes. Gridlines use `grid`, axis text `ink-muted`, and the series keep their brand colours. The revenue tooltip uses `tooltip` / `tooltip-ink`; the won-and-lost tooltip sits on `raised`, and in dark mode its rows are in `ink`, since Raspberry text on `raised` would be too faint.
- **Toasts** follow the mode, and in dark mode sit on `raised` with `ink` text.
- **Light mode is unchanged:** apart from the Theme switch, light mode looks exactly as it did before dark mode existed.

### Languages

Ordo speaks English and Turkish.

- **Choosing:** a Turkish browser opens Ordo in Turkish; any other in English. The **Language / Dil** switch at the bottom of the sidebar changes it, and the page reloads in the new language. The choice is kept in this browser. If the browser blocks storage, the tab keeps it until it's closed. `<html lang>` matches the language, and each option in the switch carries its own `lang`.
- **Catalogs:** every piece of text the user can see goes through `t()`. The English text is the key to its Turkish translation in `frontend/src/locales/tr.json`; `en.json` holds only English count forms. English stays exactly as written in this spec. The server's messages are English and are translated where they're shown. Stored stage changes are worded from their two stages in the chosen language.
- **Turkish tone:** plain business Turkish, as in the brand. Short labels, the polite form for instructions ("Bir ad girin"), no exclamation marks.
- **Whole sentences:** a sentence is one key with `{{placeholders}}`, never built from translated pieces. No Turkish suffix comes straight after a placeholder (not `{{name}}'i`); rephrase instead, for example `Silinsin mi: {{name}}`.
- **Counts:** text with a number starts with `{{count}}` and has `_one` and `_other` forms in both `en.json` and `tr.json`.
- **Formats:** money stays in US dollars, written the Turkish way in Turkish: `$12.500`, and `$1,2 Mn` / `$80 B` on chart axes. Dates read `18 Kas 2026`, percentages `%69`. Rounding happens before formatting, as in [Money and rounding](#money-and-rounding).
- **Data is shown as typed.** The sample data is in English.
- **Checks:** a test fails if any text on screen isn't translated, if a Turkish entry is no longer used, or if the code holds an invisible control character. An end-to-end test opens every screen in a Turkish browser and fails on any English left.

**Glossary** (the Turkish words used everywhere):

| English | Turkish | English | Turkish |
| --- | --- | --- | --- |
| Dashboard | Panel | Pipeline | Satış hattı |
| Deal / Deals | Fırsat / Fırsatlar | Contact / Contacts | Kişi / Kişiler |
| Organization / Organizations | Kuruluş / Kuruluşlar | Activity / Timeline | Etkinlik / Zaman çizelgesi |
| Follow-up | Takip | Log activity | Etkinlik ekle |
| New / Qualified / Proposal | Yeni / Nitelikli / Teklif | Negotiation / Won / Lost | Pazarlık / Kazanıldı / Kaybedildi |
| Lead / Customer (contact status) | Aday / Müşteri | Note / Call / Email | Not / Arama / E-posta |
| Revenue won | Kazanılan gelir | Expected revenue | Beklenen gelir |
| Win rate | Kazanma oranı | Open pipeline | Açık fırsatlar |
| Late / Overdue / Due today | Gecikmiş / Gecikti / Bugün | Save / Cancel / Delete / Edit | Kaydet / Vazgeç / Sil / Düzenle |
| Next step / No next step | Sonraki adım / Sonraki adım yok | 21 days quiet | 21 gündür sessiz |
| Repeat order | Tekrar sipariş | Discard changes? | Değişiklikler silinsin mi? |
| Theme | Tema | Light / Dark | Açık / Koyu |

### Keyboard and focus

Every control can be reached and used with the keyboard alone, and the focused control is always plainly visible.

**Focus:**

- **The ring:** every interactive element shows the 2px `cerulean-strong` ring with a 2px offset when focused from the keyboard (`:focus-visible`). In both modes it reaches at least 3:1 contrast against the page, panels, raised surfaces and pipeline columns.
- **Never hidden:** focus styles are never removed without a replacement. The ring is never clipped by a scrolling container or hidden behind a sticky header.
- **Hover:** anything that appears on hover, such as row actions, also appears on focus.

**Tab order:**

- The order follows the visual order, top to bottom and left to right. No positive `tabindex` is used.
- The first stop is a "Skip to content" link, visible when focused.
- After a route change, focus moves to the page's heading, so keyboard and screen-reader users start at the top of the new page.
- The only place focus is trapped is an open dialog. Nowhere else can it get stuck.

**How each control works:**

| Control | Keys |
| --- | --- |
| Links, buttons, sort headings | Tab to reach; Enter (and Space for buttons) to use |
| Table search | `/` from anywhere on a table page |
| Table rows | The record's name is a link: Enter opens it. The "⋯" button opens the row menu. |
| Row menu, selects, comboboxes | Arrow keys to move, Enter to choose, Esc to close, typing to filter (comboboxes) |
| Segmented controls (status filter, period, activity type, theme, language) | One tab stop as a radio group; arrow keys to change |
| Checkboxes (follow-up done) | Space |
| Date fields | Can be typed as well as picked |
| Dialogs | Focus goes to the first field on open, Tab stays inside, Esc closes (going through the unsaved-changes check), and focus goes back to the button that opened it |
| Pipeline cards | Tab to a card; Enter opens the deal; Space lifts it; arrow keys move it within and across columns; Space drops it; Esc cancels and puts it back. A live region announces each step ("Moved to Proposal, position 2 of 5"). |
| Column "+" buttons | Tab and Enter, like any button |
| Toasts | Don't take focus; any button in them is reachable |

**After an action:**

- After a delete, focus goes to the next row, or to the search box if the table is now empty.
- After saving, focus goes back to the button that opened the form.

**Other accessibility:**

- Icons without text have labels.
- Charts aren't tab stops. Their figures are available as visually hidden text (a short summary and a table), so nothing a chart shows is mouse-only.

### Browser console

The browser console stays free of errors on every screen and in every flow. This is checked in the dev build the user actually runs.

- **What counts as an error:**
  - `console.error` calls, including React's own warnings, such as a missing `key` or an update on an unmounted component.
  - Uncaught exceptions and unhandled promise rejections.
  - Failed requests for the app's own files.
- **Expected API failures:** the frontend handles these (404 for a missing record, 422 for invalid data, 409 for a conflict) and shows them in the UI. It never logs them as errors. Chrome itself prints a "Failed to load resource" line for every 4xx response, and a page can't turn that off. That browser line is not counted for a 404, 409 or 422 API response the screen handled. Ordo avoids needless ones, for example by not refetching a record it has just deleted.
- **The one exception:** the "backend can't be reached" state. There, the browser itself reports the failed network requests. Ordo's code still logs nothing.
- **Warnings:** `console.warn` output is fixed, but doesn't fail a test.

## Sample data

`backend/ordo/seed.py` builds it in code, so every screen looks alive the first time Ordo starts. Content is fixed, using a fixed random seed. All dates are relative to "today", so the data always looks current. `npm run seed` rebuilds every table in one transaction.

| Kind | Amount | Shape |
| --- | --- | --- |
| Organizations | ~20 | Trade customers of a wholesaler/manufacturer: building-supply merchants, hardware retailers, food distributors, automotive-parts dealers, furniture makers, packaging firms, electrical contractors, HVAC installers, hotel groups, hospital suppliers. Realistic names and websites on reserved domains (`.example`). One has no deals yet, to show empty panels. |
| Contacts | ~60 | Every status; buyers, procurement managers, owners, operations leads. Two or three without an organization. |
| Deals | ~80 | Product orders and supply contracts, $2,000 to $250,000. Won and lost spread over the past 12 months with a believable upward trend, so the charts have shape. Open deals at every stage closing over the next 4 months, and 6–8 late. Main contacts always at the deal's organization. |
| Activities | ~180 | Notes, calls and emails over the past year, some linked to both a contact and a deal. A full stage history for every deal that moved. Follow-ups: ~5 overdue, ~2 due today, ~6 upcoming, and a dozen done. |

The sample data has no orphaned activities. They only appear after deletes.

## Testing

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
3. **End to end (Playwright with installed Chrome; not run on CI).** The test run starts the app itself on a fresh seeded database. There is at least one test for each item in the [Quality bar](#quality-bar):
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

Item 9 of the [Quality bar](#quality-bar), using Ordo by hand, can't be automated. It includes one pass with the console open, one using only the keyboard, and one in dark mode in both languages, and is recorded in `docs/STATUS.md`.
