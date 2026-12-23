# Plan: companies

How [intent.md](intent.md) gets built. The spec is written first (step 1). Where this plan and the spec disagree after that, the spec wins and the plan is the one to fix. A choice made while building that departs from either goes into the area file in the same commit.

The risk is high: the data model, who may read what, and keeping companies apart. So the plan is reviewed by someone independent before any code is written (step 0), and every step after it starts with a test that fails.

Companies are not a business area, so they don't go in `crm/`. Like `auth`, they're app-wide: `backend/ordo/companies.py` and `frontend/src/company/` (see [How the code is organised](../../specs/architecture.md#repo-layout)).

## Steps

### 0. Independent review of this plan

- A reviewer who didn't write it reads `intent.md` and this plan against the code, and lists what would let one company see another's data, lose data in the migration, or break what works today. Its findings and how each was settled go at the end of this file, under [Plan review](#plan-review).
- The person approves the plan as it stands after that, before step 1.

### 1. Spec first

- Create `docs/specs/companies.md`: the `companies` and `memberships` tables; joining (set up, added by email, claimed on the next request, removed); the profile's rules and messages; the endpoints; the setup screen and the Company settings page; how separation works and what proves it; the 403 `no_company` answer; the decisions (one company per person, no sign-up page, separation in the backend rather than row level security, 404 not 403 for another company's record, no logo yet).
- Update the area files the intent names. In particular:
  - `records.md`: `company_id` on every table, the per-company unique rules, a link to another company's record refused like a missing one.
  - `architecture.md`: the layout, the migration, the reset of one company, the new error code.
  - `accounts.md`: the third local account, the user menu's new item, a removed member.
  - `billing.md`, `pipeline.md`, `accounting.md`: numbers, card order and books per company. `accounting.md`: `books_opened_at` on the company, not in `ordo_meta`.
  - `sample-data.md`: the sample company and its members in local mode.
  - `languages.md`: Company = Şirket, Company settings = Şirket ayarları, Members = Üyeler, Tax office = Vergi dairesi, Tax number = Vergi numarası.
  - `spec.md`: the summary, Not in Ordo yet, a Quality bar item for separation, the index row.
- Mark [company-settings](../company-settings/intent.md) as taken in by this change, at the top of its intent, and its entry in `STATUS.md`.
- Commit the spec on its own, so the review can compare the code with it.

### 2. Tables and migration

- In `backend/ordo/companies.py`:
  - `companies`: `id`, `name`, `address`, `tax_office`, `tax_number`, `phone`, `email`, `website`, `books_opened_at`, and the four stamps.
  - `memberships`: `id`, `company_id` (→ companies, NOT NULL), `email_key` (UNIQUE: one company per person), `user_id` (→ users, UNIQUE, NULL until claimed, ON DELETE SET NULL), `created_at`, `created_by`.
- In the three `tables.py` files: `company_id INTEGER NOT NULL → companies`, indexed, on every table but `users`, `ordo_meta`, `companies` and `memberships`. The lines tables and `journal_lines` get it too, so no query can reach a row without it. Unique rules become per company and get explicit names: `(company_id, name_key)` on organizations and products, `(company_id, email_key)` on contacts, `(company_id, number)` on quotes and invoices, `(company_id, number_key)` on bills. `ix_deals_stage_position` becomes `(company_id, stage, position)`.
- `backend/ordo/migrations/versions/0005_companies.py`, with `op.batch_alter_table` so it also runs on SQLite in `test_migrations.py`:
  1. Make both tables, turn row level security on, and take the `anon` and `authenticated` roles' rights away, as `0001` does.
  2. If the database holds any person or any row: insert company 1, "Ordo", with `books_opened_at` from `ordo_meta`; one membership for every person in `users`, claimed. A database with nothing in it gets no company: its first start writes the sample one.
  3. On each table: add `company_id`, set it to 1, then make it NOT NULL with its foreign key and index. Swap the unique rules and the deals index.
  4. Delete `books_opened_at` from `ordo_meta`, and move the companies id counter past 1 on Postgres.
  - `downgrade()` undoes all of it, and refuses, naming why, when there's more than one company: the old unique rules couldn't hold.
- Tests first:
  - `test_migrations.py`: the migrations still end with exactly `metadata`. `0005` on a database at `0004` holding a row of every table, two people and `books_opened_at` puts every row in company 1, makes both people members and moves the marker. `0005` on an empty database makes no company. Downgrade brings `0004`'s schema back with the rows, and refuses with two companies.
  - A new `test_company_tables.py`: every table in `metadata` but the four has a NOT NULL, indexed `company_id` with its foreign key. This is the guard for a table added later.

### 3. Membership and the company of a request

- In `companies.py`:
  - `current_company`, depending on `current_user`, gives the company id. It looks the membership up by user id. If there's none, it looks for an unclaimed one by the email's key and claims it in a write. If there's still none, it answers 403 `no_company`, "Set up your company to continue." It caches nothing between requests, so a removed member is refused at their next one. `CompanyId` is its annotated type.
  - Routes:
    - `GET /api/company`: the profile, with `updated_by_name`.
    - `POST /api/company`: set up. Allowed only with no membership; otherwise 409 "You already belong to a company."
    - `PUT /api/company`: edit the profile.
    - `GET /api/company/members`: the email, the name from `users` once joined, whether they've joined, and who added them.
    - `POST /api/company/members`: `{email}`. A key already in any membership gets 409 "This person already belongs to a company."
    - `DELETE /api/company/members/{id}`: refuses your own with 422 "You can't remove yourself." Another company's member is 404.
  - The profile's Pydantic model reuses the website, email and phone checks. If they live in a CRM module, they move to a shared place first, in a commit of their own with no change in behaviour.
- `auth.py`: Lale Kaya (`lale@ordo.local`) joins `LOCAL_ACCOUNTS`.
- `main.py`: the CRM, billing, accounting and Copilot routers depend on `current_company` as well as `current_user`, so someone with no company gets 403 on all of them, Copilot included, and spends no model calls. The company routes sit on a router of their own that needs only `current_user`.
- Messages go in `shared/cases.json` and `tr.json`, with the profile's cases.
- Tests first, in a new `test_companies.py`:
  - setting up, and the 409 on a second try;
  - each profile rule and message;
  - adding by email, and the 409 for someone in another company;
  - claiming on the next request: a token for that email, then a request, joins them;
  - removing, after which their next request is 403;
  - "can't remove yourself";
  - another company's member is 404;
  - a person with no company gets 403 `no_company` on every route of the four routers. That test goes over the app's routes, not a list.

### 4. Every route keeps to its company

Area by area, each with the isolation tests of step 5 for that area written first, then the code:

- **CRM:** `organizations.py`, `contacts.py`, `deals.py` (with the pipeline's move and renumbering per company), `products.py`, `activities.py` (timelines, follow-ups), `dashboard.py`, `search.py`, and the `industries` list.
- **Billing:** `documents.py` (the next number per company, lines carrying `company_id`), `quotes.py`, `invoices.py`, `bills.py`.
- **Accounting:** `journal.py` (`post` and `reverse` take the document's company; `open_books(conn, company_id)` sets `companies.books_opened_at`; `open_books_if_new` opens every company that isn't yet) and `reports.py` (every query filters entries and lines by company).

The same rules in every module:

- Every `select`, `update` and `delete` on a business table has `table.c.company_id == company_id`. Every `insert` sets it.
- `_get` and every "does it exist" check are by id **and** company, so another company's id is 404.
- Every id that comes in a body (`organization_id`, `contact_id`, `deal_id`, `product_id`, `quote_id`) is checked against the company. Another company's id gets exactly the answer a missing id gets today: the foreign key only says the row exists somewhere.
- The per-company unique checks (`_check_name` and the like) look within the company.
- The write lock stays as it is: one for the whole database.

### 5. Separation proven over every route

`backend/tests/test_company_isolation.py`, on two companies: the sample company with Ayşe, and Lale's, set up through the API with one of each kind of record (an organization, a contact, a deal, a product, an activity, a quote with a line, an invoice sent and paid, a bill paid).

- **Reads:** every GET route in the app's OpenAPI schema, called as Lale. A route with an id, given the sample company's id, answers 404. A list or a figure holds exactly Lale's records and totals. A table `READS` says how to check each route. A first test fails when a GET route is in neither `READS` nor the short list of routes with no company data (`/api/health`, Copilot's status).
- **Writes:** every PUT, PATCH, POST and DELETE route with an id, called as Lale on the sample company's record, answers 404, and the record is unchanged afterwards.
- **Links:** every body field ending in `_id`, found in the OpenAPI schema rather than listed by hand, sent with the sample company's id, gets the same answer as a missing id, and nothing is written.
- **Both ways:** the same reads run as Ayşe against Lale's ids.
- `test_reads_one_moment.py`: the company routes join `QUERIES` where they need it.
- The frozen books checks (`test_books_checks.py`) run per company, on both companies, after every action.

### 6. Sample data and the reset

- `seed.py`: `build_company(conn, company_id)` writes the sample records into one company and opens its books. `build(conn)` (the first start and `seed:local`) makes the sample company, writes its records with the fixed ids the end-to-end tests use, and, in local mode only, the memberships of Ayşe and Sam. Lale gets none.
- `npm run seed` on Supabase: after the project ID, it lists the companies and asks for the name of the one to reset. A wrong or empty answer prints "Nothing was changed." It deletes that company's records, its journal included, and writes the sample records with each table's ids moved past its largest, links moved alike. It keeps the profile, the members and every other company.
- `db.py`: `_write_all` (whole file) clears `companies` and `memberships` too, keeping only `users`. A new `replace_company` does the one-company reset in one transaction.
- Tests: `test_seed.py` (the sample company and local members; a one-company reset leaves the other company's rows exactly as they were, and both sets of books balance; the confirmation's refusals) and `test_db.py`.

### 7. Frontend

- `frontend/src/company/`:
  - `api.ts`: types, the `["company"]` and `["company", "members"]` queries, the Zod schemas with the same rules and messages.
  - `CompanySetupPage.tsx`: the sign-in screen's panel with "Set up your company", Name and "Create company". A line says to ask a teammate to add your email if your company already uses Ordo. Sign out is there too.
  - `CompanySettingsPage.tsx`: a record page. The profile is shown as details with an Edit button opening `CompanyForm` in a `FormDialog`. Members are listed with Add member (a `FormDialog`) and Remove (`ConfirmDelete`). Using dialogs rather than a form on the page keeps one blocker at a time (see Known traps in `REVIEW.md`).
- `ui/AuthGate.tsx`: once signed in, it asks for the company. A 403 `no_company` shows the setup screen; creating one opens the dashboard. Focus goes to the heading, as after signing in.
- `api.ts`: a 403 `no_company` from any request (a member removed while working) makes the gate ask again, and drops everything loaded, as the end of a session does.
- `ui/AppLayout.tsx`: the company's name in the top bar, left of the user menu. `ui/UserMenu.tsx`: "Company settings" above the divider. `routes.tsx`: `/settings/company`.
- `en.json` and `tr.json`: every new string. Follow the `brand` skill.
- Tests first:
  - the gate's three states;
  - setting up;
  - the form's rules against `shared/cases.json`;
  - members: adding, the 409 on its field, removing, and no Remove on yourself;
  - the top bar after a save;
  - a removed member's 403 taking them to setup with nothing left on screen;
  - `reload.test.tsx` for the new page.

### 8. End to end

- `e2e/companies.spec.ts`:
  - Lale signs in, sets up "Kuzey Tekstil", and sees the empty states.
  - She adds an organization "Acme" and a deal. Ayşe, in another browser context, has her own "Acme" and sees neither of Lale's.
  - Lale opens the address of one of Ayşe's deals and gets not found. The top-bar search finds only her own.
  - Ayşe renames her company and sees it in the top bar.
  - Ayşe removes Sam, and Lale adds him. Sam's next sign-in opens Kuzey Tekstil.
  - It reseeds at the start and the end, so other specs see the sample company.
- `auth.setup.ts`: `/settings/company` joins the warmed screens.
- Remake the light-mode baselines the top bar changes (Windows, then `npm run baselines:linux`), and check them by eye.

### 9. Check, record, review

- `npm run check`, then push (the person's), and ask for CI's result on the last commit.
- `ui-check` over the setup screen, Company settings and the top bar, in both themes and both languages, signed in as Ayşe and as Lale.
- `docs/STATUS.md`: the work, the date, the test counts.
- The `reviewer` subagent, then the fixes, then [docs/IMPROVE.md](../../IMPROVE.md) before the merge.

## By hand

- On a local Postgres in Docker, never the team's database: build the `0004` schema with the sample data and two people, run `0005`, check every row is in company 1, sign in, then run the downgrade.
- **Before the deploy, the person** takes a `pg_dump` of the shared database. Agents don't touch the team's data.
- After the deploy: the team sees its data under "Ordo", renames it, and a REST read of `companies` or `memberships` with the publishable key is refused.

## Review Focus

1. **No route crosses companies.** Every query on a business table filters by the request's company, every insert sets it, and the isolation tests go over every route and fail on one they don't cover. Look for a query the tests can't reach (a subquery, a count, a join through a line or a journal table).
2. **Links.** An id in a body from another company is refused exactly like a missing one, in every create and update, Copilot's changes included.
3. **Where the company comes from.** Only the membership of the person in the token; never the body, the query or a header. Claiming by email happens only for an unclaimed membership, and relies on sign-ups being off in Supabase.
4. **The migration.** `0005` loses no row, matches `metadata`, swaps the unique rules without a gap, turns row level security on for the new tables, and its downgrade works or refuses clearly.
5. **Per-company rules.** Numbers, card order, unique names and emails, the books' opening and the frozen checks are all per company.
6. **The reset.** `npm run seed` changes one named company only, after its confirmations. `seed:local` still gives the e2e tests their fixed ids.
7. **A removed member** gets 403 at their next request, and the screen keeps nothing from the company they left.
8. **What's said to another company.** 404 for their records. Adding a member who's in another company says so, which tells the adder that this email uses Ordo; that's accepted in the spec's decisions, or changed.
9. **The spec matches the code**, `companies.md` included, and the diff holds only this change.

## Plan review

Filled in by step 0.
