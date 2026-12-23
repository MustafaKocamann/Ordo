# Plan: companies

How [intent.md](intent.md) gets built. The spec is written first (step 1). Where this plan and the spec disagree after that, the spec wins and the plan is the one to fix. A choice made while building that departs from either goes into the area file in the same commit.

The risk is high: the data model, who may read what, and keeping companies apart. So the plan was reviewed by someone independent before any code (step 0, [Plan review](#plan-review)), and every step after it starts with a test that fails.

Companies are not a business area, so they don't go in `crm/`. Like `auth`, they're app-wide: `backend/ordo/companies.py` and `frontend/src/company/` (see [How the code is organised](../../specs/architecture.md#repo-layout)).

## Steps

### 0. Independent review of this plan

Done on 23 Dec 2026: see [Plan review](#plan-review). The person approves the plan as it stands now, and the frozen checks' new version (step 2), before step 1.

### 1. Spec first

- Create `docs/specs/companies.md`: the `companies` and `memberships` tables; joining (set up, added by email, claimed on the next request, removed); the profile's rules and messages; the endpoints; the setup screen and the Company settings page; how separation works and what proves it; the 403 `no_company` answer; the decisions (one company per person; no sign-up page; separation in the backend, not row level security; 404, not 403, for another company's record; claiming by email relies on sign-ups being off and Supabase's "Secure email change" being on; adding a member who's in another company says so, which tells the adder that this email uses Ordo, accepted at this size; no logo yet).
- Update the area files the intent names. In particular:
  - `records.md`: `company_id` on every record table, the per-company unique rules, a link to another company's record refused like a missing one.
  - `architecture.md`: the layout, the migration, the reset of one company, an out-of-date local file, the new error code.
  - `accounts.md`: the third local account, the user menu's new item, a removed member.
  - `billing.md`, `pipeline.md`, `accounting.md`: numbers, card order and books per company. `accounting.md`: `books_opened_at` on the company, set when the company is made.
  - `sample-data.md`: the sample company, and its members in local mode only.
  - `testing.md`: the new test files, the frozen file's new version, the e2e fixture's 403.
  - `languages.md`: Company = Şirket, Company settings = Şirket ayarları, Members = Üyeler, Tax office = Vergi dairesi, Tax number = Vergi numarası.
  - `spec.md`: the summary, Constraints (the reset), Not in Ordo yet, Quality bar item 1 (on a fresh Supabase database the sample company has no members) and a new item for separation, the index row.
- Mark [company-settings](../company-settings/intent.md) as taken in by this change, at the top of its intent, and its entry in `STATUS.md`.
- `README.md` stays as it is (REVIEW.md, Documentation), though its `npm run seed` paragraph will describe the old reset; the person decides whether to change it.
- Commit the spec on its own, so the review can compare the code with it.

### 2. The frozen books checks, a new version

`test_books_checks.py` is frozen, and only the person approves a new version (accounting.md, Decisions). This change can't keep it as it is: it inserts invoices and bills without a company and calls `open_books(conn)`.

- The new version changes only what the companies need: its `conn` fixture makes a company, every insert sets `company_id`, `open_books` gets the company, and each check reads one company's books. No check is loosened: each still asserts what it asserted.
- The diff is shown to the person on its own, with the new hash for `scripts/check-frozen.mjs`. They approve it before it's committed, and `accounting.md` records the date.

### 3. Tables and migration

- In `backend/ordo/companies.py`:
  - `companies`: `id`, `name`, `address`, `tax_office`, `tax_number`, `phone`, `email`, `website`, `books_opened_at`, and the four stamps.
  - `memberships`: `id`, `company_id` (→ companies, NOT NULL), `email_key` (UNIQUE: one company per person), `user_id` (→ users, UNIQUE, NULL until claimed, ON DELETE SET NULL), `created_at`, `created_by`.
- In the three `tables.py` files: `company_id INTEGER NOT NULL → companies`, indexed, on organizations, contacts, deals, products, activities, quotes, invoices, bills and journal_entries. The lines tables (`quote_lines`, `invoice_lines`, `journal_lines`) don't get it: they're reached only through their document or entry, and the isolation tests check every figure built from them. The unique rules become per company, with explicit names: `uq_organizations_company_name_key`, `uq_products_company_name_key`, `uq_contacts_company_email_key`, `uq_quotes_company_number`, `uq_invoices_company_number`, `uq_bills_company_number_key`. `ix_deals_stage_position` becomes `ix_deals_company_stage_position`.
- Responses keep their shapes: `company_id` is taken out of every record a route returns, as `name_key` is.
- `backend/ordo/migrations/versions/0005_companies.py`, with `op.batch_alter_table` and a `naming_convention` for SQLite's unnamed rules:
  1. Make both tables and turn row level security on for them, as `0002` to `0004` do. The roles' rights were taken away for later tables by `0001`, so there's no second revoke.
  2. In SQL that works offline (`--sql`): insert company 1, "Ordo", only `WHERE EXISTS` a row in `users` or in any of the nine record tables (`ordo_meta` doesn't count), with `books_opened_at` from `ordo_meta`. Then one membership for each distinct `lower(trim(email))` in `users`, claimed by the row most recently updated.
  3. On each of the nine tables: add `company_id`, set it to 1, then make it NOT NULL with its foreign key and index. Drop the old unique rules by their Postgres names (`organizations_name_key_key`, `contacts_email_key_key`, `products_name_key_key`, `quotes_number_key`, `invoices_number_key`, `bills_number_key_key`) and add the new ones; swap the deals index.
  4. Delete `books_opened_at` from `ordo_meta`, and move the companies id counter past 1 on Postgres.
  - `downgrade()` puts back the same Postgres names, and refuses, naming why, when there's more than one company: the old unique rules couldn't hold.
  - `0005` sets each table's `company_id` with one `UPDATE` built from the table's name, so `test_books_append_only.py` (which looks for the books' table names written next to an update) needs no exception. Built: it passes as it is, and the migration writes only the company, never an amount, an account or a date.
- **An out-of-date local file.** SQLite only runs `create_all`, which never adds a column to a table that's there. On start, a local file whose tables lack `company_id` stops the backend with "This local database is from before companies. Run npm run seed:local to rebuild it (it keeps a backup)." `seed:local` drops and remakes every table but `users`.
- Tests first:
  - `test_migrations.py`, on SQLite with foreign keys off for the migration (set before `BEGIN`), as Postgres doesn't fire them on a column change:
    - the migrations still end with exactly `metadata`;
    - `0005` on a database at `0004` holding a row of every table, lines included, and two `users` rows with the same email in different case: every row in company 1, every link and line count as it was, one membership for that email, the marker moved;
    - `0005` on an empty database makes no company;
    - upgrade, downgrade, then upgrade again; the downgrade refuses with two companies;
    - the offline SQL holds `0005`'s statements and still exactly one revoke.
  - A new `test_company_tables.py`: every table in `metadata` but `users`, `ordo_meta`, `companies`, `memberships` and the three lines tables has a NOT NULL, indexed `company_id` with its foreign key. The guard for a table added later: it must be in that list or have the column.
  - `test_db.py`: a local file from before companies stops the start with the message; `seed:local` rebuilds it.

### 4. Membership and the company of a request

- In `companies.py`:
  - `current_company`, depending on `current_user`, gives the company id. In one `db.write()`, it looks the membership up by user id, else claims an unclaimed one by the email's key, so two first requests can't both claim. If there's still none, 403 `no_company`, "Set up your company to continue." It caches nothing between requests, so a removed member is refused at their next one. `CompanyId` is its annotated type.
  - Routes:
    - `GET /api/company`: the profile, or `{"company": null}` with 200 for someone with none, so the gate's own check isn't an error.
    - `POST /api/company`: set up. It claims a pending membership first, inside the write; with one, 409 "You already belong to a company." The new company's `books_opened_at` is set as it's made, so the opening at start never posts its records twice.
    - `PUT /api/company`: edit the profile.
    - `GET /api/company/members`: each member's email, their name from `users` once joined, and whether they've joined.
    - `POST /api/company/members`: `{email}`. A key already in any membership gets 409 "This person already belongs to a company."
    - `DELETE /api/company/members/{id}`: refuses your own with 422 "You can't remove yourself." Another company's member is 404.
  - The profile's Pydantic model reuses the website, email and phone checks. If they live in a CRM module, they move to a shared place first, in a commit of their own with no change in behaviour.
- `auth.py`: Lale Kaya (`lale@ordo.local`) joins `LOCAL_ACCOUNTS`.
- `main.py`: the CRM, billing, accounting and Copilot routers depend on `current_company` as well as `current_user`, so someone with no company gets 403 on all of them, Copilot included, and spends no model calls. The company routes sit on a router of their own that needs only `current_user`.
- `test_reads_one_moment.py`: the lookup runs in a write, which the test already sets aside (sign-in writes in one too). Its docstring says so.
- `conftest.py`: `empty_client` makes an empty company with Ayşe and Sam as members; `client` gets the sample company. Helpers that insert rows directly (`test_db.one_org`, `test_journal`) set `company_id`.
- Messages go in `shared/cases.json` and `tr.json`, with the profile's cases.
- Tests first, in a new `test_companies.py`:
  - setting up, and the 409 on a second try;
  - setting up when already added by email: the pending membership is claimed and the answer is 409, not a 500;
  - a new company's books: send an invoice, run `open_books_if_new`, and the entry count stays the same;
  - each profile rule and message;
  - adding by email, and the 409 for someone in another company;
  - claiming on the next request: a token for that email, then a request, joins them;
  - removing, after which their next request is 403;
  - "can't remove yourself";
  - another company's member is 404;
  - a person with no company gets 403 `no_company` on every route of the four routers. That test goes over the app's routes, not a list.

### 5. Every route keeps to its company

Area by area, each with the isolation tests of step 6 for that area written first, then the code:

- **CRM:** `organizations.py`, `contacts.py`, `deals.py` (with the pipeline's `_column` and `_renumber` per company), `products.py`, `activities.py` (timelines, follow-ups), `dashboard.py`, `search.py`, and the `industries` list.
- **Billing:** `documents.py` (the next number per company), `quotes.py`, `invoices.py`, `bills.py`.
- **Accounting:** `journal.py` (`post` and `reverse` take the document's company; `open_books(conn, company_id)` sets `companies.books_opened_at`; `open_books_if_new` opens every company whose `books_opened_at` is empty, which only the migration's company can be) and `reports.py` (every query joins lines to their entry and filters the entry by company).

The same rules in every module:

- Every `select`, `update` and `delete` on a record table has `table.c.company_id == company_id`, subqueries and counts included. Every `insert` sets it. A line is read or written only through its document or entry, after that document or entry is checked.
- `_get` and every "does it exist" check are by id **and** company, so another company's id is 404.
- Every id that comes in a body, a nested line (`lines[].product_id`) or a query string (`contact_id`, `deal_id` on activities; `id` on the ledger) is checked against the company. Another company's id gets exactly the answer a missing id gets today: the foreign key only says the row exists somewhere.
- The per-company unique checks (`_check_name` and the like) look within the company.
- The write lock stays as it is: one for the whole database.

### 6. Separation proven over every route

`backend/tests/test_company_isolation.py`, on two companies: the sample company with Ayşe, and Lale's, set up through the API with one of each kind of record (an organization, a contact, a deal, a product, an activity, a quote with a line, an invoice sent and paid, a bill paid).

- **Reads:** every GET route in the app's OpenAPI schema, called as Lale. A route with an id, given the sample company's id, answers 404. A list or a figure holds exactly Lale's records and totals. A table `READS` says how to check each route. A first test fails when a GET route is in neither `READS` nor the short list of routes with no company data (`/api/health`, Copilot's status, `/api/company`).
- **Writes:** every PUT, PATCH, POST and DELETE route with an id, called as Lale on the sample company's record, answers 404.
- **Links:** every id field in a body, a nested line or a query string, found in the OpenAPI schema rather than listed by hand, sent with the sample company's id, gets the same answer as a missing id, and nothing is written.
- **Nothing else moves:** a snapshot of every sample-company row in every table, lines included, is taken before Lale's write routes run (her own creates, moves, renumbers, deletes and billing actions included) and is identical afterwards.
- **Links stay inside a company:** a check that walks every foreign key in `metadata` (except to `users` and `companies`) and asserts that the linked rows are in the same company, through the document or entry for a line. It runs after this suite, after `replace_company`, and in `test_seed.py`.
- **Both ways:** the same reads run as Ayşe against Lale's ids.
- `test_reads_one_moment.py`: the company routes join `QUERIES` where they need it.
- The frozen books checks (step 2) hold for each company.

### 7. Sample data and the reset

- `seed.py`: `build_company(conn, company_id)` writes the sample records into one company and opens its books, setting `books_opened_at`. `build(conn)` (the first start and every SQLite reset) makes the sample company, writes its records with the fixed ids the end-to-end tests use, and, in local mode only, the memberships of Ayşe and Sam. Lale gets none.
- On SQLite, the reset is always the whole file, after its backup, without asking: `seed:local`, and the e2e `reseed()`, which runs `python -m ordo.seed` in test mode.
- `npm run seed` on Supabase: after the project ID, it lists the companies and asks for the name of the one to reset. A wrong or empty answer prints "Nothing was changed." In one transaction (`db.replace_company`), it deletes that company's records, its journal included, and writes the sample records with one id offset per table (past that table's largest id), links moved by the offset of the table they point to; then `_move_id_counters`. It keeps the profile, the members and every other company. `test_books_append_only.py` allows `db.py` as it does today: it stays the one module that deletes journal rows.
- Tests: `test_seed.py` (the sample company and its local members; a one-company reset leaves the other company's rows exactly as they were, both sets of books balance, and the links check of step 6 passes; the confirmation's refusals) and `test_db.py`.

### 8. Frontend

- `frontend/src/company/`:
  - `api.ts`: types, the `["company"]` and `["company", "members"]` queries, the Zod schemas with the same rules and messages.
  - `CompanySetupPage.tsx`: the sign-in screen's panel with "Set up your company", Name and "Create company". A line says to ask a teammate to add your email if your company already uses Ordo. Sign out is there too.
  - `CompanySettingsPage.tsx`: a record page. The profile is shown as details with an Edit button opening `CompanyForm` in a `FormDialog`. Members are listed with Add member (a `FormDialog`) and Remove (`ConfirmDelete`). Using dialogs rather than a form on the page keeps one blocker at a time (REVIEW.md, Known traps).
- `ui/AuthGate.tsx`: once signed in, it asks for the company. `{"company": null}` shows the setup screen; creating one opens the dashboard. Focus goes to the heading, as after signing in.
- `api.ts`: a 403 `no_company` from any request (a member removed while working) drops everything loaded and makes the gate ask again, once per session, guarded by the session number as `expireSession` is, so it can't loop.
- `ui/AppLayout.tsx`: the company's name in the top bar, left of the user menu. `ui/UserMenu.tsx`: "Company settings" above the divider. `routes.tsx`: `/settings/company`.
- `en.json` and `tr.json`: every new string. Follow the `brand` skill.
- Tests first:
  - the gate's three states;
  - setting up;
  - the form's rules against `shared/cases.json`;
  - members: adding, the 409 on its field, removing, and no Remove on yourself;
  - the top bar after a save;
  - a removed member's 403 taking them to setup with nothing left on screen, and no second request loop;
  - `reload.test.tsx` for the new page.

### 9. End to end

- `e2e/fixtures.ts`: a 403 from `/api/` joins the responses the screen handles on purpose (a removed member's `no_company`, and the existing `read_only`).
- `e2e/companies.spec.ts`:
  - Lale signs in, sets up "Kuzey Tekstil", and sees the empty states.
  - She adds an organization "Acme" and a deal. Ayşe, in another browser context, has her own "Acme" and sees neither of Lale's.
  - Lale opens the address of one of Ayşe's deals and gets not found. The top-bar search finds only her own.
  - Ayşe renames her company and sees it in the top bar.
  - Ayşe removes Sam, and Lale adds him. Sam's next sign-in opens Kuzey Tekstil.
  - It reseeds at the start and the end, so other specs see the sample company.
- `auth.setup.ts`: `/settings/company` joins the warmed screens.
- Remake the light-mode baselines the top bar changes (Windows, then `npm run baselines:linux`), and check them by eye.

### 10. Check, record, review

- `npm run check`, then push (the person's), and ask for CI's result on the last commit.
- `ui-check` over the setup screen, Company settings and the top bar, in both themes and both languages, signed in as Ayşe and as Lale.
- `docs/STATUS.md`: the work, the date, the test counts.
- The `reviewer` subagent, then the fixes, then [docs/IMPROVE.md](../../IMPROVE.md) before the merge.

## By hand

- On a local Postgres in Docker, never the team's database: build the `0004` schema with the sample data and two people, run `0005`, check every row is in company 1, sign in, then run the downgrade.
- **Before the deploy, the person:**
  - takes a `pg_dump` of the shared database (agents don't touch the team's data);
  - checks in Supabase's dashboard that sign-ups are off and "Secure email change" is on;
  - checks that `users` isn't empty, or the team's data would go to a company nobody can join;
  - deploys at a quiet time: between the migration and the new instance serving, the old one's saves fail.
- After the deploy: the team sees its data under "Ordo", renames it, and a REST read of `companies` or `memberships` with the publishable key is refused.

## Review Focus

1. **No route crosses companies.** Every query on a record table filters by the request's company, subqueries and counts included; every insert sets it; lines are reached only through a checked document or entry. The isolation tests go over every route and fail on one they don't cover, and the snapshot shows that nothing in the other company moved.
2. **Links.** An id in a body, a nested line or a query string from another company is refused exactly like a missing one, in every create and update, Copilot's changes included, and the links check finds no row linked across companies.
3. **Where the company comes from.** Only the membership of the person in the token; never the body, the query or a header. Claiming by email happens only for an unclaimed membership, in a write, and relies on sign-ups being off and "Secure email change" on.
4. **The migration.** `0005` loses no row or link, matches `metadata`, swaps the named unique rules without a gap, turns row level security on for the new tables, works offline, survives duplicate emails, and its downgrade works or refuses clearly.
5. **Per-company rules.** Numbers, card order, unique names and emails, the books' opening (never twice) and the frozen checks are all per company. The frozen file's new version loosens nothing.
6. **The reset.** `npm run seed` changes one named company only, after its confirmations, and keeps the other's rows identical. SQLite resets stay whole and silent, with the fixed ids.
7. **A removed member** gets 403 at their next request, the screen keeps nothing from the company they left, and the gate doesn't loop.
8. **What's said to another company.** 404 for their records. The member-email 409 is the one accepted exception, recorded in the decisions.
9. **The spec matches the code**, `companies.md` included, response shapes unchanged, and the diff holds only this change.

## Plan review

An independent reviewer (a read-only subagent with no part in writing the plan) read the intent, this plan, the spec and the code on 23 Dec 2026. Verdict: ready after the changes below. Each finding was checked against the code it cites before it was taken; all were taken, as shown.

| # | Finding | Settled by |
| --- | --- | --- |
| C1 | `test_books_checks.py` is frozen, and breaks without an edit (inserts without a company, `open_books(conn)`). | Step 2: a new version, approved by the person with its hash, loosening nothing. |
| C2 | A company set up through the API would have its books opened again at every start. | Step 4: `books_opened_at` set when a company is made; a test that the entry count doesn't change. |
| C3 | Nothing would notice a write that changes the other company's rows (pipeline renumbering, bulk updates), or a link across companies. | Step 6: the snapshot of the other company, and the links check over every foreign key. |
| I1 | `test_reads_one_moment` would fail every GET on the membership lookup's own connection. | Step 4: the lookup runs in a write, which the test sets aside. |
| I2 | `0005` under-specified: unnamed unique rules, SQLite with foreign keys on, offline `--sql`, a second revoke. | Step 3: the names, a naming convention, foreign keys off for the SQLite migration tests, offline SQL, row level security without a revoke, upgrade-downgrade-upgrade. |
| I3 | Two `users` rows with the same email would stop the migration. | Step 3: one membership per lower-cased, trimmed email, claimed by the latest row. |
| I4 | Existing local files never get the new column. | Step 3: the start stops with a message; `seed:local` rebuilds. |
| I5 | Setting up when already added by email would be a 500. | Step 4: claim first, inside the write, then 409. |
| I6 | Test helpers and the e2e console check would fail. | Steps 4 and 9: `empty_client` gets a company; direct inserts set it; `GET /api/company` answers 200 with null; the fixture handles 403. |
| I7 | The e2e reseed must stay silent. | Step 7: SQLite always resets the whole file without asking. |
| I8 | Ids in query strings and nested lines weren't in the links test. | Steps 5 and 6. |
| I9 | `replace_company` needs `_move_id_counters`, one offset per table, and the append-only test's rules. | Steps 3 and 7. |
| Minor | A 403 loop; claiming by email's conditions; the member-email 409; `company_id` in responses; Quality bar item 1 on a fresh Supabase; the deploy window; data with no people; README and `testing.md`. | Steps 1, 3, 8 and By hand. README stays as it is; the person decides. |
| Overbuilt | `company_id` on lines; who added each member; `updated_by_name`. | Lines go without it (step 3); the members list and the profile show neither. |
