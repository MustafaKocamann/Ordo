# Plan: sign-in, search and a user menu

How [intent.md](intent.md) gets built. The spec already describes Ordo with this change in it (commit bbc948d): [accounts.md](../../specs/accounts.md), [search.md](../../specs/search.md), and the changes to the other area files. Where this plan and the spec disagree, the spec wins and the plan is the one to fix.

## Files that change

The work is split into parts. **No file belongs to two parts**, so each part can be built by its own agent, in its own branch off `multi-user`, without touching another's files. A part that needs something from another part uses the interface listed under **Gives** in that part. It never edits that part's files to get it. Four parts run in more than one phase (App shell, Catalogs, End to end and Docs). They're still one agent's files, built a phase at a time.

### Test speed (phase 1)

Every unit test has to run in under a second. Today 50 frontend tests in 14 files take longer, the slowest 4.5 s, and one backend test takes 1.04 s.

- Modify: `frontend/vite.config.ts` (`test.testTimeout: 1_000`), `frontend/src/test-setup.ts` (for example, a fixed size for Recharts' `ResponsiveContainer` in jsdom)
- Create: `backend/conftest.py`, a pytest hook that adds up each test's setup, call and teardown, names those at 1 s or more in a warning, and fails the run if any comes to 5 s or more (the failure was at 1 s until 26 Nov 2026). It sits above `backend/tests/` so it doesn't share a file with the Sign-in backend part.
- Modify, to make them fast with every assertion kept: `frontend/src/ui/ConfirmDelete.test.tsx`, `ui/DataTable.test.tsx`, `ui/DataTable.flush.test.tsx`, `ui/fields.test.tsx`, `ui/FormDialog.test.tsx`, `crm/activities/ActivityForm.test.tsx`, `crm/deals/DealForm.test.tsx`, `crm/pipeline/PipelinePage.test.tsx`
- The other slow files belong to other parts, which make them fast too: `ui/AppLayout.test.tsx` (App shell), `crm/activities/Timeline.test.tsx`, `crm/dashboard/DashboardPage.test.tsx`, `crm/organizations/organizations.test.tsx`, `crm/contacts/contacts.test.tsx` and `crm/deals/deals.test.tsx` (Who added it, frontend), and `backend/tests/test_db.py` (Database).
- **Gives:** the two guards, and a note in its commit of what made the tests slow, so the other parts can fix theirs the same way.

### Database (phase 1)

- Modify: `backend/ordo/settings.py`, `backend/ordo/db.py`, `backend/ordo/seed.py`, `backend/ordo/crm/tables.py`, `pyproject.toml`, `uv.lock`
- Create: `backend/ordo/migrations/env.py`, `backend/ordo/migrations/script.py.mako`, `backend/ordo/migrations/versions/0001_initial.py`
- Tests: modify `backend/tests/test_settings.py`, `test_db.py`, `test_seed.py`; create `backend/tests/test_migrations.py`
- New packages, with the case for each:
  - `psycopg[binary]` 3: SQLAlchemy needs a driver to reach Postgres.
  - `alembic`: the shared database holds the team's data, so a new column has to be added to it, not rebuilt with `create_all`.
  - `pyjwt[crypto]`: checks the ES256/RS256 signature on Supabase's tokens on the server. Signature checking mustn't be written by hand, and asking Supabase on every request would be slow. It's added here, with the other backend packages, so only this part edits `pyproject.toml`.
- **Gives:**
  - In `settings.py`: `DATA_DIR`, `LOCAL_DB` (`data/ordo-local.db`), `is_local()` (true for `ORDO_ENV=test` or `ORDO_LOCAL=1`, and refuses when `RENDER` is set), `database_url()` (rewrites `postgres://` and `postgresql://` to `postgresql+psycopg://`, raises `MissingSetting` with the spec's message), `supabase() -> (url, publishable_key)`. Test mode ignores `DATABASE_URL` and `SUPABASE_*`.
  - In `db.py`: the `users` table (next to `ordo_meta`, so `metadata` always holds it), `make_engine(url)`, `is_postgres(bind)`, an advisory lock at the start of every `write()` on Postgres, `upgrade()` (Alembic on Postgres, `create_all` on SQLite), a first start and reset that delete rows instead of dropping tables, keep `users`, and move the Postgres id sequences past the largest id, and `reset(build, confirm)` that, on Postgres, checks the database and `SUPABASE_URL` name one project, asks for its ID and keeps no backup, and backs up to `data/backups/ordo-local-*.db` on SQLite.
  - In `tables.py`: `created_by` and `updated_by` (`String NULL → users.id ON DELETE SET NULL`) on all four tables, and `deals.value_cents` as `BigInteger`.
  - In `seed.py`: `main(argv, ask=input)`, with `--local`. On Supabase it asks "This replaces all data in Supabase project {ID} with the sample data, for everyone. Type the project ID to go on: ", and a wrong, empty or missing answer prints "Nothing was changed." and exits 1, as does a database in no project or another one than `SUPABASE_URL`, without asking.

### Sign-in backend (phase 1)

- Create: `backend/ordo/auth.py`, `backend/tests/test_auth.py`
- Modify: `backend/ordo/errors.py`, `backend/tests/conftest.py`, `backend/tests/test_errors.py`
- **Gives:**
  - In `errors.py`: `unauthorized()` (401, "Sign in to continue.") and `wrong_password()` (401, "Wrong email or password.").
  - In `auth.py`: `User(id, email, name)`; `verify(token)`, which checks a local HS256 token in local mode and otherwise a Supabase token against the project's JWKS (cached), requiring the issuer, `aud` and `role` of `authenticated`, `exp`, `sub` and `email`; `current_user` and `CurrentUser`, which read the `Authorization` header only and write the person's `users` row the first time this process sees them or their name changes; `created(user, now)` and `changed(user, now)`, the column values for an insert and an update; `health_auth()`, which gives `{"mode": "local"}` or `{"mode": "supabase", "url", "key"}`; the two local accounts and `local_token(user)`; and `router` with `POST /api/local/sign-in`, which answers 404 outside local mode.
  - In `conftest.py`: `client` sends Ayşe's local token by default, `as_user(client, user_id)` switches the person, and `anon_client` sends none. The guard that keeps tests out of real data checks `settings.DATA_DIR` instead of one file.
- `test_auth.py` mounts `auth.router` on a small app of its own, so it doesn't wait for the Backend app part.

### Backend app and deploy (phase 1)

- Modify: `backend/ordo/main.py`, `scripts/dev.mjs`, `package.json` (root)
- Create: `backend/tests/test_main.py`, `Dockerfile`, `.dockerignore`, `render.yaml`
- **Gives:**
  - In `main.py`: `GET /api/health` with `auth` from `health_auth()`; the CRM router included with `dependencies=[Depends(current_user)]`, so the Search part can add its router in `crm/__init__.py` and still be behind sign-in; `auth.router`; and `create_app(frontend=DIST)`, which serves `/assets` and returns `index.html` for any other GET outside `/api/`, while an unknown `/api/...` path keeps the JSON 404. The first start stays in `lifespan`, after `upgrade()`.
  - In `scripts/dev.mjs`: loads `.env` with `process.loadEnvFile()` and stops with the spec's message if a setting is missing; `--local` starts both with `ORDO_LOCAL=1` and without `DATABASE_URL` or `SUPABASE_*`.
  - In the root `package.json`: `dev:local`, `seed` (`uv run --env-file .env python -m ordo.seed`) and `seed:local`.
  - `Dockerfile` and `render.yaml` as in [Deploying](../../specs/architecture.md#deploying), with `TZ=Europe/Istanbul` and the three settings as `sync: false`.
  - Already in `.gitleaks-dir.toml` (commit c58ba82), so no change here: the working-tree scan skips `.env` and `.env.local`. The history scan still covers them, and `.env.example` is still scanned.

### Who added it, backend (phase 1)

- Modify: `backend/ordo/crm/organizations.py`, `contacts.py`, `deals.py`, `activities.py`, `dashboard.py`
- Create: `backend/tests/test_authorship.py`
- Modify where a test compares a whole response: `backend/tests/test_organizations.py`, `test_contacts.py`, `test_deals.py`, `test_activities.py`, `test_dashboard.py`
- **Gives:**
  - Every write route takes `user: CurrentUser`. Inserts use `created(...)`, updates use `changed(...)`, and so do the unlinks a delete makes. Renumbering the cards a move passes isn't a change to them.
  - The `stage_change` activity is by the person who changed the stage.
  - `created_by_name` (the name, else the email, else `null`) on a read of an organization, a contact or a deal, on every deal in the list, and on every activity row, which the dashboard's recent activity reuses.
  - Sums of `value_cents` in `organizations.py` cast back to `BigInteger`, because Postgres sums a 64-bit integer as `numeric`. `dashboard.py` sums in Python, so it needs no cast.

### Sign-in frontend (phase 1)

- Create: `frontend/src/auth.ts`, `frontend/src/auth.test.ts`, `frontend/src/ui/AuthGate.tsx`, `frontend/src/ui/SignInPage.tsx`, `frontend/src/ui/SignInPage.test.tsx`
- Modify: `frontend/src/api.ts`, `frontend/src/api.test.ts`, `frontend/src/routes.tsx`, `frontend/src/main.tsx`, `frontend/src/crm/testing.tsx`, `frontend/package.json`, `package-lock.json`
- New package: `@supabase/supabase-js` 2. It signs in, keeps the session and refreshes the token before it expires, across tabs. Writing token refresh by hand is the kind of code [TECH_STACK.md](../../TECH_STACK.md) says not to write.
- **Gives:**
  - In `auth.ts`: `startAuth(config)`, `useAccount()` (`undefined` while loading, `null` signed out), `signIn`, `signOut`, `getToken`, `expireSession()`, `displayName(account)` and `initials(account)` (uppercased in the interface language, so "ilker" gives "İ" in Turkish). The local session is kept in `localStorage`, or in memory when storage is blocked.
  - In `api.ts`: the `Authorization` header on every request, and a 401 `unauthorized` calls `expireSession()` before it throws. `Health` gains `auth`.
  - In `AuthGate.tsx`: `useHealth()` (moved out of `AppLayout.tsx`), then the sign-in screen, the loading state or the app. When the account becomes `null` or someone else, it calls `queryClient.clear()`.
  - In `routes.tsx`: `<AuthGate />` at the root, with `AppLayout` under it.
  - In `main.tsx`: `refetchOnWindowFocus: true`, so a screen loads its data again when you come back to the tab ([Several people, one set of data](../../specs/records.md#several-people-one-set-of-data)).
  - In `testing.tsx`: the fake `/health` reply carries `auth: {mode: "local"}`, a fake `POST /local/sign-in`, `renderApp(path, { signedIn = true })`, the fake records carry `created_by_name`, and an `afterEach` that stops the session and clears storage.

### Who added it, frontend (phase 1)

- Create: `frontend/src/ui/AddedBy.tsx`, `frontend/src/ui/AddedBy.test.tsx`
- Modify: `frontend/src/crm/organizations/OrganizationPage.tsx`, `organizations/api.ts`, `organizations/api.test.ts`, `organizations/organizations.test.tsx`; `crm/contacts/ContactPage.tsx`, `contacts/api.ts`, `contacts/contacts.test.tsx`; `crm/deals/DealPage.tsx`, `deals/api.ts`, `deals/api.test.ts`, `deals/deals.test.tsx`; `crm/activities/Timeline.tsx`, `activities/api.ts`, `activities/Timeline.test.tsx`; `crm/dashboard/DashboardPage.tsx`, `dashboard/api.ts`, `dashboard/DashboardPage.test.tsx`
- **Gives:** `AddedBy({ name, at })`, the line under each record page's title. Each timeline entry and recent-activity row shows the author's name after its time, or "Sample data".

### App shell (phases 1, 2 and 3)

- Modify: `frontend/src/ui/AppLayout.tsx`, `frontend/src/ui/AppLayout.test.tsx`
- Phase 1: drop `useHealth` and the unreachable branch (the gate does them now), drop the sample-data note, and add the 64px top bar at the top of `main`, with no border, on the page background, and with a slot on the left and one on the right. The pipeline still doesn't scroll vertically.
- Phase 2: put `SearchBox` in the left slot.
- Phase 3: put `UserMenu` in the right slot, and drop the sidebar's Theme switch. The sidebar foot keeps only Language / Dil.

### Catalogs (phases 1, 2 and 3)

- Modify: `frontend/src/locales/tr.json`, `shared/cases.json`
- The catalog test fails on a key that code uses and `tr.json` lacks, and on a key in `tr.json` that no code uses. So this part adds a phase's text in the same merge as that phase's code. It also takes out the sample-data note's text in phase 1.
- `shared/cases.json` gains the two 401 messages in phase 1, and a `fold` list in phase 2: `"İstanbul"→"istanbul"`, `"ÇELİK"→"celik"`, `"Işık"→"isik"`, `"IRMAK"→"irmak"`, `"Café"→"cafe"`.
- The new text (no Turkish suffix follows a placeholder):

| Phase | English | Turkish |
| --- | --- | --- |
| 1 | Sign in to Ordo | Ordo'ya giriş yapın |
| 1 | Email | E-posta |
| 1 | Password | Parola |
| 1 | Sign in | Giriş yap |
| 1 | Signing in… | Giriş yapılıyor… |
| 1 | Enter your email | E-postanızı girin |
| 1 | Enter your password | Parolanızı girin |
| 1 | Wrong email or password. | E-posta veya parola yanlış. |
| 1 | Sign in to continue. | Devam etmek için giriş yapın. |
| 1 | Ordo can't reach the sign-in service. Check your connection and try again. | Ordo giriş hizmetine ulaşamıyor. Bağlantınızı kontrol edip yeniden deneyin. |
| 1 | Added by {{name}} on {{date}} | Ekleyen: {{name}}, {{date}} |
| 1 | Added with the sample data on {{date}} | Örnek verilerle eklendi, {{date}} |
| 1 | Sample data | Örnek veri |
| 2 | Search organizations, contacts and deals | Kuruluş, kişi ve fırsat arayın |
| 2 | No matches for "{{query}}". | Eşleşen kayıt yok: "{{query}}" |
| 3 | Account menu | Hesap menüsü |
| 3 | System | Sistem |
| 3 | Sign out | Çıkış yap |

"Enter a valid email address", "Theme", "Light", "Dark", "Organizations", "Contacts" and "Deals" are already in the catalog.

### End to end (phases 1, 2 and 3)

- Create: `e2e/auth.setup.ts`, `e2e/sign-in.spec.ts`, `e2e/team.spec.ts`, `e2e/search.spec.ts`, `e2e/user-menu.spec.ts`
- Modify: `e2e/playwright.config.ts` (a setup project whose saved session the others start with; `ORDO_ENV=test`; `DATABASE_URL` and `SUPABASE_*` removed from the servers' environment), `e2e/global-setup.ts` (fingerprints every file in `data/`, not just `ordo.db`), `e2e/fixtures.ts` (a `signIn(page, email)` helper; a handled 401 doesn't count as a console error), `e2e/theme.spec.ts` and `e2e/keyboard.spec.ts` (the theme is in the menu), `e2e/console.spec.ts` (also opens the search results and the menu), `e2e/light-unchanged.spec.ts` and its baselines in `e2e/__screenshots__/`, and any other spec that the sign-in gate or the moved theme breaks (`start.spec.ts`, `states.spec.ts`, `salesperson.spec.ts`, `turkish.spec.ts` are the likely ones), `.gitignore` (`e2e/.auth/`)

### Search backend (phase 2)

- Create: `backend/ordo/crm/search.py`, `backend/tests/test_search.py`
- Modify: `backend/ordo/crm/__init__.py` (adds `search` to the areas)
- **Gives:** `fold(text)`, the same as the frontend's `fold()`, and `GET /api/search?q=` as in [search.md](../../specs/search.md). It reads each kind's ids, names and hints and matches in Python, so it behaves the same on SQLite and Postgres.

### Search box (phase 2)

- Create: `frontend/src/crm/search/api.ts`, `frontend/src/crm/search/SearchBox.tsx`, `frontend/src/crm/search/SearchBox.test.tsx`
- Modify: `frontend/src/format.test.ts` (checks `fold()` against the `fold` cases)
- **Gives:** `SearchBox()`, the ARIA 1.2 combobox from [Search box](../../specs/search.md#search-box), with Ctrl+K (⌘K on a Mac) to focus it from anywhere unless a dialog is open.

### Theme and user menu (phase 3)

- Create: `frontend/src/ui/UserMenu.tsx`, `frontend/src/ui/UserMenu.test.tsx`
- Modify: `frontend/src/theme.ts`, `frontend/src/theme.test.ts`, `frontend/index.html`, `frontend/src/ui/contrast.test.ts` (Midnight on Sea Green for the initials, in both modes)
- **Gives:**
  - In `theme.ts`: `ThemeChoice` (`light`, `dark` or `system`), `readThemeChoice()`, `setThemeChoice()` and `useThemeChoice()`. `useTheme()` stays the mode in use, and with `system` it follows `prefers-color-scheme` and its changes. `setTheme` goes. The tab fallback accepts `system`.
  - In `index.html`: the script before the first paint reads the same three values and works out `system` from the device.
  - `UserMenu()`: the round initials button and the Radix menu from [User menu](../../specs/accounts.md#user-menu).

### Docs (after phase 3)

- Modify: `docs/TECH_STACK.md` (the four packages, Supabase and Render as they are now, the internet), `docs/STATUS.md`, `docs/REVIEW.md` (the offline check becomes "nothing at run time from a CDN, and the only outside calls are to Supabase"; no route takes the user from the request; a known trap for the IPv6-only direct database host), `AGENTS.md` (`npm run dev` needs `.env`, and `ui-check` walks `npm run dev:local`), `.claude/agents/ui-check.md` (signs in as `ayse@ordo.local`, switches the theme from the menu, signs out last), `docs/specs/architecture.md` (the `users` table is in `db.py`, not `auth.py`), and any area file where what was built differs from the spec.

## Order of work

Each phase ends at a gate: its parts are merged into `multi-user`, `npm run check` passes, and CI passes on the pushed commit. The next phase starts only after that. Within a phase the parts run at the same time, apart from the waits named below. Each part works test first: write the failing tests from [Proof](#proof), watch them fail, then make them pass.

### Phase 1: sign-in and the database

1. **Start together:** Test speed, Database, Sign-in frontend, Who added it (frontend), App shell. The frontend parts work against the API in the spec, with `testing.tsx`'s fakes. Who added it (frontend) and App shell need `testing.tsx` and `AuthGate`, so they start from the spec's shapes and rebase onto Sign-in frontend once it lands.
2. **Sign-in backend** starts when Database has `settings.is_local()` and the `users` table.
3. **Backend app and deploy** and **Who added it (backend)** start when Sign-in backend has `current_user`, `created`, `changed` and `health_auth()`.
4. **Catalogs** adds the phase 1 text and the two 401 messages. Its merge goes in with the last frontend part.
5. **End to end** writes `auth.setup.ts`, `sign-in.spec.ts` and `team.spec.ts`, fixes the specs the gate breaks, and remakes the Windows light-mode baselines after looking at each one. It runs `npm run test:e2e` on the merged branch.
6. **Gate.** `npm run check` passes, with no unit test at 5 s or more (and those at 1 s or more looked at). Then the check is run again with fake settings in the shell (`DATABASE_URL=postgresql://u:p@203.0.113.1:5432/x`, `SUPABASE_URL=https://203.0.113.1`, `SUPABASE_PUBLISHABLE_KEY=x`), and passes with no network call to that address.
7. **On Supabase, by hand.** The person turns off "Allow new users to sign up", makes sure the project signs tokens with an asymmetric key, adds two or three people (each with a display name, and one without), and puts the session pooler's `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env`. Then `docker build -t ordo .` and `docker run --rm --env-file .env -e PORT=8000 -p 8000:8000 ordo`, and the checks under [By hand](#by-hand) for phase 1.

### Phase 2: search

1. **Start together:** Search backend and Search box. The Search box works against the spec's response shape.
2. **App shell** puts `SearchBox` in the top bar once Search box lands.
3. **Catalogs** adds the phase 2 text and the `fold` cases, in the same merge.
4. **End to end** writes `search.spec.ts`, adds the search results to `console.spec.ts`, and remakes the Windows light-mode baselines.
5. **Gate**, as in phase 1, then search by hand on the image against Supabase.

### Phase 3: the user menu

1. **Theme and user menu** builds `theme.ts`, `index.html` and `UserMenu`.
2. **App shell** puts `UserMenu` in the top bar and drops the sidebar's Theme switch.
3. **Catalogs** adds the phase 3 text.
4. **End to end** writes `user-menu.spec.ts`, moves `theme.spec.ts` and `keyboard.spec.ts` to the menu, adds sign-out to `sign-in.spec.ts`, adds the menu to `console.spec.ts`, and makes the final light-mode baselines: the Windows set here, and the Linux set in Playwright's Docker image, as the dark-mode change did.
5. **Gate**, as in phase 1.

### Then: deploy and review

1. The person creates the Render service from `render.yaml`, enters the three settings, and the checks under [By hand](#by-hand) are run again at the onrender.com address.
2. **Docs** updates its files and records the work in `docs/STATUS.md`.
3. `ui-check` walks `npm run dev:local`, and someone uses Ordo end to end in both themes and both languages. Both are recorded in `docs/STATUS.md` with the date.
4. Push, wait for CI on the last commit, and ask for the `reviewer` review. After the fixes, follow [docs/IMPROVE.md](../../IMPROVE.md) before the merge.

## Risks

Most likely to bite first. Each says what keeps it from happening and what proves it.

1. **Anyone with the publishable key makes their own account.** The key is public, and Supabase's sign-up endpoint answers it unless sign-ups are off. Kept off in the dashboard (phase 1, step 7), and the backend refuses any token that isn't `role: authenticated` from this project's issuer. Proved by a `signUp` call from the browser being refused, and by `test_auth.py`.
2. **The tests reach Supabase.** A developer's `.env`, or a setting left in the shell, could point a test at the team's data. Test mode always means SQLite in the temp folder and local sign-in; `npm test` never loads `.env`; the e2e servers drop the settings; JWKS is stubbed in the unit tests. Proved by `test_test_mode_ignores_supabase_settings` and by the gate's run with fake settings.
3. **A deal over $21,474,836.47 on Postgres.** `INTEGER` is 32-bit there. `value_cents` is `BigInteger`, and sums are cast back. Proved by `test_value_cents_is_bigint` and by saving a $100 billion deal on Supabase.
4. **The first record added after the first start collides.** The seed writes its own ids, so Postgres's sequences stay at 1. The first start and the reset move them past the largest id. Proved by adding one record of each kind on Supabase right after the first start. SQLite can't show this.
5. **A session ends mid-work and its data stays on screen**, or shows to the next person who signs in. A 401 calls `expireSession()`, and the gate clears the query cache whenever the account changes. Proved by the two `SignInPage.test.tsx` tests on this.
6. **Writes at the same time on Postgres.** Pipeline renumbering relies on writes taking turns, which SQLite's `BEGIN IMMEDIATE` gives and Postgres doesn't. Every write takes one advisory lock first. The tests run on SQLite, so this is proved only by hand: two browsers moving cards in one column on Supabase, and every position still there after a refresh.
7. **The parts collide on shared files after all.** The catalog test, `testing.tsx` and the top bar are where parts meet. Catalogs, Sign-in frontend and App shell own them alone, and other parts ask through the Gives lists. A part that finds it needs another part's file stops and says so, rather than editing it.
8. **The one-second limit is missed on a slow file late in the work.** The guards land in phase 1, so every later test is written under them. A part isn't done until its own tests pass the guard three runs in a row.
9. **Loading again on tab return replaces what someone is typing.** Forms take their values when they open, so a refetch shouldn't touch them. Proved by `team.spec.ts`, which comes back to a tab with a form open and checks that the typed text is still there.
10. **Addresses on Render.** A reload on `/deals/12` must serve the app, and an unknown `/api/...` path must stay a JSON 404. Proved by `test_main.py` and by a reload on Render.
11. **Render reaches Supabase's direct database host.** It's IPv6 only and Render uses IPv4. `DATABASE_URL` is the session pooler's address, and `REVIEW.md` gets it as a known trap.
12. **"Today" turns over late on Render.** Its servers run in UTC. `render.yaml` sets `TZ=Europe/Istanbul` and the image installs `tzdata`. Proved by `/api/health`'s `today` on Render shortly after midnight Istanbul time, or by `date` in Render's shell.
13. **The free plans.** The service sleeps after about 15 minutes, so the first request waits about a minute, and a Supabase project pauses after a week with no activity. Nothing to build; the spec says so, and the person should know before the team relies on it.
14. **Docker isn't on this computer.** Criterion 6 needs the image run here. If Docker is missing, the person installs Docker Desktop before phase 1, step 7.

## Proof

Each test below is written before the code that makes it pass. Every one of them runs in `npm test`, under a second for the unit tests, and never reaches Supabase. The numbers in brackets are the intent's success criteria.

### Backend unit tests (pytest)

- `test_settings.py`
  - Test mode ignores `DATABASE_URL` and `SUPABASE_*`: the URL is SQLite and `is_local()` is true. [1]
  - Local mode refuses to start when `RENDER` is set.
  - A missing `DATABASE_URL` outside local mode raises `MissingSetting` with the spec's message.
  - `postgres://` and `postgresql://` become `postgresql+psycopg://`.
  - `supabase()` needs both settings, and strips a trailing `/`.
- `test_migrations.py`
  - The migrations, run on a temp SQLite file, end with exactly the schema in `metadata`.
  - `deals.value_cents` is BIGINT after them.
- `test_db.py`
  - The first start runs once, and a half-written first start is cleared and run again.
  - The reset keeps `users` rows.
  - On SQLite the reset backs up first and keeps the last five, in under a second.
- `test_seed.py`
  - On Postgres (with `is_postgres` stubbed), a wrong, empty or missing answer prints "Nothing was changed.", exits 1 and leaves the data as it was. The project ID typed resets it; a database in another project than `SUPABASE_URL` is refused before the question. [7]
  - `--local` backs up and resets without asking.
- `test_auth.py`
  - Local sign-in: the right pair gives a token that passes; a wrong one gets 401 `wrong_password`; outside local mode the route is 404.
  - Supabase tokens, with a P-256 key made in the test and the JWKS client stubbed: a good token passes. Expired, wrong `aud`, wrong `iss`, `role: anon`, `alg: none`, HS256 signed with the publishable key, and signed by another key each get 401 `unauthorized`. [2]
  - The name comes from `user_metadata.display_name`, trimmed, and a blank one is `None`.
  - A person's row is written once, and again when their name changes.
- `test_main.py`
  - Every `/api` route except health and local sign-in answers 401 with no token. [2]
  - Health is open and names the sign-in mode.
  - A deep link (`/deals/12`) serves `index.html`, `/assets/...` is served, an unknown `/api/...` path is the JSON 404, and with no built frontend there's no catch-all.
- `test_authorship.py`
  - Ayşe adds an organization and Sam edits it: it still shows "Ayşe Demir", and `updated_by` is Sam. [3]
  - Sam has no name, so what Sam adds shows `sam@ordo.local`. [3]
  - Sam moves a deal: the `stage_change` entry is by Sam.
  - Sam deletes an organization: its unlinked contacts have `updated_by` Sam.
  - Sample data has `created_by_name: null`.
  - `created_by` in a request body is ignored.
- `test_search.py`
  - Every `fold` case in `shared/cases.json`. [4]
  - An organization, a contact and a deal found by part of the name, in any case. [4]
  - "celik" and "ÇELİK" find a new "Çelik Yapı". [4]
  - Names that start with the query come first; five per kind at most; a blank query finds nothing.
  - Without a token, 401.
- `test_errors.py`: the two 401 messages are in `shared/cases.json`.
- `backend/conftest.py`'s guard: no test at 5 s or more, and a warning naming those at 1 s or more.

### Frontend unit and component tests (Vitest)

- `auth.test.ts`
  - Initials: "Ayşe Demir" is "AD", "Cem" is "C", `sam@ordo.local` with no name is "S", and "ilker" in Turkish is "İ". [3]
  - `displayName` falls back to the email.
  - The local session survives a restart of the session code, and stays in memory when storage throws.
- `api.test.ts`: the token goes in the header; a 401 `unauthorized` ends the session; a 401 `wrong_password` doesn't.
- `SignInPage.test.tsx`
  - Signed out, `/deals` shows "Sign in to Ordo", and the only request was `/health`. [2]
  - Signing in stays on the address, and focus goes to the page's heading.
  - A wrong password shows the message, keeps the email, clears the password and focuses it.
  - An empty submit shows both messages; the button is never disabled; it reads "Signing in…" while waiting.
  - A 401 on a save returns to the sign-in screen and leaves no deal name in the page.
  - After signing out, Sam signs in and sees only Sam's replies, nothing cached from Ayşe.
  - The screen in Turkish.
- `AddedBy.test.tsx` and the screen tests: "Added by Ayşe Demir on" with the date; "Added with the sample data on" for `null`; the author on a timeline entry and on a recent-activity row; "Ekleyen: Ayşe Demir" in Turkish. [3]
- `AppLayout.test.tsx`: the top bar holds the search box and the user menu; the sidebar has no Theme switch and no sample-data note, and still has Language; Tab goes skip link, sidebar, search, menu, page.
- `format.test.ts`: `fold()` gives each `fold` case, the same as the backend. [4]
- `SearchBox.test.tsx`
  - One hit of each kind shows three groups; ArrowDown twice and Enter opens `/contacts/:id` and clears the box. [4]
  - Nothing found says "No matches for "…"."
  - Ctrl+K focuses it from any page, and not while a dialog is open.
  - Esc closes the results, and a second Esc clears the box.
  - "Çelik" goes to the server as typed.
- `theme.test.ts`
  - With `system` and the device stubbed dark, the mode is dark, and it turns light when the stub changes. [5]
  - The choice survives through storage, and through the tab when storage is blocked. [5]
  - An unknown stored value gives light.
- `UserMenu.test.tsx`
  - The button shows "AD", and the menu shows "Ayşe Demir" and the email.
  - Dark applies at once and keeps the menu open; System follows the stub. [5]
  - Sign out shows the sign-in screen.
  - Enter opens it, the arrows move, Esc closes it and focus goes back to the button.
- `contrast.test.ts`: Midnight on Sea Green passes in both modes.
- `i18n.test.ts`, unchanged: no untranslated text and no unused key after each phase.
- Vitest's 5,000 ms timeout and 1,000 ms slow-test warning.

### End-to-end tests (Playwright, local mode)

- `auth.setup.ts`: signs in through the screen as `ayse@ordo.local` and saves the session for the other specs.
- `sign-in.spec.ts`
  - With no session, `/`, `/pipeline`, `/deals/1` and `/nowhere` show the sign-in screen, and `GET /api/deals` without a token is 401. [2]
  - A wrong password says so.
  - Signing in on `/deals/1` lands on that deal. [2]
  - Sam adds an organization and its page says "Added by sam@ordo.local on …". [3]
  - Ayşe logs an activity and the timeline shows "Ayşe Demir". [3]
  - Phase 3: signing out from the menu shows the sign-in screen, and Back shows no data.
- `team.spec.ts`
  - Ayşe and Sam in two browser contexts: Sam renames a deal, Ayşe comes back to Ayşe's tab and sees the new name.
  - Ayşe has a form open with text typed on coming back to the tab, and the text is still there.
- `search.spec.ts`: "NORTHGATE" finds Northgate Supply; part of a seeded contact's name and of a seeded deal's name find them; a new "Çelik Yapı" is found by "celik"; Enter opens each one; all of it by keyboard alone from Ctrl+K. [4]
- `user-menu.spec.ts`
  - Dark applies at once and is still there after a reload. [5]
  - With the device emulated dark and System chosen, the page is dark, and it turns light when the emulation does, without a reload. [5]
- `theme.spec.ts` and `keyboard.spec.ts`: as before, with the theme chosen from the menu.
- `console.spec.ts`: every route, every dialog, the search results and the menu, with no console errors. A handled 401 isn't counted.
- `light-unchanged.spec.ts`: every screen in light mode and the sign-in screen match the new baselines.
- Every existing spec still passes signed in, and `data/` is byte-for-byte unchanged after the run.

### By hand

The tests can't reach Supabase or Render, so these are done on the built image against Supabase (phase 1, step 7, with search added in phase 2 and the menu in phase 3), and again on Render. [6]

- The first start runs the migration and the sample data. The read-only Supabase MCP shows the tables and `deals.value_cents` as `bigint`.
- A `signUp` call with the publishable key is refused.
- Each person signs in; the one without a display name shows as their email.
- One organization, one contact and one deal are added right after the first start, and a deal is saved at $100,000,000,000.
- Two browsers move cards in one column at the same time, and every position is still there after a refresh.
- A reload on a record's address opens it.
- Search, the theme and signing out work.
- `npm run seed`, answered wrongly, changes nothing; answered with the project ID, it resets. [7]
- On Render, `/api/health` gives Istanbul's date.

## Review Focus

Added after the first review (26 Nov 2026), from the Risks above. Check these first:

1. **Nobody gets in without a good token** (Risk 1). Every `/api` route but health and local sign-in sits behind `current_user`, and the person comes only from the `Authorization` header. `verify` takes only ES256 or RS256 tokens with `role: authenticated`, this project's issuer and audience, and an `exp`. Local mode is refused on Render.
2. **The tests can't reach Supabase** (Risk 2). Test mode ignores `DATABASE_URL` and `SUPABASE_*`, `make_engine` refuses Postgres in local mode, the e2e servers drop the settings, JWKS is stubbed, and `data/` is unchanged after a run.
3. **Postgres-only code** (Risks 3, 4 and 6), which no test runs on Postgres: the RLS and revoke block in `0001_initial.py`, the advisory lock and `_move_id_counters` in `db.py`, the reset's project check, and the `cast(sum)` in `organizations.py`. Read it, then check it by hand on Supabase (By hand above, and the steps at the end of `supabase-check.md`).
4. **A session's data doesn't outlive it** (Risk 5). A 401 `unauthorized` ends the session, a 401 `wrong_password` doesn't, and the gate clears the query cache whenever the person changes.
5. **Nothing typed is lost on tab return** (Risk 9). A refetch, a failed one included, doesn't replace an open form or unmount the page.
6. **Stamps and one transaction per write.** Every write route stamps `created_by` and `updated_by` from the signed-in person, never from the body, and a stage change and its `stage_change` entry commit together.
