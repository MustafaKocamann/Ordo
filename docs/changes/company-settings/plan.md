# Plan: company settings

How [intent.md](intent.md) gets built. The spec is written first (step 1). Where this plan and the spec disagree after that, the spec wins and the plan is the one to fix.

The profile is not CRM data, so it doesn't go in `crm/`. Like `auth`, it's app-wide: `backend/ordo/company.py` on the backend and `frontend/src/company/` on the frontend (see [How the code is organised](../../specs/architecture.md#repo-layout)).

## Steps

### 1. Spec first

- Create `docs/specs/company.md`: the `company` table, the endpoints, the screen, the form and its rules, where the name and the logo show, and the decisions (one row; the logo in the database; name and logo readable signed out; the reset keeps the profile).
- Update the files the intent names: `spec.md` (the summary, a Quality bar item, the index row), `interface.md` (the `/settings/company` route, the top bar), `accounts.md` (the user menu's new item, the sign-in screen, the routes open without signing in), `records.md` (the tax number rule and its message), `architecture.md` (the layout, `company.py` among the top-level modules, the reset keeping `company`), `sample-data.md` (the sample profile), `languages.md` (the new glossary terms: company settings → şirket ayarları, tax office → vergi dairesi, tax number → vergi numarası) and `testing.md` (the new test files).
- Commit the spec on its own, so the review can compare the code with it.

### 2. Table and migration

- In `backend/ordo/db.py`, next to `users`: a `company` table with `id` (INTEGER PRIMARY KEY, CHECK `id = 1`), `name`, `address`, `tax_office`, `tax_number`, `phone`, `email`, `website`, `logo` (LargeBinary, NULL), `logo_type` (TEXT, NULL), and `created_at`, `updated_at`, `updated_by` (→ `users.id` ON DELETE SET NULL). It sits in `db.py`, not `crm/tables.py`, because the reset has to tell it apart from the records, as it does `users`.
- `_write_all()` skips `company` as it skips `users`.
- Create `backend/ordo/migrations/versions/0002_company.py`, which makes the table, turns row level security on and takes the `anon` and `authenticated` roles' rights away, as `0001` does.
- Tests, each failing first: `test_migrations.py` (the migrations still end with exactly `metadata`; `0002` on a database holding the sample data keeps every row), `test_db.py` (a reset keeps the profile; a first start that never finished doesn't touch it).

### 3. Backend rules and endpoints

- Create `backend/ordo/company.py`:
  - The Pydantic model with the rules from the spec, reusing the website, email and phone checks the CRM models use. If those live in a CRM module, move them to a shared place first (the second user rule in [How the code is organised](../../specs/architecture.md#repo-layout)), in a commit of their own with no change in behaviour.
  - `GET /api/company`: the whole profile without the logo bytes, with `has_logo`, `updated_at` and `updated_by_name`. With no row yet (a shared database initialised before this change), an empty profile.
  - `PUT /api/company`: saves the profile (inserts the row the first time), sets `updated_by`.
  - `PUT /api/company/logo`: the image as the request body, its type from the first bytes (PNG, JPEG, WebP); anything else, or over 512 KB, is a 422 `validation_error` with its own message. `DELETE /api/company/logo` removes it.
  - `GET /api/company/public`: `{name, has_logo}`, open. `GET /api/company/logo`: the image with its type, `X-Content-Type-Options: nosniff` and a short cache, open; 404 without one.
- In `main.py`: the router, behind `current_user`, except the two open routes, which sit on a router of their own so the open set stays easy to see.
- The messages go in `shared/cases.json` and `tr.json`; the backend test that fails on an unlisted message keeps them in step.
- In `seed.py`: the sample profile, written by the first start only when there's no row. Its name and details are made up, on a reserved domain (`.example`), with no logo.
- Tests: create `backend/tests/test_company.py` (each rule and message, the logo's types, size and content sniffing, the open routes signed out and every other route answering 401, `updated_by` set by a save), update `test_seed.py` and `test_main.py`.

### 4. Frontend

- Create `frontend/src/company/`: `api.ts` (types, the queries, the Zod schema with the same rules and messages), `CompanySettingsPage.tsx` (the page header, the form on the page rather than in a dialog, the logo with Replace and Remove, the "Last changed by" line) and their tests.
- The form on the page follows [Forms](../../specs/interface.md#forms): checked on blur and on change, Save never disabled, server errors on their fields, "Discard changes?" through `useBlocker` and `beforeunload`, and the values taken once when it opens, so a reload doesn't overwrite what's typed. If the dialog form's pieces assume a dialog, take out what both need rather than copying it.
- `routes.tsx`: `/settings/company`. `UserMenu.tsx`: a "Company settings" item above the divider. `AppLayout.tsx`: the logo (32px high, scaled to fit) and the name, left of the user menu; nothing when there's no name. `SignInPage.tsx`: the logo and the name above the heading, from `GET /api/company/public`.
- Saving refreshes the profile and the public query, so the top bar changes at once.
- `en.json` and `tr.json`: every new string. Follow the `brand` skill for the page.
- Tests, each failing first: the form's rules and messages, `shared/cases.json` cases, the unsaved-changes prompt, the top bar updating after a save, the sign-in screen with and without a logo, a failed reload keeping the form, `reload.test.tsx` for the new screen.

### 5. End to end

- Create `e2e/company-settings.spec.ts`: open it from the user menu, change the name and see it in the top bar, refresh, sign in as Sam and see Ayşe's change, upload a PNG and see it on the sign-in screen after signing out, refuse an SVG, remove the logo. Restore the profile at the end, so other specs see the sample profile.
- Update the light-mode baselines the top bar and the sign-in screen change, on Windows, and check them by eye.

### 6. Check, record, review

- `npm run check`, then push, and ask the person for CI's result on the last commit.
- `ui-check` over the new screen, the top bar and the sign-in screen, in both themes and both languages.
- `docs/STATUS.md`: the work, the date, the test counts.
- The `reviewer` subagent, then the independent review in [independent-review.md](independent-review.md), then the fixes, then [docs/IMPROVE.md](../../IMPROVE.md) before the merge.

## By hand

- On a copy of the shared database's schema (or a temporary Postgres), `0002` runs over existing data, and a REST read of `company` with the publishable key is refused.
- After the deploy, the sign-in screen at the onrender.com address shows the name and logo the team saved.

## Review Focus

1. **The open routes.** Only `GET /api/company/public` and `GET /api/company/logo` answer signed out, and they give only the name and the image. Every other profile route answers 401 without a token.
2. **The logo upload.** Its type comes from its bytes, not its name or `Content-Type`; SVG and anything else is refused; the size limit is checked before the whole body is held in memory; the image is served with its own type and `nosniff`.
3. **The reset and the first start.** Neither deletes the team's profile; the first start writes the sample one only when there is none; a first start that stopped partway is still undone in full.
4. **The migration.** `0002` keeps existing data, matches `metadata`, and turns row level security on with the roles' rights taken away, as `0001` does.
5. **Rules in step.** The Zod schema and the Pydantic model refuse the same values with the same messages, and every case is in `shared/cases.json`.
6. **The form on a page.** Unsaved changes ask first, a reload doesn't overwrite what's typed, and a failed reload keeps the form, as in the dialogs.
7. **The spec matches the code**, `company.md` included, and the diff holds only this change.
