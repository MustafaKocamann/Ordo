# Intent: quality gates

## Problem

Ordo's only automatic check was `npm test`. Nothing checked formatting, lint rules, types on the backend, function size, secrets, or how much of the code the unit tests reach. The frontend unit tests covered about half of the code: the screens were tested only end to end. Agents and people writing code here had rules in `docs/CODE_STANDARDS.md` but no tool that held them to the mechanical ones.

## Outcome

One command, `npm run check`, runs every gate, and each gate fails the run when it fails:

- **Frontend:** Prettier and ESLint, with the recommended TypeScript, React Hooks and accessibility (jsx-a11y) rules.
- **Backend:** `ruff format` and `ruff check`.
- **Complexity:** at most 15 per function, from ESLint's `complexity` rule and ruff's C901.
- **Types:** `tsc` for the frontend and `ty` for the backend.
- **Secrets:** gitleaks over the whole repo: every commit, and the files not yet committed.
- **Tests:** `npm test`, with at least 80% unit test coverage on the backend and on the frontend.

The code passes all of them. Where a rule found a real problem, the code is fixed, not the rule switched off.

## Left out

- The end-to-end tests and root scripts (`e2e/`, `scripts/`) are not formatted or linted: the gates cover `frontend/` and `backend/`.
- No git hook or CI runs the gates; they are run by hand, like `npm test`.
- End-to-end coverage isn't measured or counted towards the 80%.
