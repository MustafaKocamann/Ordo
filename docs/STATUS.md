The build has started. It is paused partway through phases 1 and 2 of `docs/plan.md`.

## Done

- `docs/intent.md`: agreed.
- `docs/spec.md`: requirements and design for the MVP, with open concerns listed at the top. Records the chosen dashboard layout: draft A, Ledger.
- `docs/TECH_STACK.md`: every package the spec needs, with minimum versions (Python 3.13).
- `design/dashboard/`: three dashboard drafts (A Ledger, B Editorial, C Control room) with screenshots.
- `docs/plan.md`: files that change, order of work in phases 0–8, risks, and the tests that prove each part.
  - The order of work was reviewed for dependencies and fixed:
    - The stage list and `expected_cents()` move into phase 2, because the seed needs them.
    - `api.ts`, `format.ts` and the error states arrive in the first phase that uses them.
    - Each phase now lists its own tests.
    - Dashboard checks wait for phase 6.
    - The dashboard draft no longer blocks phases 1–5.

### Phase 0: decisions

- Dashboard draft A (Ledger) chosen by default and recorded in the spec. Easy to change before phase 6.
- Concerns 3–10 in the spec are being built with their defaults. They're still open for you to confirm or change.

### Phase 1: skeleton (backend done, frontend started)

- `pyproject.toml`:
  - renamed to `ordo`;
  - dependencies added;
  - a dev group with pytest and httpx;
  - `backend/ordo` packaged with hatchling;
  - pytest settings.
- `uv sync` done. The root placeholder `main.py` is deleted.
- Backend:
  - `settings.py`: database path, `today()` and `now()`, and the test guard (`ORDO_ENV=test` allows only `ordo-test-*.db` in the temp folder).
  - `errors.py`: one error shape, and a 500 never leaks details.
  - `main.py`: `/api/health`, and the first-start check on startup.
- Backend tests: `conftest.py` (sets the test DB and today before import), `test_settings.py` and `test_errors.py`. **13 passing** (`uv run pytest`).
- Root `package.json` with the npm workspace and the `dev`, `seed` and `test*` scripts.
- `frontend/package.json` with dependencies installed.
- `.gitignore` now ignores `node_modules/`, `data/`, the WAL files and test output.

### Phase 2: data (written, not yet tested)

- `db.py`:
  - engine, with BEGIN issued by SQLAlchemy so CREATE TABLE stays inside the transaction;
  - PRAGMAs: foreign keys, WAL and busy timeout;
  - `BEGIN IMMEDIATE` through the `immediate` execution option;
  - `ensure_initialized()`, marked in `ordo_meta`;
  - `rebuild()`;
  - `backup()`, which keeps the last 5 copies;
  - `reset()`.
- `crm/tables.py`: the four CRM tables and their indexes.
- `crm/deals.py`: only the stage list, `expected_cents()` and `GET /api/stages` so far.
- `crm/__init__.py`: the router under `/api`.
- `seed.py`: about 20 organizations, 60 contacts and 80 deals, with stage history, notes, calls and emails, and follow-ups. Uses a fixed random seed and dates relative to today. `python -m ordo.seed` resets the data.
- `shared/cases.json`: the rounding cases, the display cases, and every data rule with its message, for both test suites.

## Where it stopped

Every package is installed. The root has `concurrently` 10 and `@playwright/test` 1.65.

**A decision is needed on versions.** `@latest` installed newer majors than TECH_STACK lists:

| Package | Installed | TECH_STACK |
| --- | --- | --- |
| `react-router` | 8 | 7 |
| `@tanstack/react-table` | 9 | 8 |
| `@hookform/resolvers` | 7 | 5 |
| `typescript` | 7 | 5 |
| `vite` | 8 | 6 |
| `vitest` | 5 | 3 |
| `@testing-library/jest-dom` | 7 | 6 |

There are two ways forward:
- Pin these to the TECH_STACK majors, whose APIs are well known (less risk).
- Keep the new majors, read their current docs, and update TECH_STACK.

## Next

1. Settle the versions above.
2. Finish phase 1, frontend side:
   - `vite.config.ts` (with `strictPort`, the `/api` proxy and jsdom), `tsconfig.json`, `index.html`;
   - `src/main.tsx`, `styles.css` (brand tokens from draft A), `api.ts`;
   - `ui/AppLayout.tsx` (sidebar as in draft A, skip link) and `ui/states.tsx`;
   - `api.test.ts`.
3. Finish phase 1, tooling: `scripts/dev.mjs`, and `e2e/` (`playwright.config.ts` on ports 8001/5174, `global-setup.ts` with the `data/ordo.db` fingerprint, `fixtures.ts`). Then check that `npm run dev` and `npm test` work.
4. Phase 2 tests: `test_db.py`, `test_seed.py`, the rounding part of `test_deals.py`, then `format.ts` with `format.test.ts`.
5. Continue with phases 3 to 8 as `docs/plan.md` orders them.

## How to run (so far)

- Install once: Node 24+ and uv.
- Backend tests: `uv run pytest`.
- Reset the sample data: `npm run seed`. This needs the backend's `db.py`, which is in place.
