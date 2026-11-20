# Intent: CI

## Problem

The checks run on one computer: by hand with `npm run check`, and in part through the hooks. Nothing checks a branch once it is pushed, so a push from a machine without the hooks, or one that skipped them, can carry failing code or a leaked secret.

## Outcome

A GitHub Actions workflow, `.github/workflows/ci.yml`, with one job, `check`, on every push to any branch:

1. Install gitleaks and scan the whole repo (every commit and the files). A leaked secret fails the run straight away.
2. Install Node, uv and Playwright's Chromium, then run `npm run check`.
3. If anything fails, upload the Playwright report.

No secrets are added to the repo or the workflow.

## Left out

- Pull request triggers, other operating systems, or a matrix of versions.
- Caching beyond what `setup-node` and `setup-uv` do on their own.
- Deploying anything.
