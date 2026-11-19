# Spec: the Ordo MVP

This spec turns [intent.md](intent.md) into requirements and a design that can be built and tested. The intent says what and why; this says how. Where they disagree, the intent wins and this spec gets fixed.

## Concerns

These need a decision or at least a nod before or during the build. Each one has the default this spec uses, so work can start without waiting.

1. ~~**The brand guide has moved.**~~ *Resolved:* the brand lives in `.claude/skills/brand/SKILL.md`, and `AGENTS.md` now points there.
2. ~~**The Python versions disagree.**~~ *Resolved:* Python 3.13 everywhere. `docs/TECH_STACK.md` now says 3.13 and lists minimum package versions that support it. `pyproject.toml` (`requires-python = ">=3.13"`) and `.python-version` already match.
3. **"One command" assumes some setup.** A non-technical user can only start Ordo with one command if Node 24+ and uv are already installed. The first run also needs internet to install packages. After that it runs offline. Fonts can't come from Google Fonts at run time, because the intent forbids needing internet. *Default:* fonts are bundled with `@fontsource` packages. `npm run dev` installs missing packages itself on first run (see [Running it](#running-it)). `docs/STATUS.md` lists Node and uv as the two things to install once.
4. **The brand palette doesn't fit the pipeline as it stands.**
   - The brand gives five colours, but there are six stages.
   - Raspberry means "highlight or alert", but it would also have to mean Lost.
   - White text on Cerulean (≈4.0:1) and on Raspberry (≈3.6:1) fails WCAG AA for normal-size text.

   *Default:* New gets Sea Mist, the brand's own neutral. The other stages get Cerulean, Marigold, Coral, Sea Green (Won) and Raspberry (Lost). The "Late" marker also uses Raspberry, which never collides with Lost because only open deals can be late. Small text on those fills uses the darker tones in [Colour tokens](#colour-tokens).
