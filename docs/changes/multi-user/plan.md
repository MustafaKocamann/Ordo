# Plan: sign-in, search and a user menu

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small team shares one Ordo on the web: everyone signs in, records show who added them, a top-bar search finds any record, and a menu under your initials holds the theme and signing out.

**Architecture:** The backend gets its database from settings: Postgres on Supabase (through psycopg, schema by Alembic) for `npm run dev` and Render, and SQLite for the tests and a new local mode. Every `/api` route except health and local sign-in needs a bearer token. The backend checks Supabase tokens against the project's public signing keys (JWKS), and in local mode it checks its own tokens. The frontend learns which kind from `GET /api/health`, signs in through supabase-js or the local endpoint, and sends the token on every request. One Docker image builds the frontend and serves it from FastAPI. Render runs that image.

**Tech stack:** FastAPI, SQLAlchemy Core, Alembic, psycopg 3, PyJWT; React, TanStack Query, Radix, supabase-js; Playwright; Docker and Render.

**Intent:** [intent.md](intent.md). Read it and `docs/spec.md` before starting. Where they disagree, the intent wins until the spec is updated in Task 12.

## Global constraints

- Settings come from `.env` (git-ignored, and agents can't edit it): `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`. Nothing else is read from it. The browser gets only the URL and the publishable key, and gets them from `GET /api/health`.
- **Tests never touch Supabase.** `ORDO_ENV=test` always means SQLite in the temp folder plus local sign-in, whatever `DATABASE_URL` and `SUPABASE_*` say. CI needs no secrets.
- **Local mode** (`ORDO_LOCAL=1`, or `ORDO_ENV=test`) uses SQLite and local sign-in. It refuses to start when `RENDER` is set, so a deployed Ordo can never take the local password.
- The backend takes the user from the verified token only, never from a request body or a query string.
- Every unit test takes under 1 s on this computer during a full `npm test` run. Task 1 adds a guard that fails any test that takes longer.
- New dependencies, and the case for each (TECH_STACK gets them in Task 12):
  - `psycopg[binary]` ≥ 3.2: SQLAlchemy needs a driver to reach Postgres.
  - `alembic` ≥ 1.16: "migrations run when it starts" on a shared database that already holds data, which `create_all` can't do once a column changes.
  - `pyjwt[crypto]` ≥ 2.10: checks Supabase's ES256/RS256 token signatures locally. Signature checking must not be hand-rolled, and calling Supabase on every request would be slow.
  - `@supabase/supabase-js` ≥ 2.50: sign-in, keeping the session, and refreshing the token before it expires (about an hour). Hand-rolling token refresh across tabs is the kind of code the stack says not to write.
- English text the user sees goes through `t()`, with its Turkish in `tr.json`. The new strings and their Turkish are in [New text](#new-text). A new API message is listed in `shared/cases.json`.
- The Language switch stays at the foot of the sidebar. The Theme switch leaves the sidebar for the user menu. The sample-data note leaves the sidebar, because the data is now shared and real. Light mode stays the default theme for a new browser.
- Brand rules hold: no line across the top of the page, and every new colour pair is in `contrast.test.ts` in both modes.

## Review Focus

The five things the intent implies that the tests below can't fully prove, most likely to bite first:

1. **Anyone with the publishable key creating their own account.** The key is public, and Supabase's sign-up API answers it unless sign-ups are switched off. Expected: only people added in the dashboard get in. Task 13 switches sign-ups off and proves a `signUp` call is refused. Task 3 refuses any token that isn't `role: authenticated` from this project's issuer.
2. **A deal over $21,474,836.47 on Postgres.** `INTEGER` is 32-bit there (SQLite's is 64-bit), and values go up to $100 billion. Expected: it saves and sums exactly. In Task 2, `value_cents` becomes `BigInteger` and SQL sums are cast to it. A test checks the migration's column type, and Task 13 saves a $100 billion deal on Supabase.
3. **The first new record after the first start on Postgres.** The seed writes ids itself, so Postgres's id sequences stay at 1, and the next insert collides. Expected: it saves. Task 2 moves every sequence past the largest id after a seed, and Task 13 adds one record of each kind on Supabase right after the first start.
4. **A session that ends mid-work** (token expired, refresh failed, or the user was removed in the dashboard). Expected: the next request gets a 401, the sign-in screen shows on the same address, and no data from that session stays on screen. That includes signing in as someone else afterwards. The tests for this are in Tasks 7 and 11.
5. **Addresses on Render.** A reload on `/deals/12` must serve the app, an unknown `/api/...` path must still get the JSON 404, and the built files must load. The tests are in Task 6, with a check on Render in Task 13.

Also watch two lesser risks:

- **Writes that run at the same time.** Postgres doesn't take a write lock the way SQLite's `BEGIN IMMEDIATE` does. Task 2 takes an advisory lock at the start of every `db.write()` instead.
- **"Today" on a UTC server.** `render.yaml` sets `TZ`, and the image installs `tzdata` (Task 6).

---

### Task 1: Every unit test under a second

Today 32 of the 256 frontend tests take over 1 s in a full run, the slowest 2.9 s (the dashboard, the app layout, and the table and form screens). The backend's slowest takes 0.43 s.

**Files:**
- Modify: `frontend/vite.config.ts` (`test.testTimeout`), `backend/tests/conftest.py` (duration guard), and the slow `*.test.tsx` files

- [ ] **Step 1: Add the guards.** In `vite.config.ts`, set `test.testTimeout: 1_000`. In `conftest.py`, add a `pytest_runtest_logreport` hook that adds up setup, call and teardown for each test. At session finish, if any test took 1 s or more, print the slow ones and set `session.exitstatus = 1`.
- [ ] **Step 2: Watch the guard fail.** Run `npm run test:frontend`. Expected: about 32 tests fail on the 1000 ms timeout.
- [ ] **Step 3: Tell slow from crowded.** Run `npx vitest run --no-file-parallelism` in `frontend/` and compare. A test that is fast on its own is held up by the run's other files. A test that is slow on its own does too much.
- [ ] **Step 4: Fix the slow ones without making them test less.** Profile each with `--reporter=verbose`. Candidates in this code base:
  - `userEvent.type` of long strings: use `user.paste` or set the value directly when typing isn't what the test checks.
  - Rendering the whole app through `renderApp` when one screen would do.
  - Recharts' layout in jsdom: give `ResponsiveContainer` a fixed size in `test-setup.ts`.
  - `findBy` waits for queries that a filled cache could answer at once (`renderWithData`).
  - Too many test files sharing too few threads: set `poolOptions` only if Step 3 shows crowding is the cause.

  Every assertion stays.
- [ ] **Step 5: Run it three times.** `npm run test:frontend` and `npm run test:backend`, three times each. Expected: all pass with coverage of 80% or more, and nothing near the limit. If a test still flakes near 1 s, it isn't fixed yet.
- [ ] **Step 6: Commit.** Message: "Keep every unit test under a second, with a guard".

### Task 2: Database from settings: Postgres, migrations, authorship columns and a guarded reset

**Files:**
- Modify: `backend/ordo/settings.py`, `backend/ordo/db.py`, `backend/ordo/seed.py`, `backend/ordo/crm/tables.py`, `backend/ordo/crm/organizations.py` (sum cast), `pyproject.toml`, `package.json` (`seed`, `seed:local`), `e2e/global-setup.ts` (fingerprint), `backend/tests/conftest.py`
- Create: `backend/ordo/auth.py` (the `users` table only; Task 3 fills in the rest), `backend/ordo/migrations/env.py`, `backend/ordo/migrations/script.py.mako`, `backend/ordo/migrations/versions/0001_initial.py`
- Test: `backend/tests/test_settings.py`, `backend/tests/test_db.py`, `backend/tests/test_seed.py`, `backend/tests/test_migrations.py`

**Interfaces:**
- Produces in `settings.py`:
  - `LOCAL_DB = ROOT / "data" / "ordo-local.db"`, the local mode's file. Starting fresh avoids migrating the old `data/ordo.db`, which stays untouched.
  - `class MissingSetting(RuntimeError)`.
  - `is_local() -> bool`: true for `ORDO_ENV=test` or `ORDO_LOCAL=1`. Raises `UnsafeDatabase` if it would be true while `RENDER` is set.
  - `database_url() -> str`: in local mode, `sqlite:///` plus `db_path()`. Otherwise `DATABASE_URL`, with `postgres://` or `postgresql://` rewritten to `postgresql+psycopg://`. Raises `MissingSetting("DATABASE_URL isn't set. Put it in .env, or run npm run dev:local.")` when it's missing.
  - `class Supabase(NamedTuple): url: str; publishable_key: str` and `supabase() -> Supabase`, which raises `MissingSetting` for either one missing. The URL has its trailing `/` stripped.
  - `db_path()` defaults to `LOCAL_DB`.
- Produces in `db.py`:
  - `make_engine(url: str) -> Engine`. For SQLite, the current pragmas and `BEGIN IMMEDIATE`. For Postgres, `pool_pre_ping=True`, `pool_size=5` and `max_overflow=5`.
  - `is_postgres(bind: Engine | Connection) -> bool`.
  - `WRITE_LOCK = 4242`. `write()` on Postgres first runs `select(func.pg_advisory_xact_lock(WRITE_LOCK))`.
  - `upgrade(eng: Engine) -> None`: Alembic to head, on Postgres only.
  - `prepare_schema(eng: Engine) -> None`: `upgrade` on Postgres, `metadata.create_all` on SQLite.
  - `ensure_initialized(eng, build) -> bool` and `rebuild(eng, build) -> None`: `prepare_schema`, then in one transaction delete every row of the CRM tables and `ordo_meta`, `build`, move the sequences past the largest id (Postgres only), and write the `initialized_at` row. They no longer drop tables. The `users` table is kept.
  - `class ResetCancelled(Exception)`.
  - `reset(build, confirm: Callable[[str], bool]) -> Path | None`. On Postgres it calls `confirm(host)` and raises `ResetCancelled` unless that returns true, with no backup. On SQLite it backs up as today and doesn't ask.
- Produces in `seed.py`: `main(argv: list[str] | None = None, ask: Callable[[str], str] = input) -> int`. `--local` sets local mode. The question reads: `This replaces all data in {host} with the sample data, for everyone. Type the host name to go on: `. A wrong answer, an empty one or end of input prints "Nothing was changed." and returns 1.
- Produces in `auth.py`: the table `users(id String PK, email String NOT NULL, name String NULL, created_at, updated_at)`.
- Produces in `tables.py`: `_stamps()` adds `created_by` and `updated_by`, each `String NULL → users.id ON DELETE SET NULL`. `deals.value_cents` is `BigInteger`.
- Produces in `package.json`: `"seed": "uv run --env-file .env python -m ordo.seed"` and `"seed:local": "uv run python -m ordo.seed --local"`.

- [ ] **Step 1: Write the failing tests.**
  - `test_settings.py`:
    - `test_test_mode_ignores_supabase_settings`: with `DATABASE_URL=postgresql://u:p@db.example:5432/x` and `SUPABASE_URL` set through monkeypatch, `database_url()` starts with `sqlite:///` and `is_local()` is true.
    - `test_local_mode_refused_on_render`: `ORDO_LOCAL=1` with `RENDER=true` makes `is_local()` raise `UnsafeDatabase`.
    - `test_database_url_needs_setting`: with `ORDO_ENV` and `ORDO_LOCAL` unset and no `DATABASE_URL`, `database_url()` raises `MissingSetting`.
    - `test_database_url_uses_psycopg`: `postgres://u:p@h:5432/d` becomes `postgresql+psycopg://u:p@h:5432/d`.
    - `test_supabase_needs_both`.
  - `test_migrations.py`:
    - `test_head_matches_metadata`: `alembic upgrade head` on a temp `ordo-test-*.db`, then `alembic.autogenerate.compare_metadata` against `metadata` returns `[]`.
    - `test_value_cents_is_bigint`: in the migrated schema, the reflected type of `deals.value_cents` is `BIGINT`.
  - `test_db.py`:
    - `test_rebuild_keeps_users`: a `users` row survives `rebuild`.
    - `test_first_start_runs_once`: rework the half-made-tables tests into half-written rows, which are removed and written again.
  - `test_seed.py`:
    - `test_reset_on_postgres_needs_the_host`, using `reset` with a stub `confirm` and a monkeypatched `is_postgres`: a wrong answer raises `ResetCancelled`, and the data is unchanged.
    - `test_seed_main_answers`: `main([], ask=lambda _: "")` returns 1 and prints "Nothing was changed.".
- [ ] **Step 2: Run them.** Run `uv run pytest backend/tests/test_settings.py backend/tests/test_migrations.py backend/tests/test_db.py backend/tests/test_seed.py`. Expected: they fail, because the names and the `alembic` module don't exist yet.
- [ ] **Step 3: Add the packages.** Run `uv add "psycopg[binary]>=3.2" "alembic>=1.16" "pyjwt[crypto]>=2.10"`.
- [ ] **Step 4: Implement the interfaces above.**
  - `env.py` reads its connection from `config.attributes["connection"]` and uses `render_as_batch=True`.
  - `0001_initial.py` creates the whole schema, `users` and `ordo_meta` included. Write it by hand from `metadata`, then check it with the test.
  - In `_write_all`, delete rows children first: activities, deals, contacts, organizations, ordo_meta.
  - The sequence step runs for each CRM table: `select(func.setval(func.pg_get_serial_sequence(name, "id"), func.coalesce(select(func.max(t.c.id)).scalar_subquery(), 0) + 1, False))`.
  - Wrap the organization list's `open_value` sum in `cast(..., BigInteger)`. Postgres sums `bigint` as `numeric`.
  - Rename `REAL_DB` to `LOCAL_DB` everywhere, the conftest guard included. `e2e/global-setup.ts` fingerprints every file in `data/`, so `data/ordo.db` and `data/ordo-local.db` are both covered.
- [ ] **Step 5: Run the backend suite.** Run `npm run test:backend`. Expected: all pass, coverage ≥ 80%, no test ≥ 1 s.
- [ ] **Step 6: Commit.** Message: "Take the database from settings: Postgres with migrations, SQLite for tests and local mode".

### Task 3: Backend sign-in: tokens, users and 401s

**Files:**
- Modify: `backend/ordo/auth.py`, `backend/ordo/errors.py`, `backend/ordo/main.py`, `backend/ordo/crm/__init__.py`, `backend/tests/conftest.py`, `shared/cases.json`, `frontend/src/locales/tr.json`
- Test: `backend/tests/test_auth.py`

**Interfaces:**
- Produces in `errors.py`:
  - `unauthorized() -> ApiError`: 401, `unauthorized`, "Sign in to continue."
  - `wrong_password() -> ApiError`: 401, `wrong_password`, "Wrong email or password."
- Produces in `auth.py`:
  - `@dataclass(frozen=True) class User: id: str; email: str; name: str | None`.
  - `user_from_claims(claims: dict) -> User`: `sub`, `email`, and `user_metadata.display_name`, trimmed, with blank becoming `None`.
  - `verify(token: str) -> User`.
    - In local mode, HS256 with `LOCAL_SECRET`.
    - Otherwise ES256 or RS256, with the key from `PyJWKClient(f"{url}/auth/v1/.well-known/jwks.json", cache_keys=True)`, created once.
    - It requires `aud == "authenticated"`, `iss == f"{url}/auth/v1"`, `role == "authenticated"`, `exp`, `sub` and `email`.
    - Any failure raises `errors.unauthorized()`.
  - `current_user(authorization: Annotated[str | None, Header()] = None) -> User`: reads `Bearer <token>`, verifies it, and calls `remember`.
  - `CurrentUser = Annotated[User, Depends(current_user)]`.
  - `remember(user: User) -> None`: inserts or updates the `users` row when this process hasn't seen this user with this email and name before (a module-level dict). It writes through `db.write()`.
  - `created(user: User, now: str) -> dict`: `created_at`, `updated_at`, `created_by` and `updated_by`. `changed(user: User, now: str) -> dict`: `updated_at` and `updated_by`.
  - `LOCAL_SECRET = "ordo-local-mode-only"`.
  - `LOCAL_PASSWORD = "ordo-local"`.
  - `LOCAL_USERS = [User("local-ayse", "ayse@ordo.local", "Ayşe Demir"), User("local-sam", "sam@ordo.local", None)]`. Sam has no name, so the fallback to the email shows.
  - `local_token(user: User) -> str`, valid for 12 hours, with the same claims shape as Supabase's.
  - `router`: `POST /api/local/sign-in {email, password}` returns `{access_token, user: {id, email, name}}`. It answers `wrong_password()` for a bad pair, and a 404 when not in local mode.
- Produces in `main.py`: `GET /api/health` adds `auth`, which is `{"mode": "local"}` or `{"mode": "supabase", "url": ..., "key": ...}`.
- Produces in `crm/__init__.py`: `APIRouter(prefix="/api", dependencies=[Depends(current_user)])`.
- Produces in `conftest.py`:
  - `client` sends Ayşe's local token by default.
  - A new fixture, `as_user(client, user_id) -> TestClient`, switches the user.
  - `anon_client` sends no token.

- [ ] **Step 1: Write the failing tests in `test_auth.py`.**
  - `test_every_api_route_refuses_without_a_token`: for every route in `app.routes` under `/api` except `/api/health` and `/api/local/sign-in`, call it with no header and expect 401 with `error.code == "unauthorized"`. Use path parameters of `1` and an empty JSON body.
  - `test_health_is_open_and_names_the_sign_in`: `anon_client.get("/api/health").json()["auth"] == {"mode": "local"}`.
  - `test_local_sign_in`: the right pair gives a token that `GET /api/stages` accepts. A wrong password gets 401 with "Wrong email or password.".
  - `test_supabase_tokens`: monkeypatch local mode off and `settings.supabase()`, and stub the JWKS client with a P-256 key made in the test. A good token passes. Each of these gets 401: expired, wrong `aud`, wrong `iss`, `role: anon`, `alg: none`, HS256 signed with the publishable key, and a token signed by another key.
  - `test_name_comes_from_display_name`: blank `display_name` becomes `None`.
  - `test_remember_writes_once_and_follows_a_new_name`.
- [ ] **Step 2: Run them.** Run `uv run pytest backend/tests/test_auth.py`. Expected: they fail.
- [ ] **Step 3: Implement the interfaces above.** Add both new messages to `shared/cases.json`, and their Turkish (see [New text](#new-text)) to `tr.json`.
- [ ] **Step 4: Run the whole backend suite.** Run `npm run test:backend`. Expected: all pass, the existing tests through the default token.
- [ ] **Step 5: Commit.** Message: "Require a signed-in user on every API route".

### Task 4: Who added each record

**Files:**
- Modify: `backend/ordo/crm/organizations.py`, `contacts.py`, `deals.py`, `activities.py`, `dashboard.py` (recent activity comes through `activity_select`)
- Test: `backend/tests/test_authorship.py`

**Interfaces:**
- Consumes: `CurrentUser`, `auth.created`, `auth.changed` and `auth.users` from Task 3.
- Produces:
  - Every write route takes `user: CurrentUser`. Every insert uses `**created(user, now)`. Every update that sets `updated_at` today, the unlinks in deletes included, uses `**changed(user, now)` instead. `_renumber` stays as it is, because moving one card isn't a change to its neighbours.
  - `record_stage_change(conn, deal_id, from_stage, to_stage, description, user: User)`.
  - Read responses for an organization, a contact and a deal, every deal in the list, and every activity row from `activity_select()` gain `created_by_name: str | None`. It's the creator's name, or their email if they have none, through an outer join on an alias of `users`. Sample data gives `None`.

- [ ] **Step 1: Write the failing tests.**
  - `test_creator_is_kept_on_edit`: Ayşe creates an organization, and Sam edits it. `GET` shows `created_by_name == "Ayşe Demir"`, and the row's `updated_by == "local-sam"`.
  - `test_name_falls_back_to_email`: Sam creates a contact, which shows `"sam@ordo.local"`.
  - `test_stage_change_is_by_the_mover`: Sam moves a deal, and its timeline's `stage_change` entry shows `"sam@ordo.local"`.
  - `test_unlink_records_who`: Sam deletes an organization, and its contacts' `updated_by == "local-sam"`.
  - `test_sample_data_has_no_author`: a seeded deal shows `created_by_name is None`.
  - `test_user_cannot_be_set_from_the_body`: a POST with `"created_by": "local-sam"` in its body, sent as Ayşe, is still Ayşe's.
- [ ] **Step 2: Run them.** Run `uv run pytest backend/tests/test_authorship.py`. Expected: they fail.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the backend suite.** Run `npm run test:backend`. Expected: all pass.
- [ ] **Step 5: Commit.** Message: "Record who added and who last changed each record".

### Task 5: Search endpoint

**Files:**
- Create: `backend/ordo/crm/search.py`
- Modify: `backend/ordo/crm/__init__.py`, `shared/cases.json` (a `fold` list), `frontend/src/format.test.ts`
- Test: `backend/tests/test_search.py`

**Interfaces:**
- Produces:
  - `fold(text: str) -> str`: `unicodedata.normalize("NFD", text.lower())`, without characters of category `M*`, and with `ı` replaced by `i`. It must give exactly what the frontend's `fold()` gives.
  - `GET /api/search?q=` returns `{organizations, contacts, deals}`, each up to `LIMIT = 5` hits of `{id: int, name: str, hint: str | None}`:
    - An organization's hint is its industry.
    - A contact's hint is their organization's name.
    - A deal's hint is its organization's name.
  - It matches when `fold(q.strip())` is a substring of `fold(name)`. Names that start with the query come first, then the rest, each sorted by `fold(name)`. A blank `q` returns three empty lists.
  - It reads `id` and `name` (plus the hint) for each kind and matches in Python. At ~1,000 rows per table that's fast, and it behaves the same on SQLite and Postgres.
- `shared/cases.json` gains `"fold"`, a list of pairs: `"İstanbul"→"istanbul"`, `"ÇELİK"→"celik"`, `"Işık"→"isik"`, `"IRMAK"→"irmak"`, `"Café"→"cafe"`.

- [ ] **Step 1: Write the failing tests.**
  - `test_fold_cases`: every pair in `CASES["fold"]`.
  - `test_finds_each_kind_by_part_of_a_name`: `q=NORTHGATE` finds the organization "Northgate Supply", and `q=supply` finds it among organizations.
  - `test_turkish_and_marks`: create an organization "Çelik Yapı", then `q=celik` and `q=ÇELİK` both find it.
  - `test_prefix_first_and_limit`.
  - `test_blank_query`.
  - In `format.test.ts`, `fold` gives each `CASES.fold` result.
- [ ] **Step 2: Run them.** Run `uv run pytest backend/tests/test_search.py`. Expected: they fail.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run both suites.** Run `npm run test:backend` and `npm run test:frontend`. Expected: all pass.
- [ ] **Step 5: Commit.** Message: "Add a search across organizations, contacts and deals".

### Task 6: Serve the built app; dev, local mode, Docker and Render

**Files:**
- Modify: `backend/ordo/main.py`, `scripts/dev.mjs`, `package.json` (`dev:local`), `e2e/playwright.config.ts` (removes `DATABASE_URL` and `SUPABASE_*` from `process.env`), `.gitignore` (`e2e/.auth/`)
- Create: `Dockerfile`, `.dockerignore`, `render.yaml`
- Test: `backend/tests/test_main.py`

**Interfaces:**
- Produces:
  - `DIST = ROOT / "frontend" / "dist"`.
  - `create_app(frontend: Path | None = DIST) -> FastAPI`. When `frontend/index.html` exists, `/assets` is served from `frontend/assets`. Any other GET outside `/api/` returns `index.html`. Unknown `/api/...` paths keep the JSON 404.
  - `scripts/dev.mjs`:
    - Without flags, it loads `.env` with `process.loadEnvFile()` when the file exists. It exits with "Ordo: set DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env, or run npm run dev:local." if one is missing.
    - With `--local`, it starts the children with `ORDO_LOCAL=1` and without `DATABASE_URL` or `SUPABASE_*`.
  - `"dev:local": "node scripts/dev.mjs --local"`.
  - `Dockerfile` has two stages:
    - `node:24-slim` runs `npm ci --ignore-scripts` and `npm run build --workspace frontend`.
    - `python:3.13-slim` installs `tzdata` with apt, copies `uv` from `ghcr.io/astral-sh/uv` (pinned), runs `uv sync --frozen --no-dev`, copies `backend/` and the built `frontend/dist`, and runs `CMD uv run --no-sync uvicorn ordo.main:app --host 0.0.0.0 --port ${PORT:-8000}`.
  - `.dockerignore`: `.env*`, `data/`, `node_modules/`, `.venv/`, `frontend/dist/`, `test-results/`, `.playwright-mcp/` and `.git/`.
  - `render.yaml`: one `web` service, `runtime: docker`, `plan: free`, `healthCheckPath: /api/health`. `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` have `sync: false`. `TZ` is `Europe/Istanbul`; Task 13 confirms it with the user.
  - The first start (migrations, then the sample data if the database is new) stays in `lifespan`, so it runs each time the service starts.

- [ ] **Step 1: Write the failing tests in `test_main.py`.** Use a `tmp_path` holding `index.html` and `assets/app.js`.
  - `test_deep_link_serves_the_app`: `GET /deals/12` returns 200, with the HTML.
  - `test_assets_are_served`.
  - `test_unknown_api_path_is_json_404`: `GET /api/nowhere` returns 404 with `error.code == "not_found"`. Send it with a token, so the check runs after sign-in.
  - `test_no_frontend_no_catch_all`: `create_app(None)` returns 404 for `/deals/12`.
- [ ] **Step 2: Run them.** Run `uv run pytest backend/tests/test_main.py`. Expected: they fail.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Check it.** Run `npm run test:backend`, then `docker build -t ordo .`. Expected: the tests pass and the image builds. The first run of the image is in Task 13.
- [ ] **Step 5: Commit.** Message: "Serve the built frontend from FastAPI, and describe the Render service".

### Task 7: Frontend sign-in

**Files:**
- Create: `frontend/src/auth.ts`, `frontend/src/ui/AuthGate.tsx`, `frontend/src/ui/SignInPage.tsx`
- Modify: `frontend/src/api.ts`, `frontend/src/routes.tsx`, `frontend/src/ui/AppLayout.tsx` (`useHealth` moves to `AuthGate.tsx`), `frontend/src/crm/testing.tsx`, `frontend/src/test-setup.ts`, `frontend/src/locales/tr.json`, `frontend/package.json`
- Test: `frontend/src/auth.test.ts`, `frontend/src/ui/SignInPage.test.tsx`

**Interfaces:**
- Consumes: `GET /api/health` → `auth`, and `POST /api/local/sign-in`, from Task 3.
- Produces in `auth.ts`:
  - `type AuthConfig = { mode: "local" } | { mode: "supabase"; url: string; key: string }`.
  - `type Account = { id: string; email: string; name: string | null }`.
  - `startAuth(config: AuthConfig): void`, which is idempotent. In Supabase mode it calls `createClient(url, key, { auth: { storageKey: "ordo.supabase" } })` and follows `onAuthStateChange`. In local mode the session is kept in `localStorage["ordo.session"]`, wrapped in `try`, with a fallback to memory and never to `window.name`.
  - `stopAuth(): void`, for tests.
  - `useAccount(): Account | null | undefined`, where `undefined` means it's still loading.
  - `signIn(email: string, password: string): Promise<void>`. It throws `SignInError`, whose `message` is an English key: "Wrong email or password." or "Ordo can't reach the sign-in service. Check your connection and try again.".
  - `signOut(): Promise<void>`.
  - `getToken(): Promise<string | null>`.
  - `expireSession(): void`, called on a 401. It signs out on this device only.
  - `displayName(a: Account): string`, which is the name, or else the email.
  - `initials(a: Account): string`. From a name, the first letter of the first and last words. From an email alone, the first letter of the part before `@`. Uppercased with the interface language's locale, so "ilker" gives "İ" in Turkish.
- Produces in `api.ts`: `request` adds `Authorization: Bearer <token>` when `getToken()` returns one. A 401 with `code === "unauthorized"` calls `expireSession()` before it throws. `Health` gains `auth: AuthConfig`.
- Produces in `routes.tsx`: the root element is `<AuthGate />`, with `AppLayout` and its children under it.
- Produces in `AuthGate.tsx`:
  - `useHealth()`. When the server can't be reached, it shows `Unreachable`.
  - Then `startAuth(health.auth)`. While the account is `undefined` it shows `Loading`. When it's `null`, it shows `SignInPage`. Otherwise it shows `<Outlet />`.
  - When the account changes to `null` or to another id, it calls `queryClient.clear()`.
- Produces in `SignInPage.tsx`:
  - A centred panel with the wordmark, an `h1` reading "Sign in to Ordo", Email (`autocomplete="username"`), Password (`autocomplete="current-password"`) and a primary "Sign in" button. React Hook Form and Zod: "Enter your email", "Enter a valid email address" and "Enter your password".
  - While it's signing in, the button reads "Signing in…" and ignores presses.
  - A failed sign-in shows its message above the button in a `role="alert"` region, and the password field is cleared and focused.
  - After sign-in the same address renders and focus goes to its `h1`. On a sign-out, focus goes to Email.
- Produces in `testing.tsx`:
  - `REPLIES["GET /health"]` gains `auth: { mode: "local" }`, and `REPLIES["POST /local/sign-in"]` is added.
  - `renderApp(path, { signedIn = true } = {})` writes a local session for Ayşe into `localStorage` before rendering.
  - `test-setup.ts` calls `stopAuth()` and clears `localStorage` after each test.
- Add `@supabase/supabase-js` with `npm install @supabase/supabase-js@^2 --workspace frontend`.

- [ ] **Step 1: Write the failing tests.**
  - `auth.test.ts`:
    - `initials` for "Ayşe Demir" is "AD", and for "Cem" is "C".
    - `initials` for an account with no name and the email "sam@ordo.local" is "S".
    - `initials` for "ilker" in Turkish is "İ".
    - `displayName` falls back to the email.
    - The local session survives `stopAuth()` plus `startAuth()`, and with storage throwing it stays in memory.
  - `SignInPage.test.tsx`:
    - `test("signed out, every address shows the sign-in screen")`: `renderApp("/deals", { signedIn: false })` shows the heading "Sign in to Ordo", and `fakeServer` received no request other than `/health`.
    - `test("signs in and stays on the address")`: sign in, and the Deals heading shows and has focus.
    - `test("a wrong password says so and keeps the email")`.
    - `test("Save never disabled")`: an empty submit shows both messages and focuses Email.
    - `test("a 401 on a save returns to the sign-in screen and drops the data")`: signed in on `/deals`, make `PUT /deals/101` reply `status(401, {error: {code: "unauthorized", ...}})`, and save an edit. The sign-in screen shows, and no deal name stays in the DOM.
    - `test("signing in as someone else shows nothing cached from the first")`: Ayşe loads `/deals`, then signs out. Sam signs in and gets a deals reply with other names. Only Sam's names show.
- [ ] **Step 2: Run them.** Run `npx vitest run src/auth.test.ts src/ui/SignInPage.test.tsx` in `frontend/`. Expected: they fail.
- [ ] **Step 3: Implement it.** Add the Turkish for every new string.
- [ ] **Step 4: Run the frontend suite.** Run `npm run test:frontend`. Expected: all pass with coverage ≥ 80% and no test ≥ 1 s. The existing screen tests pass through the default signed-in `renderApp`.
- [ ] **Step 5: Commit.** Message: "Sign in before anything else, through Supabase or the local mode".

### Task 8: User menu, the theme's System option, and the top bar

**Files:**
- Create: `frontend/src/ui/UserMenu.tsx`
- Modify: `frontend/src/theme.ts`, `frontend/index.html`, `frontend/src/ui/AppLayout.tsx`, `frontend/src/ui/tokens.ts` (export `ThemeChoice`), `frontend/src/ui/contrast.test.ts` if a new pair appears, `frontend/src/locales/tr.json`
- Test: `frontend/src/theme.test.ts`, `frontend/src/ui/UserMenu.test.tsx`, `frontend/src/ui/AppLayout.test.tsx`

**Interfaces:**
- Produces in `theme.ts`:
  - `type ThemeChoice = Mode | "system"`.
  - `readThemeChoice(): ThemeChoice`, defaulting to `"light"`.
  - `setThemeChoice(next: ThemeChoice): void`, which saves the choice and applies it.
  - `useThemeChoice(): ThemeChoice`.
  - `useTheme(): Mode` stays the applied mode. With `"system"`, it follows `matchMedia("(prefers-color-scheme: dark)")` and its `change` event.
  - `setTheme` is removed.
  - The tab pattern accepts `system`. The inline script in `index.html` reads the same three values and resolves `system` with `matchMedia` before the first paint.
- Produces in `UserMenu.tsx`: `UserMenu()`, a Radix `DropdownMenu`.
  - The trigger is a round button showing `initials(account)`, with `aria-label` "Account menu".
  - The menu opens with the name in bold (or the email) and the email below it in `ink-muted`.
  - Then a "Theme" label and a radio group: Light, Dark and System.
  - Then a separator and "Sign out".
  - Choosing a theme keeps the menu open. "Sign out" calls `signOut()`.
- Produces in `AppLayout.tsx`:
  - The top of `main` is a row with the search slot on the left (Task 9 fills it) and `UserMenu` on the right. It has no border and sits on the page background. The `PageHeader` comes below it.
  - The sidebar foot keeps only Language / Dil.
  - The pipeline page still doesn't scroll vertically.

- [ ] **Step 1: Write the failing tests.**
  - `theme.test.ts`:
    - With `"system"` and `matchMedia` stubbed dark, the applied mode is `dark`. Firing the stub's `change` to light makes it `light`.
    - The choice survives `readThemeChoice()` through storage, and through the tab with storage blocked.
    - A stored value that isn't valid gives `"light"`.
  - `UserMenu.test.tsx`:
    - The trigger shows "AD" and the menu shows "Ayşe Demir" and her email.
    - Picking Dark sets `<html data-theme="dark">` and keeps the menu open.
    - System follows the stub.
    - Sign out shows the sign-in screen.
    - The menu works by keyboard: Enter opens it, the arrows move, Esc closes it, and focus goes back to the trigger.
  - `AppLayout.test.tsx`: the sidebar has no Theme switch and no sample-data note, and Language is still there.
- [ ] **Step 2: Run them.** Run `npx vitest run src/theme.test.ts src/ui/UserMenu.test.tsx src/ui/AppLayout.test.tsx` in `frontend/`. Expected: they fail.
- [ ] **Step 3: Implement it.** Use only existing tokens. The menu sits on `raised`, as the row menus do.
- [ ] **Step 4: Run the frontend suite.** Run `npm run test:frontend`. Expected: all pass.
- [ ] **Step 5: Commit.** Message: "Move the theme into a user menu with a System option".

### Task 9: Top-bar search

**Files:**
- Create: `frontend/src/crm/search/api.ts`, `frontend/src/crm/search/SearchBox.tsx`
- Modify: `frontend/src/ui/AppLayout.tsx` (fills the search slot), `frontend/src/locales/tr.json`
- Test: `frontend/src/crm/search/SearchBox.test.tsx`

**Interfaces:**
- Consumes: `GET /api/search?q=` from Task 5.
- Produces in `api.ts`:
  - `type SearchHit = { id: number; name: string; hint: string | null }`.
  - `type SearchResults = { organizations: SearchHit[]; contacts: SearchHit[]; deals: SearchHit[] }`.
  - `useSearch(query: string)`: TanStack Query with the key `["search", query]`, enabled when `query.trim()` isn't empty, with `placeholderData` keeping the previous results.
- Produces in `SearchBox.tsx`: `SearchBox()`, built on the ARIA 1.2 combobox pattern.
  - An `input` with `role="combobox"`, its placeholder and accessible name "Search organizations, contacts and deals", and a "Ctrl K" hint (on a Mac, "⌘K") while it's empty.
  - It asks the server 150 ms after the last keystroke.
  - The `listbox` holds three groups, labelled Organizations, Contacts and Deals. Each option shows the name, with the hint in `ink-muted`.
  - With nothing found: "No matches for "{{query}}"."
  - Arrow keys move through the options across groups, Enter opens the record (`/organizations/:id`, `/contacts/:id` or `/deals/:id`) and clears the box, and Esc closes the list and then clears the box.
  - Ctrl+K (⌘K on a Mac) focuses the box from anywhere, unless a dialog is open. The tables' `/` shortcut stays as it is.

- [ ] **Step 1: Write the failing tests.**
  - `test("finds each kind and opens the chosen record")`: answer `GET /search?q=al` with one hit of each kind, type "al", and wait. The three groups show. ArrowDown twice, then Enter, navigates to `/contacts/11`.
  - `test("no matches says so")`.
  - `test("Ctrl K focuses the search from any page")`.
  - `test("Esc closes, then clears")`.
  - `test("the query sent is the typed text")`: "Çelik" arrives as `q=%C3%87elik`, because folding is the server's job.
- [ ] **Step 2: Run them.** Run `npx vitest run src/crm/search` in `frontend/`. Expected: they fail.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the frontend suite.** Run `npm run test:frontend`. Expected: all pass.
- [ ] **Step 5: Commit.** Message: "Add the top-bar search".

### Task 10: Show who added each record and activity

**Files:**
- Create: `frontend/src/ui/AddedBy.tsx`
- Modify: `frontend/src/crm/organizations/OrganizationPage.tsx`, `contacts/ContactPage.tsx`, `deals/DealPage.tsx`, `activities/Timeline.tsx`, `dashboard/DashboardPage.tsx` (recent activity), the `api.ts` types in each area, `frontend/src/crm/testing.tsx`, `frontend/src/locales/tr.json`
- Test: the existing tests for those screens

**Interfaces:**
- Consumes: `created_by_name` from Task 4.
- Produces:
  - `AddedBy({ name, at }: { name: string | null; at: string })` shows, in `ink-muted`, "Added by {{name}} on {{date}}". When the name is `null`, it shows "Added with the sample data on {{date}}". The date is formatted like a table date.
  - Each record page shows it under its header panel's title.
  - Each timeline entry and each recent-activity row shows the author's name after its time, or "Sample data" when there is none.

- [ ] **Step 1: Write the failing tests.**
  - The deal page with `created_by_name: "Ayşe Demir"` shows "Added by Ayşe Demir on" followed by the date.
  - With `null`, it shows "Added with the sample data on".
  - A timeline entry shows "Ayşe Demir".
  - The same in Turkish: "Ekleyen: Ayşe Demir".
- [ ] **Step 2: Run them.** Run the touched screen tests. Expected: they fail.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the frontend suite.** Run `npm run test:frontend`. Expected: all pass, and the catalog check finds no untranslated text.
- [ ] **Step 5: Commit.** Message: "Show who added each record and activity".

### Task 11: End-to-end tests

**Files:**
- Create: `e2e/auth.setup.ts`, `e2e/sign-in.spec.ts`, `e2e/search.spec.ts`, `e2e/user-menu.spec.ts`
- Modify: `e2e/playwright.config.ts` (a `setup` project, plus `storageState: "e2e/.auth/ayse.json"` for the rest), `e2e/fixtures.ts` (`signIn(page, email)`), `e2e/theme.spec.ts` and `e2e/keyboard.spec.ts` (the theme now lives in the menu), `e2e/console.spec.ts` (opens the menu and the search list), `e2e/light-unchanged.spec.ts` and its baselines
- The e2e servers run with `ORDO_ENV=test`, so they use local sign-in and SQLite.

- [ ] **Step 1: Add the sign-in setup.** `auth.setup.ts` signs in through the screen as `ayse@ordo.local` / `ordo-local` and saves the storage state. Every other spec starts signed in.
- [ ] **Step 2: Write the new specs.**
  - `sign-in.spec.ts`:
    - With an empty storage state, `/`, `/pipeline`, `/deals/1` and `/nowhere` each show "Sign in to Ordo".
    - A direct `GET /api/deals` without a token is 401.
    - A wrong password shows the message.
    - Signing in on `/deals/1` lands on that deal.
    - Signing out from the menu shows the sign-in screen. Back doesn't show data.
    - Signing in as `sam@ordo.local` and adding an organization shows "Added by sam@ordo.local on …" on its page.
    - Ayşe logging an activity shows "Ayşe Demir" in the timeline.
  - `search.spec.ts`:
    - "NORTHGATE" finds the organization Northgate Supply.
    - Part of a seeded contact's name finds the contact.
    - Part of a seeded deal's name finds the deal.
    - After creating "Çelik Yapı", "celik" finds it.
    - Enter opens each one.
    - All of this works by keyboard alone, starting with Ctrl+K.
  - `user-menu.spec.ts`:
    - Dark applies at once and survives a reload.
    - With `page.emulateMedia({ colorScheme: "dark" })` and System chosen, the page is dark. Switching the emulation to light makes it light without a reload.
    - The choice survives a reload.
- [ ] **Step 3: Update the theme tests.** Change `theme.spec.ts` and `keyboard.spec.ts` to use the menu. In the test that blocks storage, the session is also lost on reload, so it checks `<html data-theme>` on whatever screen shows.
- [ ] **Step 4: Remake the light-mode baselines.** Light mode changes on purpose: the top bar arrives, and the sidebar loses Theme and the sample-data note. Run `npm run test:e2e -- light-unchanged --update-snapshots` for the Windows set. Make the Linux set in Playwright's Docker image, as the dark-mode change did. Look at every new screenshot before you commit it.
- [ ] **Step 5: Run the whole suite.** Run `npm test`. Expected: all three suites pass, and `data/` is unchanged.
- [ ] **Step 6: Commit.** Message: "Test sign-in, search, the user menu and authorship end to end".

### Task 12: Documents and the ui-check agent

**Files:**
- Modify: `docs/spec.md`, `docs/TECH_STACK.md`, `docs/STATUS.md`, `docs/REVIEW.md`, `AGENTS.md`, `.claude/agents/ui-check.md`

- [ ] **Step 1: Update `spec.md` so it describes Ordo with this change in it.**
  - What Ordo is and Who uses it: a small team on the web.
  - Constraints: needs the internet. Drop "needs no internet connection".
  - Not in Ordo yet: remove sign-in, sharing, beyond-one-computer and following the device. Add roles, other sign-in methods and password reset.
  - Quality bar: items 1, 2 and 10, the reset and the theme.
  - Decisions:
    - Replace "Dark mode is chosen, never followed".
    - Add: the database from settings, the local mode, authorship as display name or email, search folding on the server, the guarded reset, the sample-data note removed, `TZ`, and the advisory write lock.
  - Architecture: the repo layout (`auth.py`, `migrations/`, `crm/search.py`, `auth.ts`, `Dockerfile`, `render.yaml`), Running it (`dev`, `dev:local`, `seed`, `seed:local`), and Data storage (Postgres, Alembic, `ordo-local.db`).
  - Data model: `users`, `created_by` and `updated_by`, `value_cents` as BIGINT.
  - API: `/api/search`, `/api/local/sign-in`, `health.auth`, the 401 row in the error table.
  - Frontend: the top bar, the sign-in screen, the user menu, search, and Added by.
  - Light and dark mode: System, and the menu.
  - Keyboard: Ctrl+K, and the menu.
  - Glossary: the new Turkish terms.
  - Testing: the guards and the new specs.
- [ ] **Step 2: Update `TECH_STACK.md`.** Add the four packages with their versions, Supabase and Render as they are now, and that the app needs the internet.
- [ ] **Step 3: Update `REVIEW.md`.**
  - Turn the "Offline" check into: nothing at run time loads from a CDN, and the only network calls are to Supabase.
  - Add a check that no route takes the user from the request.
  - Add a Known trap: Supabase's direct database host is IPv6-only, so Render needs the session pooler's address.
- [ ] **Step 4: Point `ui-check.md` and `AGENTS.md` at local mode.** The app to walk is started with `npm run dev:local` (SQLite, local sign-in, never Supabase). The agent signs in as `ayse@ordo.local` / `ordo-local`, switches the theme from the user menu, and leaves signing out to the end.
- [ ] **Step 5: Update `STATUS.md`.** Record the work and the test counts.
- [ ] **Step 6: Run the checks and commit.** Run `npm run check`. Expected: it passes. Commit with the message "Describe sign-in, search and the user menu in the spec".

### Task 13: Supabase, the built app on this computer, and Render

These are partly a person's steps (`.env` and the dashboards), so this task says who does each one.

- [ ] **Step 1 (person): set up Supabase.**
  - Turn off "Allow new users to sign up".
  - Make sure the project's JWT signing key is asymmetric (ECC or RSA), not the legacy HS256 secret.
  - Add two or three users, each with a display name.
  - Copy the **session pooler** connection string, which works over IPv4, into `DATABASE_URL` in `.env`, along with `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
- [ ] **Step 2: prove sign-ups are closed.** Call `signUp` with the publishable key from a browser console. Expected: it's refused ("Signups not allowed").
- [ ] **Step 3: run the image on this computer the way Render runs it.** Run `docker run --rm --env-file .env -e PORT=8000 -p 8000:8000 ordo`, then open `http://localhost:8000`.
  - The first start runs the migration and the sample data.
  - Use the read-only Supabase MCP to check that `deals.value_cents` is `bigint` and that the tables are there.
  - Sign in and add one organization, one contact and one deal. Their ids follow the seeded ones (Review Focus 3).
  - Save a deal at $100,000,000,000 (Review Focus 2).
  - Search, switch the theme, and sign out.
  - Reload on a record's address (Review Focus 5).
  - Run `npm run seed`, answer it wrongly, and check that nothing changed.
- [ ] **Step 4 (person): deploy.** Create the Render service from `render.yaml`, enter the three settings in Render, and confirm `TZ` (the plan's default is `Europe/Istanbul`). Repeat Step 3's checks at the onrender.com address.
- [ ] **Step 5: run the reviews.** Run `ui-check` against `npm run dev:local`, and the by-hand pass in both themes and both languages. Record them in `docs/STATUS.md` with the date. Push, wait for CI to pass on the last commit, then ask for the `reviewer` review.

## New text

The English is the key. The Turkish goes in `tr.json`. No Turkish suffix follows a placeholder.

| English | Turkish |
| --- | --- |
| Sign in to Ordo | Ordo'ya giriş yapın |
| Email | E-posta |
| Password | Parola |
| Sign in | Giriş yap |
| Signing in… | Giriş yapılıyor… |
| Enter your email | E-postanızı girin |
| Enter your password | Parolanızı girin |
| Wrong email or password. | E-posta veya parola yanlış. |
| Sign in to continue. | Devam etmek için giriş yapın. |
| Ordo can't reach the sign-in service. Check your connection and try again. | Ordo giriş hizmetine ulaşamıyor. Bağlantınızı kontrol edip yeniden deneyin. |
| Account menu | Hesap menüsü |
| System | Sistem |
| Sign out | Çıkış yap |
| Search organizations, contacts and deals | Kuruluş, kişi ve fırsat arayın |
| No matches for "{{query}}". | Eşleşen kayıt yok: "{{query}}" |
| Added by {{name}} on {{date}} | Ekleyen: {{name}}, {{date}} |
| Added with the sample data on {{date}} | Örnek verilerle eklendi, {{date}} |
| Sample data | Örnek veri |

"Enter a valid email address", "Theme", "Light", "Dark", "Organizations", "Contacts" and "Deals" are already in the catalog.
