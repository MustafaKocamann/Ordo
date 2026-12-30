# The open Minor findings: tests and guards

The first of four branches that close the Minor findings still open in `docs/REVIEW.md`, chosen by the person on 30 Dec 2026: tests and guards first, then Accounting, then Copilot, then the look. This one changes no behaviour that anyone sees.

## Problem

Reviews since 20 Nov 2026 left about 20 Minor findings, 18 of them in this branch, that say the same thing in different places: the code works, but nothing would fail if it stopped working. A rule that lint can't see, a test that checks one direction only, a console check that lets every 403 through. Each is small. Together they are the gaps a later change could fall through unnoticed.

## Outcome

Each finding below either gets the test or guard it asks for, one that fails when the bug it guards against is put back, or, if that turns out to be impossible, gets a recorded reason in its REVIEW.md row. Every row this branch closes is marked fixed with its commit.

**Lint and guards**

1. **A `disabled` in a spread** (busy controls' M1). The lint rule also refuses an object literal spread with a `disabled` key (`{...{ disabled: busy }}`). A plain `{...rest}` stays out of lint's reach, as the spec already says.
2. **`useSearchParams` through a namespace** (address M4). `import * as R from "react-router"` followed by `R.useSearchParams()` is refused outside `ui/address.ts`, as the named import already is.
3. **The PDF library loads only on quote and invoice pages** (billing M3). Only `billing/pdf/` may import `@react-pdf/renderer`, and only through `PdfPreview`'s dynamic `import()`.
4. **The frontend's chart of accounts matches the backend's** (Journal M5). A test fails when `ACCOUNTS` in `accounting/words.ts` and in `journal.py` differ.

**Backend tests**

5. **Two companies can share a bill's supplier and number** (companies M2).
6. **Another company's record is a 404 for writes in both directions** (companies M4), not only as Lale.
7. **The read-from-one-moment guard counts every route** (reads M2) exactly, so a route dropping out of the schema fails it, and **calls them for more than id 1** (reads M3).
8. **A total of exactly $100 billion is accepted** (billing M10), next to the refusal above it.

**Frontend and end-to-end tests**

9. **Copilot's running card** (busy controls' M3): Enter and Space do nothing while it runs, and focus stays on its heading.
10. **Stop while a change saves** (Copilot M7, the test half).
11. **Contrast on the cards' `cerulean-tint`** (Copilot M5): `ink-muted`, `sea-green-text` and `raspberry-strong` on it, in both modes.
12. **Turkish letters in the PDF** (billing M2): a test that fails without the Latin Extended font.
13. **The first-paint theme script in `index.html`** (dark mode D3): its fallback to the tab's `window.name` when storage is blocked, tested against `theme.ts`.
14. **The console check accepts a 403, 429, 502 or 503 only where a test expects one** (companies M3, Copilot M9), not in every test.
15. **The Tab walk** (books M3) walks each page until focus comes back round, not a fixed 25 stops.

**Tidy-ups and the suite**

16. **Shared test helpers** (books M8, the test half): `first` and `another_category` in one place, the e2e regexes that repeat, and `pages.test.tsx` without `querySelector`.
17. **A wrong date** in `light-unchanged.spec.ts`'s comment (Journal M7).
18. **The frontend suite under load** (F4): find why whole files lose tests to the 5-second limit when the full check runs, and fix the cause. Not by raising the limit.

## Left out

- Anything a person sees: those findings go to the Copilot, Accounting and look branches. If test 11 finds a pair that fails, its colour is fixed in the look branch and the test lands there.
- Copilot's question left running after sign-out (the behaviour half of M7) goes to the Copilot branch. The `str()` dates and `.in_(dict)` in `reports.py` (the code half of books M8) go to the Accounting branch.
- The four findings that need the person's decision (a deleted quote's number, the Deals table beside Copilot, a hand-mapped money column's style, the one write lock). Each is asked in the branch it belongs to.
- The pipeline's late-move guard in a unit test (multi-user M3) and the address's two queued changes (address M3): the person chose to skip both (30 Dec 2026), as the last tries couldn't make jsdom send the move or React draw only the first change. Their rows say so.
- Findings already fixed, settled or done by the person. Their rows stay as they are.

## Constraints

- No test is skipped, removed or weakened, and no time limit is raised to make one pass.
- A new test or guard is shown to fail with the bug put back, as REVIEW.md asks.
- Every unit test still runs in under a second. No new dependency.
- `npm run check` passes, and CI passes on the branch's last commit.

## Success criteria

1. Every item above is closed in REVIEW.md with its commit, or carries a recorded reason it couldn't be done.
2. Each new test or guard failed first: on the old code, or with its bug put back.
3. `npm run check` passes in one run on the last commit, with F4's cause named.

## Area files this change touches

`testing.md` (the new guards, the console check, the Tab walk, the suite's workers if F4 changes them), `interface.md` (the `disabled` rule's spread case, the address hook's rule), `billing.md` (the PDF library's guard), `accounting.md` (the chart of accounts' check). `docs/spec.md` stays as it is.