5. **The same-organization rules can block an unrelated edit.** Two rules require the contact to belong to the same organization as the deal: a deal's main contact, and an activity linked to both. But a contact can later move to another organization, and an organization can be deleted. If the rules were checked on every save, fixing a deal's value could fail because of a contact who moved months ago. *Default:* the rule is checked only when the organization or contact on that record changes. A deal with no organization (because it was deleted) must get one the next time it's edited.
6. **Won and Lost need a real close date.** The intent calls the date "expected or actual". A deal dragged to Won keeps its expected date, which may be next month or months ago. That puts the revenue in the wrong month on the dashboard. *Default:* moving a deal into Won or Lost sets its close date to today. The user can still edit the date afterwards. Moving a deal back out of Won or Lost keeps the date, which can make the deal late straight away.
7. **The funnel needs stage history.** "How much value reaches each stage" only makes sense if Ordo remembers which stages each deal went through, including deals that were later lost. *Default:* stage changes are stored (they're needed for the timeline anyway), and the funnel is defined in [Dashboard](#dashboard). The sample data must include believable history.
8. **The Won and Lost columns grow forever.** One column per stage means every deal ever closed is on the board. At the MVP's volume (up to about 1,000 deals) this is fine. *Default:* all six columns show all their deals, and each column scrolls on its own. A time filter for closed columns is for later.
9. **This spec adds one data rule.** "When it happened" can't be in the future: things still to be done are follow-ups. Without this rule, a future-dated note would sit at the top of recent activity. *Default:* the rule is added (see [Data rules](#data-rules)).
10. **The refresh warning can't use Ordo's wording.** The intent wants refreshing with unsaved changes to ask first. Browsers only allow their own generic "Leave site?" dialog for that. *Default:* the browser dialog is used for refresh and close. Ordo's own dialog is used everywhere else.

## Scope

In: everything in the intent. Out: everything the intent lists under "Not in the MVP" and "Open questions". Nothing else is added except what the concerns above name.

## Architecture

### Repo layout

```
package.json          npm workspaces root ("frontend"), all commands
scripts/dev.mjs       one-command start: installs packages on a fresh clone, then starts both
pyproject.toml        Python project "ordo" (rename from "sales-tracker")
uv.lock
shared/cases.json     validation and rounding cases that both test suites check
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
    main.tsx          entry, providers, routes
    api.ts            fetch wrapper and ApiError
    format.ts         money and date formatting
    styles.css        Tailwind, brand tokens, focus ring
    ui/               pieces two or more areas use: layout, table, form dialog, fields, badges, states
    crm/              organizations/, contacts/, deals/, activities/, pipeline/, dashboard/
                      each holds its pages, its form and an api.ts (types, queries, Zod schema)
e2e/                  Playwright tests
data/                 ordo.db and its backups (git-ignored)
```

**How the code is organised**, so it stays simple now and has room to grow:

- **Grouped by business area, not by technical layer.** Everything about deals lives in `crm/deals.py` on the backend and `crm/deals/` on the frontend: its models, rules, queries, routes, screens and form.
- **No service, repository or helper layers.** A route runs its queries directly. A function moves to a shared place only when a second area needs it.
- **Files are split when they become hard to read** (roughly 400 lines), not in advance.
- **Code that belongs to no area stays at the top level:** `settings`, `db` and `errors` on the backend; `api`, `format` and `ui` on the frontend.
- **Growth:**
  - A new business area, such as inventory or invoicing for the ERP, is a new folder next to `crm/` on both sides. It brings its own tables, routes and screens, plus a sidebar entry. Nothing in `crm/` has to move.
  - Moving to Supabase later changes `db.py` and `settings.py`. The queries are SQLAlchemy Core, so they carry over to Postgres. SQLite-only details (PRAGMAs, `BEGIN IMMEDIATE`) are kept in `db.py`.

The placeholder `main.py` at the root goes. `README.md` is the course's guide and stays as it is.

### Libraries

Popular, well-supported libraries are used for anything a mature one does well. `docs/TECH_STACK.md` has the exact package names and minimum versions. If it and this table ever disagree, TECH_STACK wins.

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
| Fonts, bundled | `@fontsource/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono` |
| Backend | Python 3.13 with FastAPI, uvicorn, Pydantic, SQLAlchemy Core, `email-validator`, at or above the minimum versions in TECH_STACK |
| Running both in dev | concurrently |
| Tests | Vitest + Testing Library, pytest + FastAPI TestClient, `@playwright/test` |

### Running it

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the backend on port 8000 and the frontend on port 5173, and opens the browser at the dashboard. |
| `npm run seed` | Resets the database to the sample data. Works whether the app is running or not; a refresh shows the reset data. |
| `npm test` | Runs backend, frontend and end-to-end tests. Fails if any test fails. |

- `scripts/dev.mjs` uses only Node's built-ins. It installs packages with `npm install` if `node_modules` is missing. It then starts `uv run uvicorn ordo.main:app --port 8000` and `vite --open` with `concurrently`. `uv run` installs the Python packages itself.
- In dev, Vite proxies `/api` to the backend, so the browser only talks to one address.
- If a port is taken, startup stops with a message naming the port. Uvicorn does this itself, and Vite does too with `strictPort`, so `dev.mjs` doesn't check ports.

### Data storage

- SQLite file at `data/ordo.db`. The path can be changed with `ORDO_DB_PATH`; the tests use this.
- Every connection sets `PRAGMA foreign_keys = ON`. The PRAGMA `journal_mode = WAL` is also set, so reseeding and reading at the same time don't block each other.
- **First start.** A first start counts as done only when an `ordo_meta` row saying so has been written.
  - The schema, the sample data and that row are written in one transaction, so an interrupted first start leaves nothing behind.
  - On every start, the backend checks for that row. If it's missing, the first start never finished. The backend then removes any half-made Ordo tables and runs the first start again.
  - If the row is there, the data is left alone, even when every table is empty because the user deleted everything. In that case the empty states show.
- **Reset.** `npm run seed` first copies the current database to `data/backups/ordo-YYYYMMDD-HHMMSS.db`, keeping the last five copies. It then replaces all data in one transaction, so an interrupted reset leaves the previous data as it was.
- **Test guard.** Test runs set `ORDO_ENV=test`. With that set, the backend refuses to start or reset unless `ORDO_DB_PATH` points into the system temp folder at a file named `ordo-test-*.db`. Tests can never open `data/ordo.db`.
- There are no migrations in the MVP (`metadata.create_all`). A migration tool comes with the move to Supabase.
- "Today" is the local date of the machine. `ORDO_TODAY=YYYY-MM-DD` overrides it for tests. Every rule that mentions today goes through one function.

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
| organization_id | INTEGER NULL → organizations, ON DELETE SET NULL | required whenever it's set or changed through the API (concern 5) |
| contact_id | INTEGER NULL → contacts, ON DELETE SET NULL | main contact, optional |
| stage | TEXT NOT NULL | `new`, `qualified`, `proposal`, `negotiation`, `won`, `lost` |
| value_cents | INTEGER NOT NULL | ≥ 0 |
| probability | INTEGER NOT NULL | 0 to 100 |
| close_date | TEXT NOT NULL | `YYYY-MM-DD` |
| position | INTEGER NOT NULL | place within its stage column, 0 = top |

### activities

Stage changes are stored here too, as read-only entries, so timelines and recent activity come from one table.

| Column | Type | Rules |
| --- | --- | --- |
| kind | TEXT NOT NULL | `note`, `call`, `email`, or `stage_change` (system only) |
| description | TEXT NOT NULL | for `stage_change`, generated: "Moved from Proposal to Negotiation" |
| happened_at | TEXT NOT NULL | local ISO datetime, not in the future |
| contact_id | INTEGER NULL → contacts, ON DELETE SET NULL | |
| deal_id | INTEGER NULL → deals, ON DELETE SET NULL | |
| contact_deleted | INTEGER NOT NULL DEFAULT 0 | set when its contact is deleted; drives the "Deleted contact" label |
| deal_deleted | INTEGER NOT NULL DEFAULT 0 | set when its deal is deleted; drives the "Deleted deal" label |
| from_stage, to_stage | TEXT NULL | `stage_change` only; used by the funnel |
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

The stage list lives in `backend/ordo/crm/deals.py`, the single source. `GET /api/stages` serves it to the frontend, so the two can't drift.

### Changing a deal's stage

This applies to every way a deal can change stage: dragging, the deal form and the API.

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

### Pipeline order

- `POST /api/deals/{id}/move` with `{stage, index}` puts the deal at that index in that column.
- The server renumbers the positions of the source column and the target column (0…n−1) in one transaction. At this volume that's cheap and never drifts.
- The move applies the stage-change rules when the stage differs.
- A deal created from a pipeline column goes to the top of that column. A deal created anywhere else goes to the top of its stage's column.

### Linking and consistency

- A deal's main contact must belong to the deal's organization. This is checked only when the deal is created, or when its organization or main contact changes (concern 5).
- An activity needs a contact, a deal, or both. This is checked when it's created or when its links change. An orphaned activity can still be edited, marked done or deleted without relinking.
- When an activity has both, the contact must belong to the deal's organization. This is checked under the same conditions.
- When an activity is logged from a deal, the contact picker offers that organization's contacts, with the deal's main contact preselected. When it's logged from a contact, the deal picker offers deals of the contact's organization, with none preselected. A contact with no organization can't be linked to a deal, and the picker says why.
- `stage_change` entries can't be created, edited or deleted through the API.
- A follow-up can only be marked done if it has a follow-up date. Clearing the date also clears "done".

### Deleting

Deleting happens in one transaction in the service layer. The foreign keys' `SET NULL` is only a safety net.

| Deleting | What happens to linked records |
| --- | --- |
| Organization | Its contacts and deals stay, with no organization. |
| Contact | Deals where they're the main contact stay, with no main contact. Their activities stay. `contact_deleted` is set on each one. |
| Deal | Its activities, including stage changes, stay. `deal_deleted` is set on each one. |
| Activity | Nothing else changes. |

`GET /api/{resource}/{id}/delete-impact` returns the counts for the confirmation dialog. Examples of the dialog's wording:

- "Delete Northgate Supply? Its 4 contacts and 3 deals will be kept, without an organization. This can't be undone."
- "Delete Dana Reyes? 2 deals will be kept with no main contact. 5 activities will be kept: 3 stay on their deals, and 2 will only show on the dashboard, labelled Deleted contact."

An activity with neither a contact nor a deal left shows only in the dashboard's recent activity and follow-ups, labelled "Deleted contact" or "Deleted deal". An activity with one link left shows in that record's timeline as usual.

### Follow-ups

A follow-up is an activity with a follow-up date that isn't done.

- **Overdue:** the date is before today.
- **Due today:** the date is today.
- **Upcoming:** the date is within the next 14 days.

Follow-ups further out show only in their timelines. "Done" can be ticked on the dashboard, in a timeline, or in the activity form, and unticked the same way.

### Data rules

Each rule is checked by the Zod schema in the form and by the backend. Both use the messages below, so the user sees the same wording whichever catches the problem.

| Field | Rule | Message |
| --- | --- | --- |
| Any required field | not blank after trimming | "Enter a name" / "Choose an organization" / "Enter a value" etc., naming the field |
| Organization name | unique, ignoring capitals and extra spaces | "An organization with this name already exists" |
| Website | valid http(s) address | "Enter a valid web address, like example.com" |
| Email | valid address | "Enter a valid email address" |
| Email | unique among contacts, ignoring capitals | "Another contact already uses this email" |
| Phone | digits, spaces and `+ - ( )`, at least one digit | "Use only digits, spaces and + - ( )" |
| Value | number ≥ 0 with at most 2 decimals | "Enter an amount of $0 or more" |
| Value | at most $100 billion, so the database, the browser and value × probability all stay exact | "Enter an amount up to $100 billion" |
| Probability | whole number 0–100 | "Enter a whole number from 0 to 100" |
| Close date | a valid date | "Choose a close date" |
| Main contact | belongs to the deal's organization | "This contact isn't at the deal's organization" |
| Activity links | a contact or a deal | "Link this to a contact or a deal" |
| Activity contact + deal | contact belongs to the deal's organization | "This contact isn't at the deal's organization" |
| When it happened | not in the future | "This can't be in the future. Use a follow-up date for things still to do" |
| Done | needs a follow-up date | "Add a follow-up date first" |

Uniqueness can only be fully checked on the server. The form shows the server's message next to the field without losing anything typed.

## API

JSON under `/api`. Lists return everything, because the volume is at most about 1,000 rows. List rows include the names of linked records, so tables need one request.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Lets the frontend tell "backend down" from other errors |
| `GET /api/stages` | Stages, order, default probabilities, open/closed |
| `GET, POST /api/organizations` | List (with contact count, open deal count, open value) / create |
| `GET, PUT, DELETE /api/organizations/{id}` | Read (with its contacts and deals) / update / delete |
| `GET /api/organizations/{id}/delete-impact` | Counts for the delete dialog |
| `GET, POST /api/contacts` | List (with organization name) / create |
| `GET, PUT, DELETE /api/contacts/{id}` | Read (with organization and deals) / update / delete |
| `GET /api/contacts/{id}/delete-impact` | |
| `GET, POST /api/deals` | List (with organization and contact names, `is_late`) / create |
| `GET, PUT, DELETE /api/deals/{id}` | Read / update / delete |
| `GET /api/deals/{id}/delete-impact` | |
| `POST /api/deals/{id}/move` | `{stage, index}`; returns the deal and the new order of both columns |
| `GET /api/activities?contact_id=&deal_id=` | A timeline, newest first (by `happened_at`, then `id`) |
| `POST /api/activities` | Log an activity |
| `PUT, DELETE /api/activities/{id}` | Edit / delete (not for `stage_change`) |
| `PATCH /api/activities/{id}/follow-up` | `{done: bool}` |
| `GET /api/dashboard?period=last_12_months\|last_6_months\|calendar_year` | Every figure on the dashboard, computed on the server |

Money goes over the wire as integer cents (`value_cents`, `expected_cents`), already rounded as in [Money and rounding](#money-and-rounding). Dates are `YYYY-MM-DD`, and datetimes are local ISO without a zone.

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

## Frontend

### Layout and navigation

- A left sidebar holds the Ordo wordmark and the five sections, each with an icon: Dashboard, Pipeline, Deals, Contacts, Organizations. The current section is highlighted.
- The main area has a page header with the title on the left and the primary action ("New deal" etc.) on the right.
- It's designed for 1440px wide and must work down to 1280px. Below that, the pipeline board scrolls sideways and nothing else breaks.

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

- **Search:** one box that searches every text column, client-side, as you type.
- **Sorting:** click a heading to sort; click again to reverse. `aria-sort` is set, and an arrow shows the direction.
- **URL state:** search, sort and the contacts status filter live in the URL query, so Back and refresh keep them.
- **Rows:** clicking a row opens the record. Each row also has a "⋯" menu with Edit and Delete.
- **Formatting:** numbers and money are right-aligned in JetBrains Mono.

| Table | Columns | Default sort |
| --- | --- | --- |
| Organizations | Name, Industry, Website, Contacts, Open deals, Open value | Name |
| Contacts | Name, Organization, Job title, Email, Phone, Status | Name |
| Deals | Name, Organization, Main contact, Stage, Value, Probability, Close date (with Late badge) | Close date |

The contacts status filter is a segmented control: All, Lead, Qualified and Customer, each with its count.

### Record pages

Each page has a header panel with the record's fields and Edit and Delete buttons, plus panels for its linked records. Links to deleted or empty relations show "No organization" or "No main contact" in muted text.

- **Organization:** details and notes, then its contacts (name, job title, status) and its deals (name, stage, value, close date). It has no timeline; the intent doesn't ask for one.
- **Contact:** details, organization link, their deals as main contact, and the timeline.
- **Deal:** stage badge, value, probability, expected value (value × probability), close date with Late badge, organization and main contact links, a stage selector that applies the stage-change rules, and the timeline.

### Timeline

- **Order:** newest first.
- **Each entry:** an icon for its kind, the description, when it happened (relative, like "3 days ago", with the exact date on hover), and the other linked record if there is one. For example, a deal timeline shows the contact.
- **Follow-ups:** the date shows as a chip coloured by state (overdue, due today, upcoming, done), with a checkbox to mark it done.
- **Stage changes:** shown in a quieter style, with no edit or delete.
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

Behaviour:

- Required fields are marked.
- Fields are checked on blur and then on every change. Messages show under the field.
- Save is never disabled, so it can always be reached with Tab. Pressing it, or Enter in a field, while the form is invalid saves nothing. Instead it shows every field's message, says how many fields need fixing above the buttons (read out by screen readers), and moves focus to the first invalid field. Saving is still impossible while a field is invalid, as the intent requires. While a save is in progress, the button shows "Saving…" and ignores further presses, but keeps its focus.
- Server errors map onto fields using `error.fields`, with `error.message` above the buttons. Nothing typed is lost.
- **Unsaved changes:** closing a dirty form asks "Discard changes?" with "Keep editing" and "Discard". This covers Cancel, ×, Esc and clicking outside. A `beforeunload` handler covers refresh and closing the tab (concern 10). React Router's `useBlocker` covers leaving the page while a form is dirty.
- After saving, the dialog closes, a short toast confirms ("Deal saved"), and the affected queries refresh.

### Pipeline

- **Summary bar:** open deals count, total open value, and expected revenue (Σ value × probability of open deals).
- **Columns:** six, in stage order. Each header shows a stage colour dot, the name, the count, the total value and the expected revenue, plus a "+" button that opens the deal form with that stage set.
- **Cards:** deal name, organization, value, probability, close date, and the Late badge when late. Clicking a card opens the deal.
- **Dragging:** cards move with dnd-kit sortable, by mouse and by keyboard (space to lift, arrows to move, space to drop). A card can go anywhere in any column, and the drop place is kept.
- **Updates:** the move is applied to the query cache at once, so cards, column totals and board totals change on drop. Then `POST /move` is sent. If it fails, the cache rolls back and a toast says "Couldn't move the deal. It's back where it was."
- **Layout:** each column scrolls on its own, and the page itself doesn't scroll vertically.

### Dashboard

The period selector (Last 12 months, Last 6 months, This year) is a segmented control in the page header. It's kept in the URL and applies to everything marked *(period)*.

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

Which chart variant, layout and decoration to use beyond this is the designer's call (intent). The first look is the priority.

**Chosen layout:** draft A, Ledger (`design/dashboard/draft-a-ledger.html`).
- The revenue chart runs full width at the top.
- Below it is a row of four figure panels: win rate, open pipeline with its stage bar, expected revenue, and overdue follow-ups.
- Then the funnel sits beside the won-and-lost chart, and follow-ups sit beside recent activity.

### Additions after the MVP: for the salesperson (19 Nov 2026)

Agreed with the user after the MVP was done. The ideas and why each was or wasn't built are in `docs/STATUS.md`.

- **Next step.** Each deal from the API carries `next_follow_up`: the earliest follow-up linked to it that isn't done, or null. A pipeline card for an open deal shows it as one line with a calendar icon, coloured like its follow-up state, or "No next step" in muted text. The deal page shows it under "Next step" as a follow-up chip.
- **Quiet deals.** Each deal carries `last_activity_on`: the day of its latest activity, or the day it was made if it has none. An open deal whose last activity is 14 days ago or more shows a Marigold chip, "21 days quiet", on its card and its deal page.
- **Reaching the main contact.** The deal page shows the main contact's email (`mailto:`) and phone (`tel:`) under their name. The contact page's phone is a `tel:` link. These are plain links, not an integration.
- **Repeat order.** The deal page has "Repeat order". It opens the deal form for a new deal with the same name, organization, main contact and value, at New with its usual probability, closing 30 days from today. Saving opens the new deal.
- **Press / to search.** On the three tables, `/` moves focus to the search box, unless focus is already in a field or a dialog is open. The box shows a small `/` hint while empty.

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

These rules follow the brand skill (`.claude/skills/brand/SKILL.md`), which wins over general design taste. Light mode only.

### Typography

- **Instrument Sans:** all UI text. The scale is 28 page title, 20 section, 16 body and inputs, 14 table and secondary text, 12 labels.
- **Instrument Serif:** accents only, such as a greeting on the dashboard. Never for labels or data.
- **JetBrains Mono:** money, counts, percentages, dates in tables, and IDs. Uses tabular figures.

### Colour tokens

| Token | Value | Use |
| --- | --- | --- |
| `page` | `#F0F4F5` | page background |
| `panel` | `#FFFFFF` | panels, cards, dialogs |
| `ink` | `#073B4C` (Midnight) | main text, ≈12:1 on white |
| `ink-muted` | `#52707A` | secondary text, ≈5.3:1 |
| `sea-green` | `#06D6A0` | Won, primary fill (Midnight text) |
| `sea-green-text` | `#037A5B` | Sea Green as text, ≈5.3:1 |
| `marigold` | `#FFC145` | Proposal, fill (Midnight text) |
| `marigold-text` | `#8A5A00` | ≈5.9:1 |
| `coral` | `#F78C6B` | Negotiation, fill (Midnight text) |
| `coral-text` | `#B4471F` | ≈5.4:1 |
| `cerulean` | `#118AB2` | Qualified, information, large fills |
| `cerulean-strong` | `#0C6A8A` | small text on white, and fills behind small white text, ≈6.1:1 |
| `raspberry` | `#EF476F` | Lost, alerts, large fills |
| `raspberry-strong` | `#C42350` | Late badge, overdue, errors, destructive buttons, ≈5.7:1 |
| `sea-mist` | `#CDD8DB` | New, neutral chips, chart gridlines (lighter) |
| `column` | `#E8EEF0` | pipeline column background, a little lighter than Sea Mist so muted text on it reaches 4.5:1 |

Components use these tokens, never a colour of their own. Code that needs a colour as a value, such as a chart or SVG fill, takes it from `frontend/src/ui/tokens.ts`, and a test keeps that file equal to `styles.css`.

The contrast figures are approximate. Check each pair with a contrast tool during the build; every text pair must reach 4.5:1.

**Stage colours:** New Sea Mist, Qualified Cerulean, Proposal Marigold, Negotiation Coral, Won Sea Green and Lost Raspberry (concern 4). **Chart series** follow the brand order: Sea Green, Marigold, Coral, then Cerulean and Raspberry.

### Shapes and surfaces

- **Panels:** 16px radius, no outline, separated from the page by colour and a very soft shadow (`0 1px 2px rgb(7 59 76 / 0.04), 0 8px 24px rgb(7 59 76 / 0.06)`).
- **Controls:** 10px radius. Badges and chips are pill-shaped.
- **Borders to avoid (brand):** no border on one edge of a panel, and no line across the top of the page. Late deals stand out with a badge and coloured date, not a stripe.
- **Gradients:** at most one subtle fill, under the revenue line.
- **Spacing:** a 4px scale. Tables have comfortable 48px rows.
- **Focus:** a visible 2px `cerulean-strong` ring on every interactive element (see [Keyboard and focus](#keyboard-and-focus)).

### Wording

- Plain business English, with short labels and no exclamation marks.
- The page tells the browser not to translate it (`translate="no"`). Chrome's translator swaps the text for its own, which makes React crash on the next change and leaves updated figures stale. Ordo has its own Turkish instead.

### Languages

- Ordo speaks English and Turkish. A Turkish browser opens it in Turkish; any other in English. The **Language / Dil** switch at the bottom of the sidebar changes it, the choice is kept in this browser, and the page reloads in the new language.
- The English text is the key to its Turkish translation (`frontend/src/locales/tr.json`). English stays exactly as written in this spec. The server's messages are English and are translated where they're shown.
- Turkish is plain business Turkish: short labels, the polite form for instructions ("Bir ad girin"), no exclamation marks. The words for each thing are in the glossary in [plan-turkish.md](plan-turkish.md).
- Money stays in US dollars, written the Turkish way in Turkish: `$12.500`, `18 Kas 2026`, `%69`.
- Data is shown as typed. The sample data is in English.
- Money always shows its currency: `$12,500`, and `$1.2M` on chart axes.
- Dates read "18 Nov 2026" in tables and "3 days ago" in timelines.

### Keyboard and focus

Every control can be reached and used with the keyboard alone, and the focused control is always plainly visible.

**Focus:**

- **The ring:** every interactive element shows the 2px `cerulean-strong` ring with a 2px offset when focused from the keyboard (`:focus-visible`). It must reach at least 3:1 contrast against both the page background and white panels.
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
| Table rows | The record's name is a link: Enter opens it. The "⋯" button opens the row menu. |
| Row menu, selects, comboboxes | Arrow keys to move, Enter to choose, Esc to close, typing to filter (comboboxes) |
| Segmented controls (status filter, period, activity type) | One tab stop as a radio group; arrow keys to change |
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
- **Warnings:** `console.warn` output is fixed before the MVP is called done, but doesn't fail a test.

## Sample data

`backend/ordo/seed.py` builds it in code. Content is fixed, using a fixed random seed. All dates are relative to "today", so the data always looks current. `npm run seed` drops and rebuilds every table in one transaction.

| Kind | Amount | Shape |
| --- | --- | --- |
| Organizations | ~20 | Trade customers of a wholesaler/manufacturer: building-supply merchants, hardware retailers, food distributors, automotive-parts dealers, furniture makers, packaging firms, electrical contractors, HVAC installers, hotel groups, hospital suppliers. Realistic names and websites on reserved domains (`.example`). One has no deals yet, to show empty panels. |
| Contacts | ~60 | Every status; buyers, procurement managers, owners, operations leads. Two or three without an organization. |
| Deals | ~80 | Product orders and supply contracts, $2,000 to $250,000. Won and lost spread over the past 12 months with a believable upward trend, so the charts have shape. Open deals at every stage closing over the next 4 months, and 6–8 late. Main contacts always at the deal's organization. |
| Activities | ~180 | Notes, calls and emails over the past year, some linked to both a contact and a deal. A full stage history for every deal that moved. Follow-ups: ~5 overdue, ~2 due today, ~6 upcoming, and a dozen done. |

The sample data has no orphaned activities. They only appear after deletes.

## Testing

`npm test` runs the following in order and fails if any of them fails. The tests use their own database (`ORDO_DB_PATH` pointing at a temp file) and a fixed `ORDO_TODAY`, so they never touch real data and give the same results on any day.

1. **Backend (pytest).**
   - Every data rule in both directions.
   - The stage-change rules: probability reset and kept, close date on Won and Lost, the `stage_change` entry.
   - Move ordering within and across columns.
   - Each delete and its impact counts, and the unlink flags.
   - Every dashboard figure against hand-computed values on a small fixture.
   - The error shapes.
   - The seed's own guarantees: every stage present, late deals, overdue follow-ups, and main contacts at their organizations.
2. **Frontend (Vitest).**
   - The Zod schemas match the rules and messages table.
   - Money and date formatting.
   - Late and follow-up state helpers.
   - The pipeline's optimistic reorder and totals.
   - The unsaved-changes guard.
3. **End to end (Playwright with installed Chrome).** The test run starts the app itself on a fresh seeded database. There is at least one test for each success criterion in the intent:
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
   - **No console errors:** a shared Playwright fixture listens for `console` messages of type error and for `pageerror` events in every test. Any of them fails that test. The "can't reach" test allows only the browser's own failed-request messages for `/api`. A separate test visits every route and opens every dialog, to cover screens no other test reaches.
   - **Keyboard only:** without the mouse, a test does each of these:
     - Tabs through every screen and checks that each focused element shows the focus ring, by checking its computed outline.
     - Creates a deal through its form.
     - Moves a pipeline card to another column and within a column.
     - Logs an activity and marks its follow-up done.
     - Deletes a record through the confirm dialog.
     - Checks where focus lands after each step.

Criterion 9 (use it end to end by hand, checking every screen by eye) is a manual pass done before the MVP is called done. It includes one full pass with the console open and one using only the keyboard. It's recorded in `docs/STATUS.md` with the date and anything found.

## Build order

Each step ends with its tests passing and `docs/STATUS.md` updated.

1. **Skeleton:** root `package.json`, workspaces, `dev.mjs`, FastAPI app with health check, Vite app with layout and routing, fonts, tokens, the focus ring and skip link, test runners wired into `npm test`, and the Playwright console-error fixture, so both rules hold from the first screen.
2. **Data:** schema, stages, rules, error handling, seed and `npm run seed`.
3. **Organizations and contacts:** API, shared table, forms with validation and unsaved-changes guard, record pages, delete with impact.
4. **Deals and activities:** API with stage-change rules, deals table and page, timeline, activity form, follow-ups.
5. **Pipeline:** board, drag and drop, move endpoint, optimistic totals.
6. **Dashboard:** endpoint with all figures, charts, lists, period selector.
7. **Empty and error states** everywhere, then a polish pass on the dashboard and pipeline (the first-look priority).
8. **End-to-end tests** for every criterion, then the manual walk-through.
