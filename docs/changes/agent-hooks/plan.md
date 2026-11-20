# Plan: hooks

1. **lefthook:** add `lefthook` as a root dev dependency, a `prepare` script that runs `lefthook install`, and `lefthook.yml` with the pre-commit commands in order (`piped`, so the first failure stops it): `format-frontend` and `format-backend` with `stage_fixed`, then `npm run lint`, `npm run typecheck`, and `gitleaks git --staged`.
2. **`check:quick`:** a root script, `npm run lint && npm run typecheck`.
3. **Stop hook:** `.claude/hooks/stop-check.mjs`, registered in `.claude/settings.json` (timeout 300 s). It runs `check:quick`; on failure it returns `decision: "block"` with the last 150 lines of output, unless `stop_hook_active` is set, in which case it returns only a `systemMessage`.
4. **`.env` guard:** `.claude/hooks/block-env-edits.mjs`, a PreToolUse hook on `Edit|MultiEdit|Write|Bash`. It exits 2 for a protected `.env` path, or for a shell command that names one and writes to it.
5. **Test** each hook against passing and failing cases, and record how in `docs/STATUS.md`.
6. **Docs:** the spec's Testing section, `AGENTS.md`, `docs/STATUS.md`.

## Review Focus

- The Stop hook can't loop: a second stop after a block always goes through.
- The `.env` guard doesn't block templates or reads, and catches `cp .env.example .env`.
- The pre-commit hook stages only what it formatted, and stops before the commit on any failure.
