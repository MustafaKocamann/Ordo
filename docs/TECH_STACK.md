This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.13 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend keeps the data in Postgres on Supabase (`DATABASE_URL`, the session pooler's address), using SQLAlchemy Core with no raw SQL, migrates it with Alembic when it starts, and fills it with the sample data when the database is new. Local mode (`npm run dev:local`) and the tests use SQLite files instead (see `docs/specs/architecture.md`).

People sign in with Supabase Auth. The browser holds only the Supabase URL and the publishable key, and the backend checks each request's token against the project's public signing keys.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

Ordo needs an internet connection, for Supabase: the only outside calls it makes at run time are to the Supabase project. Nothing is loaded from a CDN, the fonts included, which come from npm packages. Local mode and the tests need no internet once the packages are installed.

It deploys to Render's free plan as one web service, from `Dockerfile` and `render.yaml`: FastAPI serves the built frontend and the API, and the Supabase settings are entered in Render, not written in the file.

## Libraries

Use the latest stable release at or above the version shown. Every Python package must support Python 3.13.

Exception: where a newer major is out but untried here, stay on the major shown and lock it. In November 2026 that applied to React Router (8 is out), TanStack Table (9), @hookform/resolvers (7), TypeScript (7), Vite (8), Vitest (5) and jest-dom (7). ESLint stays on 9 because `eslint-plugin-jsx-a11y` doesn't support 10 yet. Moving to one of those is a deliberate upgrade with its own test run.

### Frontend (`frontend/package.json`)

| Need | Package | Version |
| --- | --- | --- |
| UI | `react`, `react-dom` | 19 |
| Language | `typescript` | 5 |
| Build and dev server | `vite`, `@vitejs/plugin-react` | 6 |
| Routing | `react-router` | 7 |
| Server state, caching, optimistic updates | `@tanstack/react-query` | 5 |
| Data tables (sorting, search) | `@tanstack/react-table` | 8 |
| Forms | `react-hook-form` | 7 |
| Validation schemas | `zod`, `@hookform/resolvers` | 4, 5 |
| Drag and drop for the pipeline | `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | 6, 10, 3 |
| Charts | `recharts` | 3 |
| PDF of a quote or invoice | `@react-pdf/renderer` | 4 |
| Dialogs, menus, selects, popovers, checkboxes | `radix-ui` | 1 |
| Styling | `tailwindcss`, `@tailwindcss/vite` | 4 |
| Icons | `lucide-react` | latest |
| Toasts | `sonner` | 2 |
| Dates | `date-fns` | 4 |
| Interface languages (English, Turkish) | `i18next` | 27 |
| Sign-in, keeping and refreshing the session | `@supabase/supabase-js` | 2 |
| Fonts, bundled | `@fontsource/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono` | 5 |

### Backend (`pyproject.toml`)

| Need | Package | Version |
| --- | --- | --- |
| Web API | `fastapi` | 0.115 |
| Server | `uvicorn` | 0.32 |
| Request and response models | `pydantic` | 2.9 |
| Database access | `sqlalchemy` (Core only) | 2.0.36 |
| Email validation | `email-validator` | 2.2 |
| Postgres driver | `psycopg[binary]` | 3.2 |
| Database migrations | `alembic` | 1.14 |
| Checking Supabase's token signatures | `pyjwt[crypto]` | 2.10 |

SQLite comes with Python, so it needs no package.

### Root and tests

| Need | Package | Where | Version |
| --- | --- | --- | --- |
| Run backend and frontend together | `concurrently` | root `package.json` | 9 |
| Frontend unit tests | `vitest`, `jsdom` | `frontend/` | 3, 26 |
| Component tests | `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` | `frontend/` | 16, 14, 6 |
| End-to-end tests | `@playwright/test` | root `package.json` | 1.55 |
| Backend unit tests | `pytest` | `pyproject.toml` dev group | 8.3 |
| FastAPI test client | `httpx` | `pyproject.toml` dev group | 0.27 |
| Frontend coverage | `@vitest/coverage-v8` | `frontend/` | 3 |
| Backend coverage | `pytest-cov` | `pyproject.toml` dev group | 7 |

### Code checks

| Need | Package | Where | Version |
| --- | --- | --- | --- |
| Frontend formatting | `prettier` | `frontend/` | 3 |
| Frontend lint rules | `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, `eslint-config-prettier`, `globals` | `frontend/` | 9, 9, 8, 7, 6, 10, 17 |
| Backend formatting and lint rules | `ruff` | `pyproject.toml` dev group | 0.17 |
| Backend type checking | `ty` | `pyproject.toml` dev group | 0.0.107 |
| Secret scanning | `gitleaks` | installed on the machine, not a package | 8 |

## Commands

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` starts the backend and the frontend together, against Supabase, with the settings from `.env`. It goes through `scripts/dev.mjs`, which uses only Node's built-in modules and runs `npm install` first if packages are missing, so a fresh clone starts with this one command once `.env` is filled in.
- `npm run dev:local` does the same without Supabase: SQLite in `data/ordo-local.db` and the two local accounts.
- `npm test` runs all the tests and fails if any test fails or unit test coverage is under 80%
- `npm run check` runs every check: formatting and lint rules, types, secrets, then `npm test`
- `npm run format` formats the code and applies the lint fixes that are safe
- `npm run seed` resets the Supabase database to the sample data, for everyone, after you type its Supabase project ID; `npm run seed:local` resets the local file

Before the first run, Node.js and uv must be installed (and gitleaks, for `npm run check`), and the first run needs internet to download packages. `docs/STATUS.md` says how to run the app. `README.md` is the course's own guide, so leave it as it is.

## Testing

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. CI doesn't run them. They start the app themselves, so `npm test` needs nothing else running.

The tests use a database of their own (`ORDO_DB_PATH`), the local sign-in, and a fixed date for "today" (`ORDO_TODAY`), so running them never changes your data, never reaches Supabase, and gives the same results on any day.
