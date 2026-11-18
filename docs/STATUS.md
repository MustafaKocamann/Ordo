The MVP is built: phases 0 to 8 of `docs/plan.md`, apart from the manual walk-through (criterion 9), which needs a person.

## How to run it

Install once:
- Node.js 24 or later
- uv
- Google Chrome, which the end-to-end tests use

| Command | What it does |
| --- | --- |
| `npm run dev` | Installs packages on a fresh clone. Starts the backend on port 8000 and the frontend on 5173, and opens the browser on the dashboard. The first start creates `data/ordo.db` with the sample data. |
| `npm run seed` | Backs up the database to `data/backups/` (the last five are kept), then puts the sample data back. |
| `npm test` | Runs the backend, frontend and end-to-end tests. They use their own database in the temp folder and never touch `data/ordo.db`. |

## Done

### Decisions

- **Dashboard layout:** draft A (Ledger), recorded in the spec.
- **Spec concerns 3–10:** built with their defaults. They're still open if you want to change any of them.
- **Package versions:** the frontend stays on the majors TECH_STACK lists (React Router 7, TanStack Table 8, Vite 6, TypeScript 5, Vitest 3). TECH_STACK now says why.

### What's built

**Backend** (`backend/ordo/`):
- settings, with the test guard;
- one error shape;
- the database, with a first start that can't be left half-done, and reset with backup;
- the sample data;
- the CRM routes, in `crm/`:
  - organizations, contacts and deals, with stage rules, the pipeline move and delete impact;
  - activities, with timelines and follow-ups;
  - the dashboard.

**Frontend** (`frontend/src/`):
- the layout, with a skip link and focus moving to the heading after a route change;
- the shared table, form dialog (with the unsaved-changes guard), delete dialog, fields and badges;
- all screens: dashboard (draft A), pipeline (drag and drop by mouse and keyboard), deals, contacts, organizations, record pages and timelines;
- every empty and error state in the spec.

### Tests: all passing (`npm test`, 18 Nov 2026)

| Level | Tests |
| --- | --- |
| Backend (pytest) | 128 |
| Frontend (Vitest) | 108 |
| End to end (Playwright) | 62 |

Every success criterion in the intent has at least one end-to-end test:
- `start`, `organizations`, `contacts`, `deals`, `pipeline`, `activities`, `dashboard`
- `forms`, `states`, `keyboard`, `console`

The global setup checks that `data/ordo.db` is byte-for-byte unchanged after every run.

## Found during the build

- **Chrome's own 4xx lines:** Chrome prints a "Failed to load resource" line for every 4xx API response, even ones the screen handles on purpose (a missing record, a duplicate name). A page can't turn that off. The spec's console rule now says so, and the test fixture ignores only that browser line for handled 404, 409 and 422 responses. Ordo's own errors, and any 500, still fail a test.
- **Leftover processes on Windows:** when a dev server is stopped from outside its terminal, its child processes can survive and keep ports 8000 and 5173 busy. Ctrl+C in the terminal running `npm run dev` stops everything. If a port stays busy, end the leftover `python.exe` or `node.exe` in Task Manager.
- **Date fields and Tab:** Chrome's date fields take one Tab per part (month, day, year). That is the browser's normal behaviour.
- **Contrast:** every text colour pair was checked and reaches 4.5:1. The pipeline column background was lightened slightly (`#E8EEF0`) so muted text on it passes.
- **OneDrive:** the repo lives in OneDrive. Test databases go to the temp folder. If OneDrive ever locks `data/ordo.db`, move the repo out of OneDrive.

## Next

1. **Manual walk-through (criterion 9):** use Ordo end to end in Chrome as a salesperson would:
   - every section and every action;
   - each screen checked by eye at 1280 and 1440 px;
   - one pass with the console open;
   - one pass using only the keyboard.

   Then record the date and anything found here.
2. **Spec concerns 3–10:** confirm or change them.
