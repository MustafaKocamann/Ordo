# Intent: hooks

## Problem

`npm run check` holds the code to its gates, but only when someone remembers to run it. A commit can still carry unformatted code, a lint or type error, or a secret. A coding agent can end its turn with the checks failing, and nothing stops it from editing a `.env` file.

## Outcome

Three hooks:

- **Git pre-commit (lefthook):** formats the staged files (Prettier on `frontend/`, `ruff format` on `backend/`) and stages the result, then runs lint, types and gitleaks on the staged changes. It stops at the first failure, and the commit with it. Tests are left out to keep commits fast.
- **Agent Stop hook (Claude Code):** when the agent ends a turn, `npm run check:quick` (lint and types) runs. If it fails, the agent's stop is blocked once and the errors go back to it to fix. The next stop goes through, with a warning to the user if the checks still fail, so it can never loop.
- **Agent `.env` guard (Claude Code):** the agent can't write, edit, move or delete `.env` files (`.env`, `.env.local`, ...), through its edit tools or the shell. Templates (`.env.example`, `.sample`, `.template`) stay editable.

## Left out

- Tests in the pre-commit hook (`npm run check` still runs them).
- Hooks for other agents than Claude Code.
- A complete shell parser: the `.env` guard catches the usual ways of writing a file (`>`, `tee`, `sed -i`, `perl -i`, `cp`, `mv`, `rm`, `touch`, `truncate`), not every possible one.
