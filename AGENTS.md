# Ordo


## Where to find things

- `docs/intent.md`: what we're building
- `docs/spec.md`: the requirements and design for the MVP
- `docs/TECH_STACK.md`: the stack
- `.claude/skills/brand/SKILL.md`: the look (fonts, colours, tone), for UI work. Load it as the `brand` skill.
- `docs/STATUS.md`: what's done so far
- `docs/REVIEW.md`: how changes are reviewed, what to check, and the findings still open

Update `docs/STATUS.md` when you finish a piece of work

## Testing

`npm test` runs every test and exits non-zero if any of them fails. Run it before you call a piece of work done, and fix failures until it passes.

It runs three suites in order and stops at the first one that fails:

| Script | Suite | Tests in |
| --- | --- | --- |
| `npm run test:backend` | Backend unit tests (pytest) | `backend/tests/test_*.py` |
| `npm run test:frontend` | Frontend unit and component tests (Vitest) | `frontend/src/**/*.test.{ts,tsx}` |
| `npm run test:e2e` | End-to-end tests (Playwright, in Google Chrome) | `e2e/*.spec.ts` |

- Put new tests where these patterns find them, or `npm test` won't run them.
- The end-to-end tests start their own backend (port 8001) and frontend (port 5174) on a temporary database, so they don't touch `data/ordo.db` or a running `npm run dev`.
- To run one end-to-end file: `npm run test:e2e -- <file name>`.
