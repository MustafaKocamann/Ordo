# Plan: CI

1. **Workflow:** `.github/workflows/ci.yml`, `on: push` to `**`, one job `check` on `ubuntu-latest`, read-only `contents` permission.
   - Checkout with full history (`fetch-depth: 0`), so gitleaks sees every commit.
   - gitleaks, pinned to the latest release (8.30.1, the same as the local one), downloaded from its GitHub release and checked against the release's checksums. Then `npm run secrets`.
   - `actions/setup-node@v7` (Node 24, npm cache), `astral-sh/setup-uv@v10.3.3` (the latest release; the action has no major tags) with no `version`, so it installs the latest uv. `npm ci`, then `npx playwright install --with-deps chromium`.
   - `npm run check`.
   - On failure, `actions/upload-artifact@v7` uploads `playwright-report/` and `test-results/` (traces).
2. **Playwright config:** when `CI` is set, use Playwright's own Chromium instead of the installed Chrome, and add the HTML reporter writing to `playwright-report/`. Locally nothing changes.
3. **Test:** parse the workflow, run the end-to-end suite with `CI=1`, check where the report and traces land.
4. **Docs:** spec (Testing), TECH_STACK, STATUS.

## Review Focus

- No secret is used or needed: only the default, read-only token.
- The secrets scan runs before anything is installed, and over the full history.
- The upload paths match where Playwright writes its report and traces.
