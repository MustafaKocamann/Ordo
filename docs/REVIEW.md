# Reviewing changes to Ordo

This is how a change to Ordo is reviewed before it reaches `main`, what a reviewer checks, and what earlier reviews found and left open.

It works for a human reviewer and for an agent. The rules it checks against come from the spec ([spec.md](spec.md), the summary, and the area files in [specs/](specs/)), the change's own `intent.md` and `plan.md` in `docs/changes/<branch-name>/`, [TECH_STACK.md](TECH_STACK.md) and the brand skill (`.claude/skills/brand/SKILL.md`). Where this file and those disagree, they win and this file gets fixed.

## Contents

- [Before asking for a review](#before-asking-for-a-review)
- [How a review runs](#how-a-review-runs)
- [Severity and verdict](#severity-and-verdict)
- [What to check](#what-to-check)
- [Known traps](#known-traps)
- [Review log](#review-log)

## Before asking for a review

The author makes sure that:

1. **`npm run check` passes** on the branch: formatting and lint rules, types, secrets, and all three test suites with their coverage (see `AGENTS.md`). **CI passes on the range's last commit too.** CI runs lint, types and the secrets scan, not the tests (see [specs/testing.md](specs/testing.md)), so the test results from the author's machine still count for those. A review never starts on a red run.
2. **Each bug fix comes with a test that failed first.** The commit or the review notes say which test. **And each behaviour the change states has a test that fails without it:** before asking, break each Review Focus item's line once (a mutation), see a test fail, and put the line back. Three reviews running found stated behaviours no test guarded: the Balance sheet's empty axis and kept figures (M2, M6), then Aged balances' shared bar scale, bucket colours, kept answer while loading, rows closing on a view switch and the newest bill's spelling (M4, 30 Dec 2026).
3. **`docs/STATUS.md` is updated** with what was done, the date, and the test counts if they changed.
4. **The change has its folder**, `docs/changes/<branch-name>/`, with its `intent.md` and a `plan.md` that ends in a Review Focus list.
5. **The spec describes the product with the change in it**, updated in the same branch: every area file in `docs/specs/` the change affects, and `docs/spec.md` if its summary or index no longer holds.
6. **The diff holds only this change.** No stray files, no `data/ordo.db`, no `test-results/` or `.playwright-mcp/` output.

## How a review runs

An agent review uses the two subagents in `.claude/agents/`: `reviewer` for the code and documents (it can't run tests, so it names the ones to run), and `ui-check` for the running app in both themes and both languages, with `npm run dev:local` started first. Their reports are drafts: the author checks each finding, then writes the log entry. If `ui-check` has no browser (the Playwright MCP server didn't connect), start a new session first and try again: for billing and for Copilot the server didn't connect in the session that built the change, and for Copilot it did the next day. Only if it still has none, the author walks the screens with the Playwright library from a script outside the repo instead, looks at every screenshot, and says so in the log entry.

**Brief `ui-check` to the change, so it costs less.** Its walk is the dearest part of a review: for the chart follow-ups it took about 300k tokens, 375 browser steps and 9 minutes on three screens, much of it a Tab walk by hand that `keyboard.spec.ts` already makes. Name the screens the change touches and the themes, languages and widths it needs (a change to one page's numbers needs both languages, not both widths), list what an end-to-end test already proves so it looks at what no test can see (the look, the words, what a test can't measure), and give it what it would otherwise find out: the local account, the sign-in screen's words if the local database is in Turkish, and the addresses to open. Start `npm run dev:local` and check both ports answer before it starts.

1. **Fix the range.** Review a commit range, such as `git diff 964d970..11903db`, not "the branch". Write the range in the log entry.
2. **Read the change's folder first.** Its intent, its plan's Review Focus list, `docs/spec.md`, and the area files in `docs/specs/` the change touches (the ones the intent names, and any others the diff reaches), then the diff. Only the current change's folder: older ones are history.
3. **Go through [What to check](#what-to-check)** for the areas the diff touches.
4. **Check claims, don't trust them.** If the change says a case is handled, find the test that proves it. When in doubt, run `npm test`, or a single suite or e2e file.
5. **Write each finding:**
   - the place, as `file:line`;
   - what is wrong, in one sentence;
   - how it shows, as concrete input and wrong result;
   - a severity.
6. **Give a verdict** and add an entry to the [Review log](#review-log).

## Severity and verdict

| Severity | Meaning | What happens |
| --- | --- | --- |
| **Critical** | Data loss or corruption, a test touching `data/ordo.db`, a crash on a main flow, or a security hole. | Blocks the merge. Fixed first. |
| **Important** | Breaks a rule in the spec or in the change's intent, or a user can see it go wrong: wrong figures, untranslated text, a broken keyboard path, a console error. Also a gap in a test guard that lets such bugs through. | Fixed before merge, each with a test that failed first. |
| **Minor** | Real, but small: an edge case nobody hits in normal use, a missing test for code that works, a tidy-up. | May be deferred. A deferred item goes into the log as open, with its place. |

A finding that contradicts a recorded decision (in the spec, a plan or STATUS) is at least Important, however small the code.

**Verdicts:**

- **Ready to merge:** no open Critical or Important findings.
- **Ready to merge, with fixes:** Important findings, each small and local. They're fixed, `npm test` passes again, and then the change merges without another full review.
- **Not ready:** any Critical finding, or Important findings that need a design change. After the fixes, a new review.

## What to check

Check the areas the diff touches. Each point says where its rule comes from: `spec.md` is the summary, `specs/<area>.md` an area file.

### Scope

- [ ] The change does what its intent says, and nothing more. Nothing from "Not in Ordo yet" slips in unless the intent brings it in. *(spec.md: Not in Ordo yet)*
- [ ] Behaviour the user sees matches the spec's wording, including messages, empty states and error states. *(specs/records.md: Data rules; specs/interface.md: Empty states, Error states)*

### Code organisation

- [ ] The diff follows [CODE_STANDARDS.md](CODE_STANDARDS.md): only the work asked for, no abstraction without a second real use, no commented-out code, few comments, clear names, and tests that check behaviour, not internals.
- [ ] Code is grouped by business area: `crm/deals.py` and `crm/deals/`, not by technical layer. *(specs/architecture.md: Repo layout)*
- [ ] No service, repository or helper layers. A function moves to a shared place (`ui/`, `format.ts`, `api.ts`, or the backend top level) only when a second area needs it.
- [ ] A new file has a reason: a second user, or the file it came from passed roughly 400 lines.
- [ ] A popular library is used where one does the job well. No hand-rolled table, chart, drag and drop, dialog or date code. *(TECH_STACK)*
- [ ] New packages are at the versions TECH_STACK allows, and the majors it locks are not moved without a deliberate upgrade.

### Backend

- [ ] Queries use SQLAlchemy Core. No raw SQL. What differs between SQLite and Postgres stays in `db.py`. *(TECH_STACK, specs/architecture.md: Repo layout)*
- [ ] **No route takes the user from the request.** Who is acting comes from `CurrentUser`, the checked token, never from a body, a query string or a header other than `Authorization`. A new `/api` route sits behind sign-in, and `test_main.py` proves it refuses a request with no token. *(specs/accounts.md: Signing in)*
- [ ] A write stamps `created_by` and `updated_by` through `created()` and `changed()`. *(specs/accounts.md: Who added each record)*
- [ ] A new foreign key into an existing table is unlinked by that table's delete route itself, stamped through `changed()`, counted by its delete-impact and named in the dialog when it's something the person sees, with a row in `records.md`'s Deleting table. The `SET NULL` is only a safety net. *(Missed three times on billing: a quote's invoice, a contact's and a product's documents.)*
- [ ] **A read of more than one query runs in `db.read()`.** On a plain connection each Postgres query sees its own moment. `test_reads_one_moment.py` calls every GET route, and every route with a body in its `READ_BODIES`, and fails when its queries aren't all in one `db.read()`. Every POST, PUT or PATCH route that answers 200 must be sorted into `READ_BODIES` (it only reads) or `NOT_READS` (it writes, or runs no query), or the test fails, so a new reading POST can't pass unchecked. A route that needs a query string to answer, or whose queries only run for some query strings (search returns at once for an empty `q`), goes into the test's `QUERIES`: a missing required one fails the test, a missing optional one lets the route pass unchecked. *(Missed three times: the dashboard, 26 Nov, and the accounting routes, 21 Dec 2026, when eight older routes were found and fixed, search among them; then the import's preview, a POST the GET-only guard didn't call, 27 Dec 2026.)*
- [ ] Every change that writes more than one row runs in one transaction: stage change with its `stage_change` entry, moves with renumbering, deletes with their unlinks. *(specs/deals.md: Changing a deal's stage; specs/pipeline.md: Pipeline order; specs/records.md: Deleting)*
- [ ] **Money is integer cents everywhere.** No floats, no Python `round()`. Expected revenue goes through `expected_cents()` and nowhere else. *(specs/deals.md: Money and rounding)*
- [ ] Rules that need "today" call the one today function, so `ORDO_TODAY` controls them in tests.
- [ ] The stage list is defined only in `crm/deals.py`. A backend test fails on another list of stage keys.
- [ ] Errors use the one error shape. A 500 never carries a stack trace. *(specs/architecture.md: API)*
- [ ] **A new message the user can see** (a validation message or an `ApiError`) is listed in `shared/cases.json` and translated in `tr.json`. The backend message test fails otherwise. Check that it really did catch this one.
- [ ] Linking rules are checked only when the links change, not on every save. *(specs/records.md: Decisions)*

### Frontend

- [ ] Server data goes through TanStack Query. An optimistic change rolls back on failure and shows a toast. *(specs/pipeline.md: Board; specs/interface.md: Error states)*
- [ ] Forms use React Hook Form with the shared Zod schema, and the rules and messages match the backend's. Save is never disabled. *(specs/interface.md: Forms)*
- [ ] **Keyboard:** every new control can be reached and used without a mouse, shows the focus ring, and leaves focus in the right place after an action. A button that disappears once it's pressed hands the focus on (to a heading or the next control), and a test presses it by keyboard and checks where the focus went: missed three times, by billing's status actions (I7), Copilot's Confirm and Cancel (I1) and companies' Remove member (I2). A control that's disabled while it works loses its focus too, missed by the import's Read the data and Import (I8, 27 Dec 2026): lint now errors on any `disabled` without a reason (`interface.md`, Decisions), so check that each disable comment's reason is true, that a control off before use can't be turned off while it has focus, and that no `disabled` comes in a spread (`{...props}`), which lint can't see. For a delete, `ConfirmDelete`'s required `focusAfterDelete` prop makes the caller say where focus goes, so check that the place is right and that a test confirms by keyboard and checks it. Any other button that goes away still needs checking by hand. It was missed a fourth time on 31 Dec 2026 by two things that only look different: a **Show more** that stayed with nothing to add and then went with an empty page (so the focus fell to the page), and a **link that unmounts with the click while only the query changes** ("Show every entry", an off-page "Reverses entry" on the Journal), where `AppLayout`'s focus-heading ran on a path change alone. Since 31 Dec 2026 it also runs on a query change when focus has fallen to the page, so a link needs no code of its own (`AppLayout.test.tsx` holds the rule; the Journal's two tests go through it); a button that goes with an empty page or a reload still needs its own test. So for every control that can go because of its own click, ask what else makes it go: an empty result, a reload, a link that keeps the path. No positive `tabindex`. *(specs/interface.md: Keyboard and focus)*
- [ ] **Console:** no `console.error`, React warning, uncaught exception or unhandled rejection on any screen. Expected 404, 409 and 422 responses are shown in the UI, not logged. *(specs/interface.md: Browser console)*
- [ ] No raw error text, stack trace or blank screen can reach the user. A screen that already shows its data keeps it when loading again fails; the lint refuses `isError` (see Known traps).
- [ ] Icons without text have labels. Charts keep a hidden summary and table.

### Languages

- [ ] **Every text the user can see goes through `t()`.** That includes text in `??`, `||`, ternaries, fragments, toasts and fallbacks, not only plain JSX children. The catalog check in `i18n.test.ts` catches most cases but has missed these before. *(specs/languages.md)*
- [ ] A sentence is one key with `{{placeholders}}`. It is never built from translated pieces, and no Turkish suffix follows a placeholder.
- [ ] Text with a number starts with `{{count}}` and has `_one` and `_other` forms in both `en.json` and `tr.json`.
- [ ] English stays exactly as the spec writes it. It is the key, so changing English text changes the key and drops its translation.
- [ ] Search goes through `fold()` and sorting through `compareText()`, in tables, pickers and lists the server sends alike. "istanbul" finds "İstanbul", and "celik" finds "Çelik".
- [ ] Stored English text, such as stage changes, is shown through the stage-name hook, not as stored. Stage keys are never shown as names.
- [ ] The page keeps `translate="no"`, and `<html lang>` matches the language.

### Visual design

- [ ] Colours come from the brand tokens in `styles.css`, or from `ui/tokens.ts` where a value is needed. No hex values, `rgb()`, `white`, `black` or `ink/` opacity classes in components; `tokens.test.ts` fails on one. A new token has a dark value, or is a fill that stays the same in both modes. *(specs/visual-design.md: Colour tokens)*
- [ ] Every text pair reaches 4.5:1 contrast and the focus ring 3:1, **in both modes**. A new pair or surface is added to `contrast.test.ts`; a pair written in `styles.css` it finds itself (a class's text on its background, or on the one its state builds on), so the review looks for pairs made with Tailwind classes in components. Three times a new pair wasn't added (Copilot's M5, dark mode's D6, Aged balances' I2). Small text on Cerulean or Raspberry uses the `-strong` tones. Text on a fill that stays the same in both modes uses `midnight` or `white`, never `ink` or `panel`, which flip in dark mode. *(specs/visual-design.md: Light and dark mode)*
- [ ] A new screen, dialog or message is looked at in dark mode too, and light mode still matches `light-unchanged.spec.ts`. If light mode changes on purpose, the intent says so and both baseline sets are remade: Windows here, Linux in Playwright's Docker image.
- [ ] Money, counts, percentages and table dates use JetBrains Mono with tabular figures, in chart tooltips too: hover each chart and read the numbers, since a library's part draws in the UI font (missed three times: the import's M4, billing's U-I2, the won-and-lost tooltip's M4). Instrument Serif is for accents only.
- [ ] No border on one edge of a panel, and no line across the top of the page. *(brand)*

### Outside calls

- [ ] Nothing loads from a CDN at run time: no fonts, scripts or catalogs. The only outside calls are to the Supabase project, and the tests and local mode make none. *(spec.md: Constraints, TECH_STACK)*

### Tests

- [ ] New tests sit where `npm test` finds them: `backend/tests/test_*.py`, `frontend/src/**/*.test.{ts,tsx}`, `e2e/*.spec.ts`.
- [ ] **Tests never touch `data/` or Supabase.** The backend refuses to start in test mode without a temp `ordo-test-*.db` and ignores `DATABASE_URL` and the Supabase settings, the e2e servers never get them, and the e2e global setup checks that every file in `data/` is unchanged. None of these guards is weakened.
- [ ] Tests that depend on the date use the fixed `ORDO_TODAY`.
- [ ] E2E tests use the shared fixture, so a console error, or React Router's one-blocker warning, fails them.
- [ ] A test proves the behaviour, not the implementation. A test that would still pass with the bug back in is a finding.
- [ ] Coverage stays at 80% or more without new exclusions. A file added to a coverage `exclude`, or a test that only runs code without checking it, is a finding.
- [ ] No lint, type or complexity rule is switched off to pass. A disable comment names its rule and says why.

### Documentation

- [ ] The spec describes the product with the change in it. Every area file in `docs/specs/` the change affects is updated: new behaviour in its sections, new decisions under its Decisions, nothing left that the code no longer does. An area file the change should have touched but didn't is a finding. *(AGENTS.md: Changes)*
- [ ] `docs/spec.md` still holds as a summary: Problem, What Ordo is, Who uses it, Constraints, Not in Ordo yet and the Quality bar match the product, and the index has a row for every file in `docs/specs/`, including a new one.
- [ ] Each piece of detail lives in one area file, not copied into another or into `spec.md`, and links between the files still lead to the right section.
- [ ] `docs/STATUS.md` says what changed. TECH_STACK is updated when the stack changed. `README.md` is left as it is.

## Known traps

Things that went wrong before and are easy to bring back:

| Trap | What happened | Where it's handled |
| --- | --- | --- |
| **A lint guard probed in one spelling** | A guard was tried with the import or attribute as its probe wrote it, from where the probe sat: a `disabled` in a spread got past (busy controls' M1), and the PDF guard missed `../pdf/render` from a page and exempted all of `billing/pdf/`, `PdfPreview.tsx` included (the tests-and-guards review's I1 and I2, 30 Dec 2026). | `scripts/eslint-guards.test.mjs` lints each spelling, as a file in the folder that would write it, and the exempt files; it failed on the PDF guard as first committed (`65650bf`). A new guard or spelling gets its cases there. Open: a conditional spread (`{...(b && { disabled: true })}`), the review's M3. |
| **Recharts' own look** | Given only part of a style, it fills the rest with its defaults: an `#ccc` stroke on a hover highlight, rows in the series' colour (≈1.9:1), sorted by name, "Won : 2", in the UI font. Three findings on one tooltip and two charts. | A `<Tooltip>` draws its own `content`, or sets every one of these; `theme.spec.ts` reads each chart's highlight and the won-and-lost rows. |
| **Chrome's page translator** | It swaps the text out from under React, which crashes on the next update and leaves figures stale. | `translate="no"` on the page; Ordo has its own Turkish. |
| **Search box and list out of step** | Under load, React Router applied the address change at low priority, so the list stayed unfiltered, a step behind the box. This was the intermittent `keyboard.spec` failure. | `flushSync` in `ui/DataTable.tsx` (where it sets the address), and the app uses `RouterProvider` from `react-router/dom`, without which `flushSync` does nothing. `DataTable.flush.test.tsx` guards both. |
| **TanStack "auto" sorting** | `"auto"` ignores `sortingFns` overrides, so a custom text sort silently doesn't apply. | The alphabet sort is every column's default in `DataTable.tsx`. |
| **Turkish compact money** | `Intl` writes `$1,2 Mn` with a non-breaking space. Tests that type a plain space fail. | `shared/cases.json` writes it as ` `. |
| **Stage keys shown as names** | "Moved from negotiation to won" on the dashboard. | One hook names stages for every screen. |
| **Python `round()`** | It rounds halves to even, so `round(0.5) == 0`. | Money uses integer arithmetic only. |
| **Charts stuck in light mode** | Recharts sets fills as SVG attributes, where `var(--color-…)` does nothing, so a chart coloured from CSS stays light. | Charts take colours from `useColors()` in `ui/tokens.ts`, which redraws them when the mode changes. |
| **Linux baselines left behind** | Products and billing both remade the Windows light-mode baselines and not the Linux ones (for billing, Docker Desktop wasn't running). Nothing on CI compares the Linux set, so nothing failed, and it fell two changes behind. | A change that remakes the Windows set remakes the Linux set too: commit, start Docker Desktop, and run `npm run baselines:linux`, which makes it in Playwright's Docker image from the last commit. `npm run lint` refuses every commit after the Windows one until the Linux set is in, so a Docker that can't run blocks the branch: get it running, rather than listing the set as open. It fell behind a third time with Copilot, until 20 Dec 2026, and a fourth with Profit and loss, so `npm run lint` now checks it (`scripts/check-linux-baselines.mjs`, 29 Dec 2026): the commit after a Windows remake is refused, by the hook and by CI, until the Linux set is remade from it. |
| **The spec left behind by a ruling, or written from the plan** | A choice made while building that departed from the spec stayed out of it until the review found it: billing's products and the Deleting table (I4, 18 Dec 2026), and Copilot's "rounded" numbers (I3, 19 Dec 2026). Busy controls' review found three sentences written in the change itself that said what the code didn't do: how a test chooses, which elements the rule leaves out, and why the kept `disabled` are off (M2, M5, M6, 28 Dec 2026). Profit and loss's review found `interface.md` still giving the page the coming-soon line the change took away, in a file the intent didn't name (I2), and `sample-data.md`'s figures and "the rent every month" written from the plan, not from a run of the seed (M1, M2, 28 Dec 2026). | `AGENTS.md`, Changes: a ruling that changes what the spec says goes into the area file in the same commit. A sentence about what a test or a rule does is written from the code (the call the test makes, the rule's selector), not from the plan, and a figure for the sample data from a run of the seed on the tests' date (18 Nov 2026: the backend's `client` fixture or `ORDO_TODAY`), not from `npm run dev:local`, whose today is the real one: the Balance sheet's figures were the run's on 30 Dec (M1). `test_accounting_balance_sheet.py` checks the balance sheet paragraph's figures and months; the Profit and loss paragraph's "about" figures stay with the review. A sentence about a screen the change doesn't touch ("the dashboard's ticks show no half") is written only after looking at it, or left out: the chart follow-ups wrote that one from belief, and `ui-check` found `$314.4k` there (29 Dec 2026). A change that takes text away or rewords it searches all of `docs/` for the old words, not only the files the intent names. `i18n.test.ts` fails when a message quoted in `interface.md`'s Empty states or Error states table isn't in the catalog. A change that adds to or moves into a shared file updates that file's line in `architecture.md`'s layout: `chartParts.tsx` got `ChartArea` (chart follow-ups' M5) and then `moneyTicks` and `axisTicks` (dashboard ticks' M1, 29 Dec 2026) with the line left behind each time, so `ui/architecture.test.ts` now fails when a file the `ui/` line lists with brackets has an export they don't name. Then Profit and loss and the Balance sheet left their files out of the `accounting/` lines (M5, 30 Dec 2026), so it also fails on a backend module the layout doesn't name, and on a file of a frontend folder whose line lists its files (`LISTED_IN_FULL`). |
| **The dev server's first compile** | Vite's dev server compiles a screen's modules on its first request, and finds a library a dynamic `import()` needs only when it runs, then bundles it and reloads the page. So the first end-to-end test to open a screen pays for it and can time out under load: `@react-pdf/renderer` did this, and on the books a cold `/deals` took 25 s and two tests hit the 30-second limit in a full run. | `optimizeDeps.include` in `frontend/vite.config.ts` for a big library, and `e2e/auth.setup.ts` visits every screen the specs open before the tests start. A new screen goes into its `SCREENS` list. |
| **Supabase's direct database host** | It answers on IPv6 only, and Render reaches the internet over IPv4, so a `DATABASE_URL` with the direct host (`db.<project>.supabase.co`) can't connect from Render. | `DATABASE_URL` is the session pooler's address, as `docs/specs/architecture.md` says. |
| **Reads without a common moment** | On Postgres (READ COMMITTED) each query on a plain connection sees its own moment, so a save between two queries of one read shows in one and not the other. SQLite hides it. The dashboard did it (26 Nov 2026), then the accounting routes, whose balances could stop adding up (21 Dec 2026), then the import's preview, a POST (27 Dec 2026). | `db.read()`, and `test_reads_one_moment.py` for every GET route and every route with a body that only reads (see Backend above). |
| **Green here, red on GitHub** | The keyboard race on the CI branch, and the end-to-end failure on `dark-mode`, passed on this machine and failed on the first GitHub run. On `multi-user`, `ruff check` passed here from its cache and failed on CI, which has none (I001 in four test files). | The CI check in [Before asking for a review](#before-asking-for-a-review); `npm run lint` runs ruff with `--no-cache`. |
| **A failed reload throws the screen away** | TanStack Query keeps `data` when a refetch fails and sets `isError`, so a screen that tests `isError` swaps what it shows for the crash panel when coming back to the tab or a Show more fails. The record pages did it (26 Nov 2026, `9ef82f9`), then the Journal, the ledger and the Accounting panel (I1, 22 Dec 2026). | ESLint's `no-restricted-syntax` in `frontend/eslint.config.js` refuses reading `isError`: a screen tests `data === undefined`. A line that truly needs it (one fetch's own result, the health check before its first answer) disables the rule with its reason. |
| **The address written from the last render** | React Router's `setSearchParams` starts from the params of the last render, so a change made before the page redraws drops the one before it: the table's two quick sort clicks, then the Journal's From and To on a busy machine (22 Dec 2026), and a filter followed by a search on five lists. Profit and loss did it twice with `useAddressParams` in place (28 Dec 2026): a step taken from the period drawn (`efdd62c`), then Later's check for the current period made on the drawn page, so Earlier then Later before a redraw lost the Later (I1). The Balance sheet's slider got it right, but its test pressed with `userEvent`, which lets the page redraw between keys, so it passed with the slider stepping from the drawn stop too (I1, 30 Dec 2026). | Every change goes through `useAddressParams` in `ui/address.ts`, which keeps one list of what's been asked; ESLint's `no-restricted-imports` lets only that file import `useSearchParams`. Everything a change is worked out from goes inside its edit, on the address the edit is given, a press's own check whether to change anything included: the hook can't see a value read from the render outside it. A page whose control steps from the address (Profit and loss's Earlier and Later, the Balance sheet's slider) has a test that presses two or more times in one `act` with `fireEvent`, and the review makes sure it fails with the step taken from the drawn value. |
| **Two blockers on one page** | React Router keeps one blocker and uses the last registered, so a second `useBlocker` warns on every navigation and the first stops guarding: billing's skip link (18 Dec 2026), multi-user's I2 (25 Nov 2026, left open) and the address's U1 (22 Dec 2026), each found only by `ui-check`. | `FormDialog` holds its blocker only while open; the e2e fixture fails a test on the warning. A new `useBlocker` must not sit beside an open form's. |
| **A new screen in no walk** | Billing's screens (I7, 18 Dec 2026) and Company settings and the setup screen (I3, 23 Dec 2026) were in none of the end-to-end walks, so a console error, English text or a missing focus ring there passed every check. When the check came, six older screens were missing from the Tab walk and two from the Turkish one, and the Tab walk then found the PDF preview's frame with no ring. | `scripts/check-walks.mjs`, run by `npm run lint`, fails if a screen in `routes.tsx` is missing from the Tab, console or Turkish walk or the warm-up. |
| **Frontend coverage at 42%** | Started from Git Bash (`/c/…`), Node sees the folder as `c:\…`, and v8 counts every file twice, once at 0%, so coverage reads about 42% with every test passing (26 Nov and 22 Dec 2026). | `frontend/vite.config.ts` stops a test run that starts on a lowercase drive letter and says to use a `C:\` path (PowerShell or cmd). |

## Review log

Newest first. Each entry gives the date, the range, the verdict, and what's still open. When an open item is fixed, mark it fixed with the commit. Before asking for a review, search this file and `docs/STATUS.md` for what the change touches: first-look contrast fixed three recorded items and marked none (M1, 30 Dec 2026). When the person reports a CI result for a change, write it in the change's entry here and in `docs/STATUS.md` in the same commit, and change every line in either file that it makes untrue: any "CI not yet run", and a STATUS section's heading and opening lines ("in progress", "paused", "not yet run in one go") once its to-do list says done. The Journal's section still said all three after its list was ticked (M7, 22 Dec 2026). Before this, for billing the result for the fixes reached only STATUS, and for Copilot this entry still said "CI not yet run" after STATUS said CI #36 passed.

### 31 Dec 2026: big ids, and focus when only the query changes

- **Range:** `origin/main..` on `fix/huge-ids-and-query-focus`: the cherry-picks `489c2d4` and `01e07a1` (of `1a24845` and `7cea6ee`, the same trees) and the documents. No change folder: an IMPROVE follow-up, its intent in STATUS. **CI passed on `7cea6ee`** (run 52960900208), the same tree as `01e07a1`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only; about 155k tokens, 57 steps, 4.9 min. **Verdict:** ready to merge, with fixes. No Critical; one Important. `ui-check` against `npm run dev:local` (about 740 s): the Journal's two links by keyboard (to the heading when the entry is off the page or the filter notice goes; to the entry's article and no address change when it's on the page; a Ctrl-click left to the browser), typing and picking in every filter, Profit and loss, Balance sheet, Aged balances, Contacts, Deals and Pipeline, a huge id in the address, both themes and languages on the Journal; no console error, focus never left a control that was still there.

| # | Severity | Where | Finding | How it's fixed |
| --- | --- | --- | --- | --- |
| I1 | Important | `errors.py`, `architecture.md` | The handler knew only SQLite's `OverflowError`. SQLAlchemy's psycopg dialect binds an Integer as `::INTEGER` (`render_bind_cast`, `psycopg.py:261`), so on Postgres a huge id is a `DataError` ("integer out of range") and still a 500; the Decision said Postgres needed no handler, unrun | **Fixed** (`8ff8e46`): a second handler for that `DataError`, and the Decision and the 404 row reworded; tests raise the error psycopg raises, and another `DataError` stays a 500 (failed first). Not run on a real Postgres |
| M1 | Minor | `errors.py` | Another `OverflowError` went to `server_error` from the middleware that sends responses, so a test client no longer re-raised it | **Fixed** (`8ff8e46`): raised again after the check; `test_another_overflow_reaches_the_server_not_just_a_response` failed first |
| M2 | Minor | `journal_page.py`, `ledger.py`, `architecture.md` | A huge `offset` was a 404 "Not found.", though no record is missing | **Fixed** (`8ff8e46`): `le=MAX_ID`, a 422; a test for each route failed first |
| M3 | Minor | `AppLayout.test.tsx` | "Moves nothing when the query stays the same" couldn't fail (the effect's deps don't change) | **Fixed** (`1acaab0`): dropped; the null check of `focusHasFallen`, which no test reached, too |
| M4 | Minor | `AppLayout.tsx` | Where a click doesn't focus a button (Safari, Firefox on macOS), a click that changes only the query now focused the heading and scrolled to it | **Fixed** (`1acaab0`): the query-only move uses `preventScroll`; the test failed first. A try by hand in Safari is left to the person |
| M5 | Minor | `STATUS.md` | The section named the old branch | **Fixed** (this commit) |
| – | Found while fixing | `test_huge_ids.py` | The Journal's query was sent with a `kind` and no `id`, a 422 before its other numbers (`offset`, `before_id`, `entry`) were read, so their cases passed without trying anything | **Fixed** (`8ff8e46`): the Journal's base query holds an `id`; `offset` was then the one that failed |

- **Found by `ui-check`, older than this branch, **fixed** on `fix/older-ui-findings` (2 Jan 2027; see STATUS):** the Journal's From and To date fields can't be typed into (each digit commits through the address, so typing 12 in a month gives 02; Aged balances' Day field keeps what's typed); and once the first Save on an empty New deal form showed only Name's message (reproduced in Chrome: the footer moved when the field's message appeared on its blur).
- **Not checked:** a real Postgres, Safari, a screen reader, and the direct API answer of the 20-digit id in a browser (`ui-check` has no signed-in fetch; the backend tests and the app's 404 screens cover it).

### 31 Dec 2026: the open Minor findings, Accounting

- **Range:** `fbb49d0..20b815a` and the documents, on `fix/minor-accounting`. Planned in [changes/fix-minor-accounting/plan.md](changes/fix-minor-accounting/plan.md). `npm run check` passed on the documents' commit and again after the review's fixes (frontend 964 tests, the rest as below): scripts 36, backend 1,306 tests (99.4% coverage), frontend 963 (63 files), end to end 321 of 321. 
- **Reviewer:** the `reviewer` subagent on `fbb49d0..942d98b`, reading code and documents only; about 233k tokens, 56 steps, 2.9 min. **Verdict:** ready to merge, with fixes. No Critical; two Important, both fixed in the commit after the documents', each with a test that failed first (the focus assertions):

| # | Severity | Where | Finding | How it's fixed |
| --- | --- | --- | --- | --- |
| I1 | Important | `ShowMore.tsx` | With an entry added above the cursor Show more stays with nothing to add; pressed by keyboard, an empty page takes the button away and the focus falls to the page, and a later refetch moves it by itself | When a page adds nothing and the button goes, the last entry shown takes the focus and the pending focus is cleared. The rule for `more` stays (see Decisions in `accounting.md`): one extra press remains. Test in `journal.test.tsx` |
| I2 | Important | `JournalPage.tsx`, `EntryTable.tsx` | "Show every entry" and an off-page "Reverses entry N" on the Journal change only the query, so the focus fell to the page | Both give the focus to the heading (`focusHeadingWhenShown`). Tests in `journal.test.tsx` and `EntryTable.test.tsx` |

- **CI passed on `4fd2e21`**, the branch's last commit before the Minors' fixes (`gh run list`, run 52947917925, 31 Dec 2026). The person merged it as PR #59 (`c62370e`) before the review's Minors were fixed, so those went on `docs/improve-minor-accounting`, from `main` (`df1ae37` and `718aa47` cherry-picked as `b425db1` and `a38c2f4`, the same trees). **CI passed on `718aa47`**, the last commit of the old branch, which holds the same files (run 52951940965); the IMPROVE pass is on the new branch, where **CI passed on `d8e50c9`** (run 52953330391, 31 Dec 2026).

- **What closed:** the Journal's M1, M2, M4, M6, M8, M9, U1 and U2, and the books' M8 (marked in place, with commits). One departs from the intent: it said "more" while the last page comes back full; the code asks while fewer than the newest page's `total` are loaded and the last page wasn't empty, as the unit tests' fake servers page by 5. The review found its cost (I1 below).
- **Isolation guard:** `test_company_isolation.py` took every `*_id` query field for a link to another company's record, so the cursor's `before_id` failed it (`KeyError`); `NOT_LINKS` now names the Journal's and a ledger's `before_id` and the guard's query branch honours it (`09c6233`). The new `entry` filter has its own cross-company test. Only the full backend run showed it; the `-k accounting` subset didn't.
- **Open, left out on purpose:** the Entry column wrapping at 1024 (Journal U3), SQLite id reuse (the books' M2) and the PDF preview's clip (Journal U4).
- **The review's Minors, fixed after it** (`df1ae37`; `npm run check` passed on it: backend 1,309, frontend 966, end to end 321 of 321):

| # | Severity | Where | Finding | How it's fixed |
| --- | --- | --- | --- | --- |
| M1 | Minor | `accounting.md` | The search box "not while typing", what the search reads, and the 422s were off | Reworded to the code (`useSettledSearch`, `date` read too, `entry` and the half cursors in the 422s) |
| M2 | Minor | `testing.md` | `NOT_LINKS` had grown, the new frontend tests and "on another page" were missing or wrong | Reworded |
| M3 | Minor | `test_accounting_journal.py` | No test of a cursor with `account`, dates or `kind` and `id` | `test_a_cursor_pages_the_other_filters_as_well` (it passed at once: the code was right) |
| M4 | Minor | `JournalPage.tsx`, the routes | `?entry=abc` showed the error panel; a number past 2,147,483,647 in `id`, `entry`, `before_id` or `before_line` was a 500 (`OverflowError`, shown by a test that failed first) | The routes take at most `MAX_ID`, a 422; the page says no entries match for a bad entry and asks for nothing. Tests in both route files and `journal.test.tsx`; each failed first |
| M5 | Minor | `EntryTable.tsx` | Ctrl+click on "Reverses entry N" was taken over | A click with Ctrl, Cmd, Shift or Alt is the browser's; `EntryTable.test.tsx` failed first |
| M6 | Minor | `STATUS.md`, `REVIEW.md` | 430 lines for `reports.py` (482), and the Journal M6 row without a commit | Corrected (`942d98b` named) |

### 30 Dec 2026: the open Minor findings' tests and guards

- **Range:** `c927204..a02bf6f`, 11 commits on `fix/minor-tests-guards`. Planned in [changes/fix-minor-tests-guards/plan.md](changes/fix-minor-tests-guards/plan.md). `npm run check` passed on `d7d8159` plus the documents (STATUS). **CI passed on `fb9d98d`**, the branch's last commit with the review's fixes (run 52808522858), merged as PR #57 (`47a4fe3`) before the IMPROVE pass; CI passed on the merge (run 52809164737). The IMPROVE pass is on `docs/improve-minor-tests-guards`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only (it ran no tests); about 233k tokens, 52 steps, 2.6 min.
- **Verdict:** ready to merge, with fixes. No Critical; two Important, both fixed.
- **Fixed before merge** (`16329b9`, and the documents with this entry):

| # | Severity | Where | Finding | How it's fixed |
| --- | --- | --- | --- | --- |
| I1 | Important | `frontend/eslint.config.js` | The PDF patterns needed `billing/` in the import as written, so `../pdf/render` from `billing/documents/` got through | A regex on the import string. A probe in `billing/documents/` linted clean before and fails after |
| I2 | Important | `frontend/eslint.config.js` | The whole `billing/pdf/**` folder was exempt, `PdfPreview.tsx` included: billing M3's own case | Only render, the document, the fonts and render's test are exempt, and the folder's other files are refused `./render`, `./DocumentPdf` and `./fonts`. Probes of `./render` and the library in `PdfPreview.tsx` linted clean before and fail after |
| M6 | Minor | `specs/testing.md` | "A fourth" rule announced twice | Reworded |
| M7 | Minor | `REVIEW.md` | The books' M4 still open for the person in its entry's last line | Marked done |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M1 | Minor | `e2e/keyboard.spec.ts:183` | The setup screen's Tab walk still stops after 6 stops, with no check it reached the end | A seventh control there with no ring passes. `testing.md` now says so |
| M2 | Minor | `e2e/fixtures.ts` | `allowApiNetworkErrors` drops every failed `/api` line, a 403 or 429 included | A stray 403 in a `states.spec.ts`, `team.spec.ts` or `light-unchanged.spec.ts` block that sets it passes. Older than this change |
| M3 | Minor | `frontend/eslint.config.js` | A conditional spread still hides `disabled` | `{...(busy && { disabled: true })}` lints clean |
| M4 | Minor | `test_reads_one_moment.py` | The last-record cases weren't shown to fail | A second query on a plain connection for a record other than id 1 should fail only the `last` case; not tried |
| M5 | Minor | `billing/pdf/fonts.test.ts` | Nothing ties the PDF page's `fontFamily` to `FONT` | `fontFamily: "Instrument Sans"` in `DocumentPdf.tsx` keeps every test green |

- **Not checked by the review:** the commit messages' failing-first runs, the check's results, and that no e2e regex is in three or more specs.

### 30 Dec 2026: first-look contrast

- **Range:** `8426f06..a70291a`, 8 commits on `fix/first-look-contrast`. Planned in [changes/fix-first-look-contrast/plan.md](changes/fix-first-look-contrast/plan.md). `npm run check` passed on `e094723`: backend 1,248 tests, frontend 939, end to end 318 of 318. **CI passed on `a70291a`** (run 52778276518). The person merged it as PR #53 (`9979eff`) before the review; CI passed on the merge (run 52778953073). The review's fixes and the IMPROVE pass are on `fix/first-look-contrast-review`, from `9979eff`. **CI passed on `36732df`**, its last commit (run 52785089886), merged as PR #54 (`b3bc7f6`); CI passed on the merge (run 52785390627).
- **Reviewer:** the `reviewer` subagent, reading code and documents only (about 139k tokens, 29 steps, 1.4 min). `ui-check` had walked the charts before the tooltip rows changed (`234f060`) and wasn't run again.
- **Verdict:** ready to merge (it was merged first). No Critical or Important findings.

| # | Severity | Where | Finding | Outcome |
| --- | --- | --- | --- | --- |
| M1 | Minor | `REVIEW.md`, `STATUS.md` | Items this change fixed were still listed as open | **Fixed**, marked with their commits |
| M2 | Minor | `visual-design.md` | The light-mode sentence left out this change's differences | **Fixed** |
| M3 | Minor | `STATUS.md` | "Not yet pushed", and CI not recorded | **Fixed** |
| M4 | Minor | `crm/dashboard/charts.tsx` | The tooltip's counts were in Instrument Sans (older than the change) | **Fixed** (`8a5aead`, Linux shot `45ea344`); the rows test failed first |

- **Open:** none.

### 30 Dec 2026: Aged balances

- **Range:** `0eadaf3..f5fa47c`, 9 commits on `feat/aged-balances`, from `main` after PR #49. Planned in [changes/feat-aged-balances/plan.md](changes/feat-aged-balances/plan.md). `npm run check` passed on `f6a39c0`: backend 1,247 tests, frontend 933, end to end 313 of 313. **CI passed on `f5fa47c`**, the branch's last commit (`gh run list`, run 52748149879). The person merged it as PR #50 (`ecee007`, its tree `f5fa47c`'s) before the review; CI passed on the merge (run 52748352462). The review's fixes and the IMPROVE pass are on `fix/aged-balances-review`, from `ecee007`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only (about 246k tokens, 52 steps, 2.6 min). `ui-check` had walked the page before the review (two runs; the first one's four findings fixed in `f6a39c0`).
- **Verdict:** ready to merge, with fixes (it was merged first). No Critical; two Important. Each finding was checked before it was fixed: I1 with a backend test, I2 by its ratio, M2 on a bare date input in Chrome, which reports `""` and fires `input` when a part of the day is cleared.
- **Fixed after merge** (`841b74f`, on `fix/aged-balances-review`):

| # | Severity | Where | Finding | Outcome |
| --- | --- | --- | --- | --- |
| I1 | Important | `aged_balances.py:61` | A document paid before its own date (an invoice issued for the 25th and paid on the 18th) was left out, so the totals differed from Receivable or Payable | **Fixed**, as the person chose: kept below zero, paid ahead, in Not yet due, with "Paid ahead" among a row's documents; a bar draws only buckets above zero. The other ways were refusing such payments (billing's rules) or an exception in the spec. The test fails when only amounts above zero are kept (tried) |
| I2 | Important | `styles.css:239` | The dimmed Today button was `ink-muted` on `secondary`, ≈3.4:1 in dark mode, with no contrast test; ConfirmDelete's Cancel while it deletes took the same style | **Fixed:** a button that does nothing loses its fill and keeps a 1px outline, its words `ink-muted` on the surface behind; and now a check (`ee5cbac`) |
| M1 | Minor | `AgedBalancesPage.tsx:104` | Today on today left a later day typed and its message | **Fixed:** Today clears what's typed and is `aria-disabled` only when the field shows today; failed first |
| M2 | Minor | `AgedBalancesPage.tsx:97` | A partly cleared date reset the field to today under the typing | **Fixed:** an empty field asks for nothing and keeps the day; Today brings it back; failed first |
| M3 | Minor | `AgedBalancesPage.tsx:73` | The View buttons sat on a panel without `on-panel` | **Fixed:** `.seg.on-panel`, looked at in both modes |
| M4 | Minor | tests | Nothing guarded the bars' shared scale, the bucket colours, the kept answer while loading, rows closing on a view switch, or the newest bill's spelling | **Fixed:** a test for each, and each fails with its line broken (tried): the e2e bar lengths are 3px off their share at most, 140px without the scale |

- **Not checked:** a screen reader; Postgres; the light-mode baselines' images (the fixes change no screen they show).
- **IMPROVE:** `ee5cbac` makes I2 a check; "Before asking for a review" now asks the author to break each Review Focus item once. See [STATUS](STATUS.md#aged-balances-review-and-the-improve-pass-30-dec-2026).
- **CI on the fixes:** **passed on `cfc6a87`**, `fix/aged-balances-review`'s last commit (run 52756193788), merged as PR #51 (`83b7972`); CI passed on the merge (run 52756369074). The record of it is on `docs/aged-balances-review-ci`.
- **Open:** none from this review.

### 30 Dec 2026: the Balance sheet

- **Range:** `51ee2f8..f58bb26`, 10 commits on `feat/balance-sheet`, from `main` after PR #46. Planned in [changes/feat-balance-sheet/plan.md](changes/feat-balance-sheet/plan.md). `npm run check` passed on `19b347c`: lint, types and gitleaks; scripts 17 of 17; backend 1,228 tests at 99.40%; frontend 902 tests in 60 files at 97.38% of statements; end to end 304 of 304. **CI passed on `f58bb26`**, the branch's last commit (`gh run list`, run 52721355109, 30 Dec 2026). The person merged it as PR #47 (`045dfc7`, its tree `f58bb26`'s) before the review, so the review's fixes and the IMPROVE pass are on `fix/balance-sheet-review`, from `045dfc7`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only (about 221k tokens, 52 steps, 3.7 min). `ui-check` had walked the page before the review, in both themes and both languages, at 1440 and 1024; its three findings were fixed in `19b347c`.
- **Verdict:** ready to merge, with fixes (it was merged first). No Critical; one Important, small and local. The route is scoped to the company and reads in one `db.read()`; the figures, the sign rule and the Journal's Revenue and expenses add up. Each finding was checked against the code; one wasn't so.
- **Fixed after merge** (`57aeaf8`, on `fix/balance-sheet-review`):

| # | Severity | Where | Finding | Outcome |
| --- | --- | --- | --- | --- |
| I1 | Important | `BalanceSheetPage.test.tsx` | No test pressed twice before a redraw: `userEvent` lets the page redraw between keys, so the test passed with the slider stepping from the drawn stop | **Fixed:** Home, Right, Right and End, Page Down, Left, each in one `act` with `fireEvent`; it fails with the step taken from the drawn stop (tried), the old test doesn't |
| M1 | Minor | `sample-data.md:24` | The balance sheet's figures were a run's on 30 Dec, not the tests' date's | **Fixed:** from the `client` fixture: Cash below zero December to April, lowest -$8,903 at the end of February, a loss only at the end of January (-$4,403); two test comments no longer call their figures the sample data's. Now a check (`527c53c`) |
| M2 | Minor | `BalanceSheetPage.test.tsx:176` | Nothing guarded an empty day's axis, which jsdom doesn't draw | **Fixed:** `states.spec.ts` zeroes the first day and expects `$0` to `$100k`; it fails without the empty bar (tried). The unit test's name no longer claims the axis |
| M3 | Minor | `BalanceSheetPage.tsx:49` | The slider takes Alt+Left, the browser's Back | **Not so:** Chrome's own range input, with no script, moves on Alt+Left too (a bare `<input type="range">` went from 5 to 4 under Playwright), so the browser doesn't go Back from a slider whoever handles the key. Playwright's Chrome doesn't run Back from the page body either, so no test can show it |
| M4 | Minor | `BalanceSheetPage.tsx:139` | The difference was rounded to dollars and not in mono: 40 cents read "$0" | **Fixed:** to the cent (`price`), in a `num` span, in both languages ($0.40, $0,40); failed first. `accounting.md`'s Turkish example said "120 $", Ordo writes "$120,00" |
| M5 | Minor | `architecture.md:45` | The layout named neither `balance_sheet.py` nor the Balance sheet's three frontend files (nor Profit and loss's) | **Fixed**, and now a check (`527c53c`) |
| M6 | Minor | `BalanceSheetPage.test.tsx` | No test kept the figures when loading them again fails | **Fixed:** a refetch answered 500 leaves the columns; it fails when an error replaces the sheet (tried) |

- **Not checked:** a screen reader; dragging the thumb in a real browser; whether `keyboard.spec.ts`'s focus-ring walk, which stops after 25 Tab stops, reaches the slider. Looking at that walk found its chart check left without the Balance sheet: fixed on this branch with `CHART_SCREENS` (see STATUS).
- **IMPROVE:** `527c53c` makes M5 and M1 checks; the chart screens' list follows. See [STATUS](STATUS.md#the-balance-sheets-review-and-the-improve-pass-30-dec-2026).
- **CI on the fixes:** **passed on `c0f945f`**, `fix/balance-sheet-review`'s last commit (run 52731496853), merged as PR #48 (`f249b13`); CI passed on the merge (run 52731644308). The record of it, on `docs/balance-sheet-review-ci`: **CI passed on `8774474`** (run 52732202543), merged as PR #49 (`0eadaf3`); CI passed on the merge (run 52732391105).
- **Open:** none from this review. Older than it: the chart's hover box has a light outline in dark mode, as Profit and loss's does. **Fixed** (`44de48e`): it was the highlight under the pointer, not the box.

### 29 Dec 2026: OpenCodeReview on the unpushed stack, and `dev:stop`'s fixes

- **Range:** `4f55ad5..64404ef` (`origin/main` to `fix/open-findings`, with `docs/improve-dashboard-ticks` under it), 18 of its 42 files: the ones `ocr` picks, without tests, documents or images. Fixes on `fix/dev-stop` (`759c68e`..), planned in [changes/fix-dev-stop/plan.md](changes/fix-dev-stop/plan.md). `npm run check` on `865c009`: lint and types (`check:quick`) and gitleaks passed; scripts 12 of 12; backend 1,213 tests at 99.39%; the frontend suite failed on `organizations.test.tsx`'s warm-up (F1), and a second run on `quotes.test.tsx`'s (F1). On `c45b0d3`: frontend 877 tests in 58 files at 97.43% of statements; end to end 301 of 302, `billing.spec.ts:89` failing, alone too (F2). On `2104a0c`: `billing.spec.ts` 4 of 4 alone. **`npm run check` passed in one run on `d67c90a`** (29 Dec 2026, PowerShell, `C:\` path), after Codex's fixes: lint and types, gitleaks, scripts 17 of 17, backend 1,213 tests at 99.39%, frontend 881 tests in 58 files at 97.43% of statements, end to end 302 of 302. After `main` was merged in (`b475cc8`, PR #44): on `b475cc8` lint and types, gitleaks, scripts 17 of 17 and backend 1,213 at 99.39% passed, and the frontend failed on `i18n.test.ts` (F3) and once on `Timeline.test.tsx` (F4); on `eb4f174`, which changed only that test, the frontend's 881 at 97.43% and end to end 302 of 302 passed, after one more frontend run that lost 46 tests in `CopilotPanel` and `ImportPage` to the 5 s limit under load, both files passing alone in 14 s (F4). **CI passed on `3c596c9`**, the branch's last commit (`gh run list`, run 52582102795, 29 Dec 2026), and the person merged it as PR #45 (`d8ef5b9`); CI passed on the merge (run 52582545397). `fix/open-findings` went first, as PR #44 (`14add52`): CI passed on `572ebc5` (run 52564710455) and on the merge (run 52564970784), and on `docs/improve-dashboard-ticks`' `296570a` (run 52564678718) under it. Then `docs/open-findings-ci` (`243d364`, `ec9b6fa`): pushed by the person, **CI passed on `ec9b6fa`** (run 52710213216), merged as PR #46 (`51ee2f8`); CI passed on the merge (run 52710577977).
- **Reviewer:** Alibaba's OpenCodeReview (`ocr` 1.15.5, in the git-excluded `.tools/ocr/`), delegation mode: `ocr` picked the files and the rules, Claude reviewed, and nothing went to another model. Its report: `.tools/ocr/reports/2026-12-29-fix-open-findings.md`.
- **Verdict:** no High; two Medium, both in `scripts/dev-stop.mjs`. Low ones are dropped by `ocr`'s rule; one is noted below.
- **Second review:** Codex, run by the person with [changes/fix-dev-stop/codex-review.md](changes/fix-dev-stop/codex-review.md) on `origin/main...fix/dev-stop` at `1719fb7`, reading only and writing `.tools/reviews/codex-2026-12-29-fix-dev-stop.md`. It ran `test:scripts` (12 of 12), `check:quick`, ten frontend files (144 of 144) and the ledger's tests (10 of 10). Verdict: not ready, three Important and one Minor. Claude checked each against the code: one wasn't so, three were, and all four are closed in `d67c90a`, each test failing first or on a mutation of the code it guards. It found every warm-up has `WARM_UP`.

| # | Codex's severity | Where | Finding | Outcome |
| --- | --- | --- | --- | --- |
| C1 | Important | `DocumentPage.tsx:246` | Deleting a draft with unsaved changes would be stopped by LeaveGuard, leaving the deleted record's page open | **Not so:** the delete leaves through `open`, which sets `leaving` first, so `dirty()` is false and nothing asks. A test keeps it so (`quotes.test.tsx`), and fails when the delete calls `navigate` itself |
| C2 | Important | `crm/testing.tsx:391` | No delete test checks that the list it goes back to is reloaded | **Fixed:** `leaveDeleted` tested in `api.test.ts`, and an organization opened from a cached list, with the app's 5 s `staleTime` (`renderApp`'s new option), is gone from it; both fail without the reload. One page, not six: all six leave through `leaveDeleted` |
| C3 | Important (Minor here: a tool, not the app) | `scripts/dev-stop.test.mjs:70` | A failed stop's exit status 1 isn't tested | **Fixed:** `stopPort` adds a port's stops up and `exitCode` gives 1 on any failure, both tested; tried again with stand-ins |
| C4 | Minor | `scripts/dev-stop.mjs:24` | An 8.3 short path (`MUSTA~1`) doesn't match, so that server isn't stopped | **Kept, tested and written down:** it is left alone, the safe way to be wrong; Node and npm give long paths |

- **After merging `main`:**

| # | Severity | Where | Finding | Outcome |
| --- | --- | --- | --- | --- |
| F3 | Minor | `frontend/src/i18n.test.ts` | With `core.autocrlf` the merge wrote `interface.md` back with CRLF, and `/^(Empty\|Error) states\n/` found no section: 0 messages read. A fresh Windows clone meets it too | **Fixed** (`eb4f174`): the spec is read with LF line ends; failed first |
| F4 | Minor | The frontend suite under load | Four full runs on 29 Dec lost tests to load, every file passing alone: two warm-ups (F1), `Timeline.test.tsx` once at 900 ms, and `CopilotPanel` (18) and `ImportPage` (28) at the 5 s limit, at about twice their time alone | Was open: not this change's; worth a look at the workers (3) and what runs beside the check. **Not reproduced** (30 Dec 2026, on `fix/minor-tests-guards`): 953 of 953 alone (slowest test 1.14 s) and twice beside the backend suite (slowest 1.25 s); nothing changed in those files or the Vitest config since 29 Dec. If it comes back, note what else was running |

- **Next:** the person pushes `fix/dev-stop` again (`78a74b0` was pushed; the merge and `eb4f174` follow), and the pull request's conflict is gone; then CI on its last commit, here and in STATUS.

| # | Severity | Where | Finding | Fix |
| --- | --- | --- | --- | --- |
| M1 | Minor (`ocr`'s Medium) | `scripts/dev-stop.mjs`, `fromHere` | A bare prefix: a server from `Ordo-yedek` or a worktree inside the checkout counted as this checkout's, and `taskkill /T /F` would stop it | **Fixed** (`865c009`): the folder as a whole folder, and the closest worktree owns it; `scripts/dev-stop.test.mjs`, which failed first on the old logic |
| M2 | Minor (`ocr`'s Medium) | `scripts/dev-stop.mjs`, the stops | A `taskkill` that failed still printed "stopped" and exited 0; an `EPERM` from `kill` crashed it | **Fixed** (`865c009`): the reason printed, not counted, exit 1 |
| F1 | Minor (found by the check) | 15 test files' `beforeAll` | The warm-up's first whole-app render outlasted the tests' 900 ms under a full run, and the whole file was skipped (`organizations.test.tsx`, then `quotes.test.tsx`) | **Fixed** (`c45b0d3`): `WARM_UP`, 5 s, for the warm-ups only |
| F2 | Minor (found by the check) | `e2e/billing.spec.ts:89` | Since `leaveDeleted` (`27e449c`) the bill's page stays until the list is drawn, with its Accounting panel's two links to the bill; `toHaveURL(/\/bills/)` matched `/bills/51`, and the check met two links | **Fixed** in the app by `3372cb0` (`fix/open-findings`, merged as PR #44): the page shows Loading from the navigation on, through `useLeaveDeleted`. The test also waits for `/bills` and its heading first (`2104a0c`) |
| L1 | Low | `DocumentPage.tsx:259` | A quote's delete also leaves out `["accounting", "source", "invoice", id]`, an invoice's with the same id; nothing watches it, so it's dropped and loads afresh | Left (intent) |

- **Not checked:** `dev:stop` against an elevated process (its failure is tested with a stand-in); POSIX by hand; `e2e/` isn't Prettier-formatted (27 files, before this change; lint doesn't read it).

### 29 Dec 2026: round money ticks on the dashboard and a ledger

- **Range:** `aa2c077..e2c0702`, 8 commits on `fix/dashboard-ticks` (`1442fa4`..`e2c0702`). Planned in [changes/fix-dashboard-ticks/plan.md](changes/fix-dashboard-ticks/plan.md). `npm run check` passed in one run on `9805855` (29 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,208 tests at 99.39%; frontend 873 tests in 57 files at 97.42% of statements; end to end 302 of 302. **CI passed on `e2c0702`** (`gh run list`, run 52507265088). The person merged it as PR #43 (`4f55ad5`) before the review; CI passed on the merge commit too (run 52507457491). The review, its fixes and the IMPROVE pass are on `docs/improve-dashboard-ticks`, from `4f55ad5`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only (it ran no tests; 131k tokens, 30 steps, 74 s). `ui-check` against `npm run dev:local` had walked the dashboard's three periods and the Cash, Revenue, Receivable and Tax payable ledgers before, both themes and languages at 1440: every tick round, no finding.
- **Verdict:** ready to merge (it was merged first). No Critical or Important findings. All three money axes take their ticks from `moneyTicks`, directly or through `axisTicks`; the moved code reads as before; the changed-answer checks expect ticks the old axes wouldn't give.
- **Fixed after merge** (on `docs/improve-dashboard-ticks`):

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| M1 | Minor | `architecture.md`'s list of `ui/chartParts.tsx` didn't name `moneyTicks` and `axisTicks`, the second time the line was left behind (chart follow-ups' M5) | Both named (`4b89d9f`); then every export by its name, and `ui/architecture.test.ts` fails on one left out (`650424d`), which failed first |
| M2 | Minor | STATUS still said the change waited for a push, and neither file recorded its CI | Both runs and the merge recorded, with this entry |

- **Not checked:** the empty dashboard in the running app (`states.spec.ts` covers its axis); 1280 wide; a screen reader.

### 29 Dec 2026: chart follow-ups and the Linux baseline check

- **Range:** `ae11f91..f117577`, 5 commits on `fix/chart-follow-ups`, from `docs/improve-profit-loss`. Planned in [changes/fix-chart-follow-ups/plan.md](changes/fix-chart-follow-ups/plan.md). Before the review: `npm run check`'s parts on `eef6808` (lint apart, as the Linux shot wasn't in yet), types and gitleaks, backend 1,208 tests at 99.39%, frontend 862 at 97.42%, end to end 298 of 298. **CI passed on `f117577`** (`gh run list`, run 52489150488, 29 Dec 2026).
- **Reviewers:** the `reviewer` subagent, reading code and documents only; each finding was checked by the main agent, I1, I2 and M4 by a test or a scratch run that failed first. `ui-check` against `npm run dev:local`: the dashboard, Profit and loss and the Cash ledger, both themes and both languages at 1440, light English at 1280. Its first minutes had no app (a backend left from an earlier `dev:local` held port 8000, so the new one stopped); it redid those steps. No Tab stop inside a chart, tooltips and a month's click work, every Profit and loss tick round, the earliest period works, no console errors. It saw "February 999-" once, before I1's fix reached the page.
- **Verdict:** ready to merge, with fixes. No Critical. Two Important, both fixed.
- **Fixed after merge** (on `docs/improve-chart-follow-ups`):

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| I1 | Important | At `?period=month&at=1000-01` the period-before column read "February 999-", and in Turkish the page threw (`key()` wrote year 999 as `999-12`) | A period's key and months write the year in four digits, and `monthYear` shows it as a number (`9e1802b`); a page test in both languages failed first |
| I2 | Important | The Linux check read the Windows shots from disk, so the commit bringing a new one was refused, though the Linux set can only be made after it | Only committed Windows shots are checked (`d2f89a0`); a staged new shot failed in a scratch worktree first, and nine cases were run after |
| M1 | Minor | The failure didn't say how to get out when the Linux run leaves a shot as it was | The message names `SAME_ON_LINUX` (`d2f89a0`) |
| M2 | Minor | A shot changed in a merge commit (a conflict settled with a new one) was invisible | `git log --diff-merges=c` (`d2f89a0`); a scratch merge fails |
| M3 | Minor | The Linux trap still said to list the set as open, which the check refuses | Reworded (`d2f89a0`) |
| M4 | Minor | From $1B a $500M step gave `$1,5 Mr` in Turkish | A billion is a unit a tick must be whole in (`3b7fc78`); the new range failed first |
| M5 | Minor | `architecture.md` didn't name `ChartArea`, `testing.md`'s "that file" read as the Linux script, and `chartParts.test.tsx` wasn't listed | All three (`d2f89a0`) |

- **Fixed later**, on `fix/dashboard-ticks` ([its plan](changes/fix-dashboard-ticks/plan.md)):

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| U1 | Minor | The dashboard's revenue chart kept recharts' ticks, which topped out at a half: `$314.4k` (`$314,4 B`), on the sample data too, not only a local database | `axisTicks` in `ui/chartParts.tsx` gives it `moneyTicks`' round ticks (`db1bbd6`), and a ledger's chart too (`09ab4f3`); the end-to-end checks failed first. Five light-mode shots remade on Windows (`32b83a0`) and Linux (`9805855`) |

- **Merged before the review** as PR #40 (`06e7f3b`); CI passed on it (run 52489390657). The fixes were picked onto `docs/improve-chart-follow-ups` from `main`, each with the same tree as before. **CI passed on `89019aa`**, the fixes and the IMPROVE pass (`gh run list`, run 52496537156, 29 Dec 2026).
- **Checks after the fixes:** `npm run check` on `dbae75c` (the same tree as `3b7fc78`) passed in one run (29 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,208 tests at 99.39%; frontend 866 tests in 57 files at 97.42% of statements; end to end 298 of 298 in 12.9 min.
- **Not checked:** a screen reader; Postgres; dark mode and Turkish at 1280.

### 28 Dec 2026: Profit and loss

- **Range:** `5dbf1a7..542089d`, 16 commits on `feat/profit-loss`, from `main` after PR #37 (`5dbf1a7`). Planned in [changes/feat-profit-loss/plan.md](changes/feat-profit-loss/plan.md). `npm run check` on `108552f` (28 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,207 tests at 99.39%; frontend 824 tests in 56 files at 97.41% of statements; end to end 294 of 295, with `billing.spec.ts`'s bill test out of its 30 seconds on the busy machine, which passed alone (4 of 4). No single run passed every suite in one go (see STATUS). **CI passed on `ea1297a`** (`gh run list`, run 52340605398). The person merged it before the review in two PRs: #38 (`0bda1db`, up to `9399fc2`) and #39 (`1e87174`, up to `542089d`); CI passed on `1e87174` too (run 52341481509). The review, its fixes and the IMPROVE pass are on `docs/improve-profit-loss`, from `1e87174`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only (it ran no tests). The main agent checked each finding: I1 and M5 with a test that failed on the old code, M1 and M2 by printing the sample company's months on the tests' date (18 Nov 2026), the rest by reading. `ui-check` had walked the page before the review, in both themes and languages, at 1440 and 1280; it wasn't run again, as no screen changed after `108552f` but the tooltip check and the one-point text.
- **Verdict:** ready to merge, with fixes (it was merged first). No Critical. Two Important, both small and local: Earlier then Later before a redraw dropped the Later (I1), and `interface.md` still gave the page a coming-soon line (I2). The endpoint is scoped to the company and reads in one `db.read()`; the figures, the change rules and the Journal links add up.
- **Fixed before review** (`108552f`, each with an end-to-end check that failed first):

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| U2 | Minor | Revenue's linked amount took a link's 500 in its bold row | The link takes its row's weight |
| U4 | Minor | The focus ring on Later at the current period was dimmed with the whole button | Only the arrow is dimmed |

- **Fixed after merge** (on `docs/improve-profit-loss`):

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| I1 | Important | `ProfitLossPage.tsx`: Later checked the current period on the drawn page, so from the current month Earlier then Later before a redraw left the address at October | The check runs on the period last asked for (`3996e73`); `ProfitLossPage.test.tsx` presses both in one `act`, and failed first |
| I2 | Important | `interface.md`'s empty states gave Profit and loss a coming-soon line it no longer has | Its own empty message, and the coming-soon row for the other two (`64ac386`) |
| L1 | Minor | The Linux `accounting.png` was behind the page | `npm run baselines:linux` from `1e87174`; only it changed, and it matches the Windows one (`9aa183c`) |
| M1 | Minor | `sample-data.md`'s figures were off on the tests' date: January's revenue is $6,555, October's expenses $15,389 | It gives the tests' date's figures, and says they move with today (`64ac386`) |
| M2 | Minor | The rent is a bill every 30 days, so on 18 Nov 2026 October has two ($9,000) and November none, while the spec said every month | The spec and the seed's comment say every 30 days; the seed stays, as its figures are in the end-to-end tests and baselines (`64ac386`) |
| M3 | Minor | `testing.md` said the Journal's query test counts 27 and 87 entries (it's 147 and 207), and "the three" no longer named the Journal, a ledger and the panel | Both fixed (`3996e73`) |
| M5 | Minor | A one-point change of margin read "+1 pts" | A count form, "+1 pt" (`547dd89`); the new test failed first |
| M6 | Minor | A period "so far" holds entries dated after today, and the spec didn't say so | Kept, as the Journal's links on the period's dates do; `accounting.md` says so and `test_accounting_profit_loss.py` pins it (`64ac386`) |
| M7 | Minor | Nothing tested the tooltip's category lines | `profit-loss.spec.ts` checks December's Rent and Raw materials and no Shipping (`9711d49`) |

- **Fixed afterwards** (on `fix/chart-follow-ups`, from `docs/improve-profit-loss`; [changes/fix-chart-follow-ups/](changes/fix-chart-follow-ups/intent.md)), each with a test that failed first:

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| U1 | Important | Tab stopped on every recharts chart's `g.recharts-zIndex-layer_*` groups (6 on Profit and loss, more on the dashboard and a ledger), though each chart is `aria-hidden`. On `main` too | The cause, shown on a bare page: React's portals put focus listeners on recharts' layer groups, and Chrome makes an SVG `<g>` with a focus listener a Tab stop. `ChartArea` (`ui/chartParts.tsx`), the `aria-hidden` box every recharts chart now sits in, gives each layer `tabindex="-1"` as it's drawn (`ab2e9d8`). `keyboard.spec.ts` tabs round the dashboard, Profit and loss and the Cash ledger and failed on all three before |
| U3 | Minor | On a small range recharts' ticks were round only to the half (`$10.5k`) | `moneyTicks` (`profitLoss.ts`): a step of 1, 2 or 5 times a power of ten, `$0` among at most six ticks, each whole in its unit (`eef6808`). `accounting.png` remade on Windows and on Linux; only the chart's plot differs, its axis now `-$10k` to `$30k` |
| M4 | Minor | `?period=year&at=1000` asked the server for `999-01`, so the table showed the error panel | The earliest period starts in January 1000: a year before it in the address is today's period, Earlier there is `aria-disabled` and does nothing, and the table asks for no month before `1000-01` (`fe97c04`) |

- **Checks after the fixes:** `npm run check` on `9711d49`, after the fixes, passed in one run (28 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,208 tests at 99.39%; frontend 826 tests in 56 files at 97.41% of statements; end to end 295 of 295 in 20.6 min. Before it, `profit-loss.spec.ts` alone failed once in the setup step, the sign-in out of time on a cold start (24 s on the next try, where all 9 passed). CI on the review branch's last commit: not yet run (it's pushed at the person's word).
- **Not checked:** a screen reader; Postgres; the empty and error states in the browser (they're in `ProfitLossPage.test.tsx`).

### 28 Dec 2026: busy controls keep their focus

- **Range:** `50c67bf..665fd7f`, 5 commits on `fix/busy-controls`, from `docs/improve-import` (`0977050`). Planned in [changes/fix-busy-controls/plan.md](changes/fix-busy-controls/plan.md). `npm run check` passed in one run on `ce86a1d` (27 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,194 tests at 99.39%; frontend 752 tests in 54 files at 97.55% of statements; end to end 287 of 287 in 12.0 min. **CI passed on `665fd7f`** after the push (as the person reports, 28 Dec 2026). The person merged it as PR #36 (`5fc015d`) before the review, together with `docs/improve-import`'s four commits, as the branch sat on it; the review, its fixes and the IMPROVE pass are on `docs/improve-busy-controls`. CI passed on the merge commit `5fc015d` too (`gh run list`, run 52153707683).
- **Reviewer:** Gemini Helium (medium) through the `gemini` subagent, reading code and documents only (it ran no tests). The main agent checked each finding: it ran ESLint on a probe file for the rule's reach, and read the tests and the code behind the rest. No `ui-check`: the one screen change, the stage select's focus, is checked in Chrome by `deals.spec.ts`.
- **Verdict:** ready to merge, with fixes (it was merged first, as PR #36). No Critical or Important findings. The rule catches a `disabled` on any element or component, a member tag such as `<Foo.Bar disabled>` included, and leaves `<option>` alone; the stage select and Copilot's Confirm and Cancel keep their focus and ignore a press while they work; the tests failed on the old code. A seventh finding, that a member tag might get past the rule, was tested and isn't one.
- **Fixed after merge** (on `docs/improve-busy-controls`, in the documents only, as the code was right):

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| M2 | Minor | `testing.md` said the stage select's unit test changes it by keyboard; it chooses with `selectOptions`, and only `deals.spec.ts` uses the keyboard | It says the select keeps the focus it had when an option is chosen |
| M5 | Minor | `interface.md` and `testing.md` said only a select's placeholder option is left out; the rule leaves out every `<option>` | Both say an `<option>` |
| M6 | Minor | STATUS said all seven `disabled` that are kept are off before they're ever pressed; `ui/fields.tsx` passes on its caller's prop, and Import turns off after a 409 that leaves nothing to add (focus then goes to the Preview heading) | STATUS names the three kinds |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M1 | Minor | `frontend/eslint.config.js` | A `disabled` passed in a spread (`{...rest}`, `{...{ disabled: busy }}`) gets past the rule (the probe file showed it); none does today | Lint can only see an attribute that's written out. `interface.md`, `testing.md` and the Keyboard item say so, and the review checks spreads. **Fixed** on `fix/minor-tests-guards` (`65650bf`) for a spread of a written-out object (`{...{ disabled: busy }}`); a spread of a variable (`{...rest}`) is still out of lint's reach, as `interface.md` says |
| M3 | Minor | `copilot/cards.test.tsx` | The running-state test checks the attribute and that a click does nothing, not Enter or Space, nor that focus stays on the card's heading | Enter and Space on a button call the same `onClick`, so the code is covered; only the test is thinner than the stage select's. **Fixed** on `fix/minor-tests-guards` (`5c0abaf`): Enter and Space too, and focus on the heading once Confirm is pressed |
| M4 | Minor | `billing/documents/DocumentPage.tsx` | The fieldset is `disabled={!editable}`, so if a reload brings a status that's no longer a draft while a field has focus, the focus falls to the page | Only when the document's status changes under the person, from another tab or person, while they're in a field |

- **Checks on the fixes:** documents only, so the code is `665fd7f`'s, where `npm run check` passed (above). `npm run check:quick` on the fixes, and lefthook's lint, types and gitleaks on each commit. Pushed at the person's word; **CI passed on `f495b04`**, the branch's last commit with the IMPROVE pass (`gh run list`, run 52256222143, 28 Dec 2026).
- **Not checked:** a screen reader; Copilot's buttons by keyboard in Chrome.

### 27 Dec 2026: importing records

- **Range:** `a3ffb0c..3bd1b07`, 13 commits on `feat/import`, from `main` after PR #34. Planned in [changes/feat-import/plan.md](changes/feat-import/plan.md). `npm run check` passed in one run on `e3b6788` (27 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,174 tests, 99.38%; frontend 743 tests, 97.53% of statements; end to end 285 of 285 in 11.2 minutes. **CI passed on `3bd1b07`** after the push (as the person reports, 27 Dec 2026). The person merged it as PR #35 (`6fa5376`) before the review; the review, its fixes and the IMPROVE pass are on `docs/improve-import`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only (it ran no tests). `ui-check` through the Playwright MCP server, in local mode, in both languages and themes at 1440 and 1280: the user menu, a pasted table Ordo doesn't know and mapped by hand, previews of each kind, a Data Loader Account header, names already in Ordo, a header with no rows, and the screen by keyboard. It saved nothing, so accepting, the result and Import more were left to the unit and end-to-end tests, and it has no file-upload tool. No console errors apart from Chrome's own lines for handled 422s.
- **Verdict:** ready to merge, with fixes (it was merged first, as PR #35). No Critical findings. Every import query keeps to the importer's company, the model gets only the column names and 20 rows on the person's press, its answer is checked like any mapping, and the commit reads the text again in one write and checks the count.
- **Fixed after merge** (on `docs/improve-import`, `3df70b9`), each with a test that failed first, apart from I9 (new coverage: the code was right), M5, the move in M7, and M1 and M6, in the documents only:

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | A contact with its own email was skipped for a namesake: a row with an email was also matched by its name, so John Smith with another email at Acme was "Already in Ordo" | A row with an email is found by its email only, and remembered by its name too, so a later row with none still matches. `test_a_contact_with_its_own_email_isnt_a_duplicate_of_a_namesake` |
| I2 | Important | An Opportunity export with only `AccountId`, or a Product2 export, settled as organizations (Name and Description are an Account's too), lost its hint, and could be imported as organizations | A header only one Salesforce object's export has names its kind first (`formats._export`); such an export is its own kind, unsettled, with its hint. Two cases in `test_import_parse.py`, and a Product2 file in `import.spec.ts` |
| I3 | Important | A Data Loader file went to the model when another kind was named (`account.csv` as deals), since "settled" was judged for the named kind only | `formats.known`: a Salesforce export, or a file settled for the kind found, is refused whatever kind is named, and the preview's new `known` key keeps the screen from offering it. Five new cases in the plan's refusal test, and the screen's own |
| I4 | Important | Changing Kind of record on a settled file to one it doesn't settle swapped the columns and the preview for the model's offer, and focus fell to the page | The offer is decided once, when the data is read. A test keeps the columns and the select's focus |
| I5 | Important | A read or a plan that answered after the data changed brought back a preview of the old data, with a live Import button | Every request takes the current number and its answer is dropped once the data has changed. A test for each |
| I6 | Important | A value over 128 KB (Python's `csv` limit) or more than 500 columns gave a 500 | The field limit is the text's own, and over 500 columns is a 422 with its message. A test for each; a stray quote now reads the rest as one value, which the preview shows |
| I7 | Important | The preview ran its two or three queries on a plain connection, so on Postgres they could see different moments | It reads in `db.read()`. `test_the_preview_reads_on_one_read_transaction` |
| I8, U1 | Important | Read the data and Import were disabled while busy, so a refusal or a 409 left focus on the page (`ui-check` saw it for Read the data in Chrome) | Never disabled while busy: `aria-disabled`, presses ignored, focus kept, as Save does; after a 409 focus goes to Preview, since the count may turn the button off. Tests press each by keyboard; `import.spec.ts` checks Read the data in Chrome, where `ui-check` saw it fail |
| I9 | Important | No test failed if the contacts' name query lost its company filter | Lale has a contact with no email and no organization, and Ayşe's namesake is still added. With the filter removed the test fails |
| M1 | Minor | The intent let the model propose a stage Ordo doesn't know, but a known file never goes to it | Kept that rule, and wrote it as a decision in `import.md` |
| M2 | Minor | Import could be pressed while a new preview was out, or after one failed, committing the new mapping with the old count; and a change to the box while importing hid the result | Import ignores a press while a preview is out, a failed change goes back to the mapping before, and the result keeps its kind. Tests for each |
| M3 | Minor | Import more kept the kind | It clears it. The accepting test checks it |
| M4, U4 | Minor | The counts and line numbers weren't in JetBrains Mono, and the lines weren't right-aligned | `WithNumbers` puts a sentence's numbers in mono; the line column is right-aligned. Tests check the classes |
| M5 | Minor | Three of the mapping's messages were f-strings, in no catalog | Fixed text, in `cases.json` and `tr.json` (no test failed first: the message test can't see an f-string) |
| M6 | Minor | `testing.md` said the Linux set was remade for the import, and products had an earlier-in-file duplicate test | Both sentences say what happened |
| M7 | Minor | `ImportParts.tsx` was 515 lines | The preview's table is in `PreviewTable.tsx` (187); `ImportParts.tsx` is 385 |
| U3 | Minor | A "Show" filter with no row left a bare header | "No rows like this." A test |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| U2 | Minor | Columns | Mapping a money column by hand keeps the amounts at `1,234.56`, so `1.234,56` gives "Enter an amount of $0 or more" until the person changes the style | The guess runs only on the fixed rules' columns (`import.md`, The guesses). Left: the person can see and change the style beside the columns |

- **Checks on the fixes:** `npm run check` passed in one run on `3df70b9`, with the IMPROVE pass's guard and documents not yet committed (27 Dec 2026, PowerShell, `C:\` path, 20:12 to 20:30): lint, types and gitleaks; backend 1,194 tests at 99.39%; frontend 751 tests in 54 files at 97.54% of statements; end to end 286 of 286 in 13.0 min. The three runs before it failed on timing alone, each test passing again by itself (see the IMPROVE pass in STATUS). Pushed at the person's word; **CI passed on `0977050`**, the branch's last commit with the IMPROVE pass (as the person reports, 28 Dec 2026). `docs/improve-import` reached `main` through PR #36 (`5fc015d`).
- **Not checked:** a screen reader; the native file picker; a real model; Postgres, for I7 (the test watches the connection).

### 27 Dec 2026: where focus goes after a delete

- **Range:** `5a36797..04ca116`, 4 commits on `fix/confirm-delete-focus`, from `docs/improve-companies`. Planned in [changes/fix-confirm-delete-focus/plan.md](changes/fix-confirm-delete-focus/plan.md). `npm run check` passed in one run on `44511e9` (27 Dec 2026): lint, types and gitleaks; backend 966 tests, 99.23%; frontend 713 tests, 97.38% of statements; end to end 272 of 272 in 10.8 minutes. **CI passed on `04ca116`** after the push (as the person reports, 27 Dec 2026).
- **Reviewer:** the `reviewer` subagent, reading code and documents only (it ran no tests). `ui-check` through the Playwright MCP server, in local mode at 1440, deleting by keyboard:
  - tables: Products and Bills in light and dark, Products in dark Turkish, and Contacts' Cancel;
  - record pages: a contact, a product and an organization;
  - a deal's timeline, in light English and dark Turkish;
  - Company settings' members.

  Focus went where the spec says in each, apart from U1. Three whole-page reloads it saw came from Vite, while test files were being edited.
- **Verdict:** ready to merge, with fixes. No Critical findings. All 14 callers pass `focusAfterDelete` and none moves focus on its own. `focusWhenReady` always ends and never focuses a row that has gone.
- **Fixed before merge** (`df727fe`), each with a test that failed first:

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | `CompanySettingsPage.tsx` worked out the next member on every render. A members list drawn before the dialog closed no longer held the removed member, so focus went to the first member's Remove | The target is worked out when Remove is pressed and kept with the member. Two tests in `company.test.tsx`, with three other members and a late company answer: removing the middle one focused Sam's Remove, not Zed's |
| I2 | Important | Esc or Cancel while "Deleting…" closed the dialog. `focusAfterDelete` was then never used, so focus fell to the page when the row went | The dialog stays open while a delete is in progress (`interface.md`). A test in `ConfirmDelete.test.tsx` presses Esc and Cancel during a slow delete; on the old code Esc closed it. Removing the guard makes it fail |
| M1 | Minor | `interface.md` said focus waits for the deleted row on every kind of screen; the timeline doesn't wait | The sentence names tables and the members list |
| U1 | Important | Cancel or Esc in a table's delete dialog left focus on the page (Products and Bills). The dialog could open before the row's menu had given focus back to its "⋯", and took the menu item as the button that opened it. Older than this change | A row's Delete opens its dialog from the menu's `onCloseAutoFocus` (`DataTable.tsx`). A test in `DataTable.test.tsx` checks focus is on "⋯" when the delete is asked for; on the old code it was on the page. A script outside the repo, against the running app, found the page focused on 27 of 28 keyboard tries before the fix (none of 4 with the mouse) and "⋯" on every try after. `keyboard.spec.ts` presses Esc and Cancel on both lists in a real browser, though it passed on the old code too, as that race went the other way there |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| U2 | Important | The six record pages | After a delete, the page still shown asks for the record again, and its timeline too (`GET /deals/101` and `GET /activities?deal_id=101` after `DELETE /deals/101` in the fake server's log). The record's 404 shows as Chrome's own console line, against `interface.md`'s "not refetching a record it has just deleted" | Older than this change, and not about focus. Left for a change of its own. **Fixed** on `fix/open-findings` (`27e449c`, and `3372cb0` for the page left showing the deleted record): `useLeaveDeleted` in `api.ts`; each record page's delete test counts the requests after the `DELETE` |

- **Checks on the fixes:** `npm run check` passed on `df727fe` (27 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 966 tests at 99.23%; frontend 717 tests in 52 files at 97.38% of statements; end to end 276 of 276 in 20.7 min. The run before it failed one test, `billing.spec.ts`'s quote, as a page load passed 30 s on a busy machine (22 min for the run, with `npm run dev:local` still going); the file passed 4 of 4 alone. **CI passed on `a2f2718`** (as the person reports, 27 Dec 2026). The IMPROVE pass, on `docs/improve-confirm-delete-focus` (Edit opens after the row's menu too, `b889f8d`): `npm run check` passed in one run on `e175f2c`, and **CI passed on `820ddcf`** (as the person reports, 27 Dec 2026); merged as PR #34.
- **Not checked:** a screen reader; 1280 wide; deleting a table's only row in `ui-check` (the unit test covers the search box).

### 23 Dec 2026: companies

- **Range:** `68a3272..a440dbf`, 14 commits on `feat/companies`. Planned in [changes/feat-companies/plan.md](changes/feat-companies/plan.md). `npm run check` passed in one run on `2c6f7d1` (23 Dec 2026): lint, types and gitleaks; backend 966 tests, 99.23%; frontend 697 tests, 97.2% of statements; end to end 248 of 248 in 9.9 minutes. **CI passed on `a440dbf`** after the push (as the person reports, 23 Dec 2026). The person merged it as PR #29 (`b1d9822`) before the review; the review and its fixes are on `docs/improve-companies`. On the fixes and the IMPROVE pass, `npm run check` passed in one run on `550b4a6` (backend 966, 99.23%; frontend 700, 97.19%; end to end 272 of 272 in 14.1 minutes); they are pushed, and **CI passed on `5a36797`** (as the person reports, 27 Dec 2026).
- **Reviewer:** the `reviewer` subagent, reading code and documents only, on `68a3272..a440dbf` (it ran no tests). `ui-check` through the Playwright MCP server, in local mode after `npm run seed:local` (the local file was from before companies), at 1440 and 1280: the setup screen as Lale (dark Turkish, light English), her company made, her empty lists, search and another company's addresses; Company settings as Ayşe and as Lale (light and dark, English and Turkish), Edit, Add member and Remove (cancelled), a 90-character name in the top bar with and without the Copilot panel, the account menu by keyboard. No console errors apart from Chrome's own lines for handled 401, 404 and 409 answers.
- **Verdict:** ready to merge, with fixes (it was merged first, as PR #29). No Critical findings. Every query on a record table keeps to the request's company, links to another company's record are answered as a missing one, `company_id` is in no response, the company comes only from the membership, `0005` and the one-company reset keep other companies' rows, the frozen checks lose none of their strength, and the isolation tests would fail if a filter went.
- **Fixed after merge** (on `docs/improve-companies`, `59e96c2`); I1, I2 and U1 each with a test that failed first, I3 as new coverage:

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | `ui/AuthGate.tsx` dropped the cache only on a 403, so when `GET /company` answered `null` first, a removed member who then set up or joined a company saw the old one's deals | The gate drops what it loaded whenever the company becomes `null` or a different one, and screens still open load again. Two tests in `company.test.tsx` ("Alpha order" was still on screen) |
| I2 | Important | Focus fell to the page after a member was removed, since the row's Remove went with it | Focus goes to the next member's Remove, the one before it, or the Members heading. A test in `company.test.tsx`, and a keyboard walk in `keyboard.spec.ts` |
| I3 | Important | Company settings, its three dialogs and the setup screen were in no Tab, console, dark or Turkish walk | Added to each walk; the IMPROVE pass made it a check (`ceebcd3`) |
| U1 | Important | At 1280 with the Copilot panel open, a long email ran into the Website column | Email and website wrap anywhere. `companies.spec.ts` compares their boxes (the email ended at 852px, past the website's 655px) |
| U4 | Minor | The profile's order differed from the spec's (Address last) | The spec says Address comes last, across the panel |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M1 | Minor | `companies.py`, `current_company` | Every request takes the one write lock to look up the membership, reads included | Reads of every company queue behind a long write. Reasoned only; the plan accepted it |
| M2 | Minor | `test_company_isolation.py`, `bodies()` | No test that two companies can share a bill's supplier and number | The bill's per-company check could lose its filter unseen. **Fixed** on `fix/minor-tests-guards` (`4666388`) |
| M3 | Minor | `e2e/fixtures.ts` | Every 403 is accepted by the console check in every test | An unexpected `no_company` or `read_only` isn't flagged (as Copilot's 429, 502 and 503 are: Copilot's open M9) **Fixed** on `fix/minor-tests-guards` (`b622069`): a 403 counts only in a test that lists it in `expectedApiErrors`; none does today |
| M4 | Minor | `test_company_isolation.py` writes | The 404 on another company's record is tested as Lale only | Reverse direction untested for writes. **Fixed** on `fix/minor-tests-guards` (`4666388`) |
| M5 | Minor | `README.md` | Its `npm run seed` paragraph describes the old reset | The plan left it to the person |
| U2 | Minor | Dashboard, Sales funnel | For a company with no deals the empty line sits on the Proposal band, and Negotiation and Won run wider than theirs | Older than this change; a new company is the first place it shows |
| U3 | Minor | Setup screen | Create company with no name shows the field's message but no "1 field needs fixing" line, as the dialogs do | The sign-in screen may share it |
| U5 | Minor | Company settings | The title sits about 5px higher than on other pages, for the name under it | Cosmetic |
| U6 | Minor | Top bar at 1280 with the Copilot panel open | The company's name keeps its 240px and the search box shrinks (to about 180px with a 90-character name) | Nothing is pushed out of place; the spec sets no minimum for the box |
| U7 | Minor | Discard dialog, Turkish | "Sil ve kapat" ("Delete and close") where English says "Discard" | Older than this change. **Settled** (29 Dec 2026): the person keeps "Sil ve kapat", as it says the button drops the changes and closes the form; `languages.md`'s glossary and Decisions say so |

- **Not checked:** `0005` and the one-company reset on a real Postgres (the plan's by-hand step); actually removing a member in `ui-check` (the unit and end-to-end tests do), Sam claiming his membership by signing in, and the setup screen in light Turkish, dark English and at 1280.

### 22 Dec 2026: one hook for the address

- **Range:** `61002ea..5eb1304`, 4 commits on `fix/address-params`. Planned in [changes/fix-address-params/plan.md](changes/fix-address-params/plan.md). `npm run check` passed in one run on `f27bb45` (22 Dec 2026): lint, types and gitleaks; backend 733 tests, 99.04%; frontend 656 tests, 97.11% of statements; end to end 245 of 245 in 14.2 minutes. **CI passed on `5eb1304`** after the push (as the person reports, 22 Dec 2026). The person merged it as PR #25 (`c6cb974`) before the review; the review and its fixes are on `docs/improve-address`. On the fixes, `npm run check` passed in one run on `0c4587f` (backend 733, 99.04%; frontend 659, 97.11%; end to end 245 of 245 in 12.0 minutes); they are pushed, and **CI passed on `1a18935`** (as the person reports, 22 Dec 2026). The IMPROVE pass (U1's fix and the e2e check, on `docs/improve-address-pass`): `npm run check` passed in one run on `ae325af`, and **CI passed on `2225dc5`** (as the person reports, 22 Dec 2026); merged as PR #27.
- **Reviewer:** the `reviewer` subagent, reading code and documents only, on `61002ea..5eb1304`. `ui-check` through the Playwright MCP server, in local mode, at 1440: Contacts, Products, Bills, Quotes, Invoices, the Journal and the Dashboard, filter then search and search then filter, with sort, reload, Back and links to records and between pages; Turkish on Products and Contacts, dark on Contacts. Every page kept its filter, search and sort in the address together and the rows matched; a change after Back started from the address; no console error.
- **Verdict:** ready to merge. No Critical or Important findings.
- **Fixed after merge** (on `docs/improve-address`, `0c4587f`), with a test that failed first:

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| M1 | Minor | `ui/address.ts` brought its list up to date only when the next change was made. Two quick changes both drawn stayed listed, so a link to the first one's query found it and the next change started from the second: Paid and Search, a link to `?show=paid`, then a sort gave `show=paid&q=rent&sort=amount` | A layout effect brings the list up to date as each location is drawn, once per location; the call in `change` is gone, so a change from an older render can't reset the list either. A test in `address.test.tsx` (it failed with `q=rent` back) |
| M2 | Minor | The list outlives each test, so a test could start from another's leftovers | Fixed by M1: a drawn change is dropped at once, so only a change not drawn yet when a test ends could be left, and `act()` draws them all |
| M3 | Minor | No test for Back by history or for Strict Mode | Two tests in `address.test.tsx`; they pass with and without the M1 fix, as the reviewer reasoned |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M3 | Minor | `address.test.tsx` | Still no test for a render that draws only the first of two queued changes: React draws two changes made in one act together | Reasoned only. **Skipped**, the person's choice (30 Dec 2026): React draws two changes made in one act together, so no test can make it draw only the first |
| M4 | Minor | `frontend/eslint.config.js` | The rule refuses only the named import of `useSearchParams`; `import * as R from "react-router"` and `R.useSearchParams()` pass | None today (grep) **Not so** (30 Dec 2026, on `fix/minor-tests-guards`): ESLint's `importNames` refuses `import * as R from "react-router"` itself, as importing every name; a probe file showed it |
| U1 | Minor | `ui/FormDialog.tsx`, outside this change | "A router only supports one blocker at a time" in the console on Back from a contact or an organization to its list | **Fixed in the IMPROVE pass** on `docs/improve-address-pass`: older than this change (multi-user's I2), and worse than a warning, as an open form with changes could be left without asking. See [the pass](STATUS.md#improve-pass-after-the-address-hook-22-dec-2026) |
- **Not checked by `ui-check`:** two changes with no render between them (Playwright's calls run one at a time; the unit tests cover it), Forward, Deals, Organizations, Pipeline and Activities' filters and sorts, Show more on the Journal (27 entries in the sample data), and 1280 wide.

### 22 Dec 2026: the Journal, the ledger and the Accounting panel

- **Range:** `dbd64ec..2a25b1d`, 16 commits on `feat/journal`, then the fixes in `817aa96` and the commit that holds this entry. Planned in [changes/feat-journal/plan.md](changes/feat-journal/plan.md). `npm run check` passed in one run on `d2a9c72` (22 Dec 2026): lint, types and gitleaks; backend 733 tests, 99.04%; frontend 643 tests, 97.11% of statements; end to end 245 of 245 in 13.8 minutes. **CI passed on `23981e1`** after the push (as the person reports, 22 Dec 2026). On the fixes, `npm run check` passed in one run on `070d227` (backend 733, 99.04%; frontend 649, 97.12%; end to end 245 of 245 in 13.6 minutes); they are pushed, and **CI passed on `7c28ff4`** (as the person reports, 22 Dec 2026).
- **Reviewer:** the `reviewer` subagent, reading code and documents only, on `dbd64ec..2a25b1d`. `ui-check` through the Playwright MCP server, in local mode: the Journal (filters, address, search, empty state), the Cash and Receivable ledgers, the Accounting panel on paid, sent and draft invoices and on paid and unpaid bills, and the other three pages, in light and dark, English and Turkish, at 1440, 1280 and 1024. It found nothing Critical or Important, and no console error after signing in.
- **Verdict:** ready to merge, with fixes. No Critical findings.
- **Fixed before merge** (`817aa96`), each with a test that failed first:

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | `JournalPage`, `LedgerPage` and `AccountingPanel` tested `isError`, so a failed refetch (coming back to the tab) or a failed Show more replaced what they showed with the crash panel (`interface.md` Error states) | They test `data === undefined`, as every screen does; a failed Show more shows a toast and keeps the button. Tests in `journal.test.tsx`, `ledger.test.tsx` and `panel.test.tsx` (five, each failed with the crash panel on screen or no toast) |
| I2 | Important | A To before the From made the server answer 422, shown as "Something went wrong on this page."; typing a year digit by digit sent one for each step | The page marks the To invalid with "Choose a date on or after the From date", says no entries match and asks for nothing; `min` and `max` on the dates. A test in `journal.test.tsx` (it failed: no message, and a request with both dates) |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M1 | Minor | `accounting/api.ts`, `JournalPage.tsx` | Offset paging with two pages loaded can show an entry twice after a refetch | A teammate adds an entry while two pages are shown; a duplicate-key warning. **Fixed** on `fix/minor-accounting` (`e9e21c5`, `6cda281`): a page asks for the entries after the last one shown (`before_date`, `before_id`; a ledger's also `before_line`), and a test adds an entry between two pages |
| M2 | Minor | `JournalPage.tsx`, `useSettledSearch` | The search box doesn't follow the address | From `?q=allied`, the Journal link in the row doesn't clear the search. **Fixed** on `fix/minor-accounting` (`c7b2cb2`): the box follows the address when something else changes it; a test types and checks the box isn't overwritten |
| M3 | Minor | `reports.py`, `_month_name` | A ledger with `on` before the year 1000 is a 500 | `.../cash/ledger?on=0999-05-01`; the page can't send it. **Fixed** on `fix/open-findings` (`51400fa`): a 422, and the months in four digits |
| M4 | Minor | `accounting/api.ts`, `useSourceEntries` | The panel stops at 100 entries with no note | An invoice paid and unpaid over 50 times. **Fixed** on `fix/minor-accounting` (`6e4b724`): past 100 entries the panel shows "Showing 100 of 130" and a Show more |
| M5 | Minor | `words.ts`, `words.test.ts` | Nothing ties the frontend's `ACCOUNTS` to the backend's | A new backend account is missing from the filter. **Fixed** on `fix/minor-tests-guards` (`2de4096`): `words.test.ts` reads `journal.py`'s list |
| M6 | Minor | `languages.md` | The glossary lacks Ledger, Balance, Running balance, Reversing, Payment, Entry | Plan Review Focus 7. **Fixed** on `fix/minor-accounting` (`942d98b`): the six words are in the glossary, as `tr.json` has them |
| M7 | Minor | `e2e/light-unchanged.spec.ts` | A "21 Dec 2026" date where the work is 22 Dec | – (STATUS's stale lines were fixed with this entry) **Not so** (30 Dec 2026): the shots it dates were made in `fcaaf65`, on 21 Dec 2026 |
| M8 | Minor | `reports.py` | 430 lines, past the 400-line guide | –. **Fixed** on `fix/minor-accounting` (`05049d0`): `reports.py` is 154 lines, with `journal_page.py` and `ledger.py` beside it |
| M9 | Minor | `EntryTable.tsx` | "Reverses entry N" can point at an entry not on screen | The original on the next page, or filtered out. **Fixed** on `fix/minor-accounting` (`dbfa091`): the link opens the Journal on `?entry=<id>` when the entry isn't on the page |
| U1 | Minor | Ledger chart, `ui/chartParts.tsx` | The lowest Y label ("-$12k", "-$12 B" in Turkish) and the first month nearly touch, 2 to 3 px apart, at every width | `ui-check-ledger-cash-*.png` in `.playwright-mcp/`; the axes are the dashboard's, so likely older than this branch. **Fixed** on `fix/minor-accounting` (`d9d0bbb`): it was real (the boxes overlapped by 2.4 px); the ledger's x axis has a 14 px tick margin, and an end-to-end check wants 8 px or more |
| U2 | Minor | `ShowMore.tsx` | "Showing 8 of 8" is in Instrument Sans, not JetBrains Mono | The brand says counts are in mono; `accounting.md` doesn't say. **Fixed** on `fix/minor-accounting` (`f7dcf0a`): the count has the `num` class, and `accounting.md` says so |
| U3 | Minor | Ledger table under 1280 | The Entry column wraps a document number at 1024 | Below the spec's 1280 floor |
| U4 | Minor | Invoice page, outside this branch | The PDF preview was clipped on the right in light mode on two invoices, and fit in dark | Billing's preview, in the browser's PDF viewer |

- **Not checked by `ui-check`:** Show more in the running app (the sample data has 27 entries and 11 ledger lines at most; the unit and end-to-end tests cover it), the date pickers by hand, and screen-reader output.

### 21 Dec 2026: IMPROVE pass after the books, and the reads-from-one-moment guard

- **Range:** `eb62d51..` the commit that holds this entry, on `docs/improve-books`, from `main` after PR #19 (the books, merged by the person). No change folder: the [IMPROVE.md](IMPROVE.md) pass, and one code change the person approved: `test_reads_one_moment.py`, and the routes it found moved into `db.read()`. **CI passed on `c9e7167`**, the branch's last commit before this entry's own commit, after the push (as the person reports, 21 Dec 2026).
- **Reviewer:** the `reviewer` subagent, reading code and documents only, on `eb62d51..cb48356`, then a scoped re-review of `cb48356..ae5200f`, which found the fixes addressed and no false positive on any current GET route. `npm run check` passed on `ae5200f`: backend 709 tests, 99.04%; frontend 592, 96.93%; end to end 231 of 231 in 10.6 minutes.
- **Verdict:** ready to merge, with fixes. No Critical findings. One Important (I1), small and local, now fixed.
- **Fixed before merge:**

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | `/api/search` ran three queries on a plain connection, and the guard called it with an empty `q`, which returns before any query, so it passed unchecked | `search` reads in `db.read()`; the guard calls it with `q=a` (it failed first: `ran [3] queries`); REVIEW.md, `testing.md` and `architecture.md` say a route whose queries depend on a query string goes into `QUERIES`; each `QUERIES` entry must name a real route |
| M1 | Minor | The guard counted per connection, so a read split over two plain connections, or one in `db.read()` and one plain, passed | A route's queries, any `db.write()` left out, must all be on one `db.read()` connection when there are two or more. Checked by hand: with `read_organization`'s first query moved to a plain connection, its case failed; the change was then undone |
| M5 | Minor | Nothing showed a `QUERIES` route ran any query, so an entry that stopped one running (a `q` that folds to empty) would pass it unchecked again | Each `QUERIES` route must run at least one query; `r` in the check renamed, as it hid the response |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M2 | Minor | `test_reads_one_moment.py` | The route count is only asserted to be over 20 (there are 27) | Routes could drop out of the schema with the test green. **Fixed** on `fix/minor-tests-guards` (`4666388`): `EXPECTED_GET_ROUTES`, 34 today |
| M3 | Minor | `test_reads_one_moment.py` | Every route is called for id 1 only | A `_get` that runs an extra query only for some records isn't seen. **Fixed** on `fix/minor-tests-guards` (`4666388`): a record's route is also read for the seed's last record of its kind |

### 21 Dec 2026: the books (double-entry journal) and the Accounting pages

- **Range:** `9c82c94..c305974`, plus the commit that holds this entry, on `factory-issues`. Planned in [changes/factory-issues/plan.md](changes/factory-issues/plan.md). `npm run check` passed on `c305974` (21 Dec 2026): lint, types and gitleaks; backend 681 tests, 99.04%; frontend 592 tests, 96.93% of statements; end to end 231 of 231 in 14.1 minutes, the first full run that passed. `light-unchanged.spec.ts` passed in that run and again alone (29 of 29), so the dialog-delete baseline's noise (M7) didn't show. It passed again on `0e43385`, the branch's last commit, with nothing else running: backend 681, frontend 592, end to end 231 of 231 in 15.9 minutes. **CI passed on `0e43385`** after the push (as the person reports, 21 Dec 2026).
- **Reviewer:** the `reviewer` subagent, and `ui-check` through the Playwright MCP server, which found nothing: the Turkish link row fits at 1440, 1280, 1024 and 768 in light and dark, with Copilot open too; the keyboard path and the focus on the heading work; no console errors.
- **Verdict:** ready to merge, with fixes. No Critical findings.
- **Fixed before merge**, each with a test that failed first except where it says:

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | No clean full run: the dev server compiles a route on its first request, a cold `/deals` took 25 s, and two tests hit the 30-second limit | `auth.setup.ts` visits every screen the specs open before saving the session, with its own time limit for that step; no other timeout was raised (`c305974`). The full run then passed, 231 of 231 (no new test: the run is the check) |
| I2 | Important | The three accounting routes read on a plain connection, so on Postgres the 16 balance queries each saw their own moment and a payment between two of them could show debits that don't equal credits | All three read in `db.read()` (`0f2205f`); `test_every_accounting_read_runs_in_one_read_transaction` for each route (it failed with no read transaction opened before the fix) |
| M1 | Minor | Nothing tested that a deleted invoice's entries say `exists: false`; the live-invoice test could pass by luck, as an invoice and a bill can share an id | `test_a_deleted_invoices_entries_say_it_is_gone`, and the live test now uses an invoice whose id no bill has (`0f2205f`). The code was right, so they passed at once; with `exists` always true the first fails, and with the invoice lookup pointed at the bills table the second does |
| M5 | Minor | Nothing guarded that only `db._write_all` updates or deletes the books | `test_books_append_only.py` scans `ordo/**/*.py` for `update(`, `delete(` and SQL text on the journal tables (`58d185e`); it failed with one such line added, which was then removed |

- **Also, in the same commits:** the Cash test's date is conftest's `TODAY`; `accounting.md` says each route reads in one read transaction and records that SQLite can reuse a deleted id; `testing.md` describes the warm-up, lists `states.spec.ts` among the walks that open the Accounting pages, and says item 14's books half is held by the frozen checks and its pages half by `accounting.spec.ts`; STATUS says what to do at the first deploy.
- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M2 | Minor | SQLite only (local mode, tests) | A deleted record's id can be given to a new record, so an old entry's `exists` turns true for another record | Recorded in `accounting.md` Decisions, not changed; Postgres sequences never reuse an id |
| M3 | Minor | `keyboard.spec.ts` | The Tab walk's 25-stop window is one stop shorter, because of the new sidebar item | A control near the end of a page may fall outside the window. **Fixed** on `fix/minor-tests-guards` (`b622069`): the walk goes to the end of each page, at most 200 stops |
| M4 | Minor | The first deploy to Render | The old instance can still change invoices or bills while the new one opens the books, and those changes would have no entries | For the person at [IMPROVE.md](IMPROVE.md) time: change no invoice or bill during the deploy, and run the frozen checks' queries on the real data afterwards, now one command, `npm run books:check`, which reads only (29 Dec 2026, `953a3a2`) (STATUS) **Done** by the person (as they report, 30 Dec 2026) |
| M6 | Minor | The Turkish link row | Might overflow on a narrow screen | Settled: `ui-check` saw it fit at 1280, 1024 and 768 |
| M7 | Minor | `light-unchanged.spec.ts` | The dialog-delete baseline has 44 pixels of render noise baked in | Passed in the full run and again alone |
| M8 | Minor | Tidy-ups | The `first` and `another_category` helpers are copied between test files; `reports.py` uses `str()` on the dates and `.in_(dict)`; the e2e specs repeat some regexes; `pages.test.tsx` uses `querySelector` | –. Test half **fixed** on `fix/minor-tests-guards` (`d7d8159`): `test_journal.py` takes the helpers from the frozen `test_books_checks.py`, and `pages.test.tsx` queries by role; no e2e regex is in three or more specs. Open: `reports.py`'s `str()` dates and `.in_(dict)`, for the Accounting branch. **Fixed** on `fix/minor-accounting` (`05049d0`): `.in_` takes lists; the `str()` calls stay, as `ty` types the validated query fields as optional |

- **Open for the person:** M4 at the deploy, **done** (as the person reports, 30 Dec 2026). The branch was pushed on 21 Dec 2026 and CI passed on `0e43385`.

### 20 Dec 2026: STATUS after Copilot's merge

- **Range:** `5821494..fd05737`, 1 commit on `docs/status-merged` (one line of `docs/STATUS.md`: PR #15 merged, CI #36 passed on `5821494`), merged into `main` as PR #16 (`c5a50c9`) before this review, so the fixes and the [IMPROVE.md](IMPROVE.md) pass are follow-up commits on `docs/improve-status-merged`, from `main`. No change folder: a documents-only follow-up to Ordo Copilot. CI passed on `1b976bc`, the last commit of `docs/improve-status-merged`, and on `c5a50c9`; that branch was merged as PR #17, and CI #40 passed on its merge commit `e7b1281` (as the person reports, 20 Dec 2026).
- **Reviewer:** the `reviewer` subagent, reading documents and git only. No tests needed for a documents change; `npm run check` ran after the fixes.
- **Verdict:** ready to merge. No Critical or Important findings. The hashes the line names (`5821494`, `0455f70`) exist and match the history.
- **Fixed after merge**, on `docs/improve-status-merged`:

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| M1 | Minor | The Copilot entry below still said "CI not yet run: the person pushes the branch." while STATUS said CI #36 passed | The entry names the CI runs; the [Review log](#review-log)'s intro now says a reported CI result goes into both files in the same commit |
| M2 | Minor | STATUS's Copilot section said "The Linux set wasn't remade." and, lower down, that it was | The line points to the 20 Dec remake |
| M3 | Minor | STATUS's date was 19.12.2026, with 20 Dec work in it | 20.12.2026 |

- **Open:** none.

### 19 Dec 2026: Ordo Copilot

- **Range:** `e3190fd..2fbb46b`, 12 commits on `ordo-copilot` (the code in `f1f7b0b`..`9f8aecf`). Planned in [changes/ordo-copilot/plan.md](changes/ordo-copilot/plan.md). `npm run check` passed on `2fbb46b` (backend 606 tests, 99%; frontend 567, 96.9%; end to end 190 of 190), and step 9's build passed (the frontend build has no `sk-or-`; the image builds and imports `ordo.copilot` with its 26 tools). CI passed on `0455f70`, and after the push and merge (PR #15) CI #36 passed on the merge commit `5821494`, which merged the branch's last commit `aed0c0a` straight in (as the person reports, 20 Dec 2026).
- **Reviewer:** the `reviewer` subagent, reading code and documents only. `ui-check` couldn't run: the Playwright MCP server didn't connect. In its place the author walked the panel in Chrome through the Playwright library, against a seeded copy of the local data and the end-to-end run's fake OpenRouter: empty state, an answer with its tool line, a move card cancelled, the 429 with Try again, the pipeline beside the panel and the no-key state, in light and dark, English and Turkish, at 1440 and 1280. No console errors apart from Chrome's own line for the 429. Then the pass by hand with a real key (`openrouter/free`, `npm run dev:local`): see [STATUS.md](STATUS.md). On 20 Dec 2026, in a new session, the Playwright MCP server connected and `ui-check` ran against `npm run dev:local` with the real model (both themes, both languages, 1440 and 1280, three questions, Cancel only): no console errors or warnings; the button, the keys, the focus rings, the card (its heading focused after Cancel), the tool lines, the answers and Turkish as the spec says. Its findings are U3 to U10 below.
- **Verdict:** ready with fixes. No Critical findings.
- **Fixed before merge** (I1 to I3 and U1 in `7c56b63`, P1 in `0455f70`, U3 and U4 after `ui-check` on 20 Dec 2026, M10 in `707f95b`; each with a test that failed first, except documents):

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | Focus fell to the page after Confirm or Cancel, since the card's buttons go away | The focus goes back to the card's heading, unless it's already elsewhere; `CopilotPanel.test.tsx` "after Confirm/Cancel by keyboard, focus stays on the card", and a card walk in `keyboard.spec.ts` (which fails on the old card) |
| I2 | Important | A tool named `constructor`, `toString` or `__proto__` was found on the tool object's prototype and threw: an unhandled rejection, and "Working…" for good | `Object.hasOwn` in `prepareCall`, and a call that throws while being prepared is answered with "The tool failed. Nothing was done."; `tools.test.ts` and two tests in `conversation.test.tsx` |
| I3 | Important | `copilot.md` and Review Focus 4 said a number is rounded as the form rounds it; the code refuses more than two decimals, as the form does | Spec and plan wording, and the test's name |
| P1 | Important | Found in the pass by hand: told only that "the person is asked to confirm", the free model asked "Please confirm" in its answer and never called `move_deal`, so no card came; and it listed only won deals for "closed this month" | The system prompt and every changing tool's description say to call the tool at once, the card being the confirmation, and that closed is Won and Lost together; `test_the_system_prompt_says_to_call_a_change_at_once_and_how_to_list_closed_deals`, `test_every_changing_tool_says_ordo_asks_with_a_card`; the pass run again, every Quality bar 13 case as it should be |
| U3 | Important | `ui-check`: beside the panel, the sales funnel shrank with its half of the row, its labels down to about 8px | The funnel and the won-and-lost chart go one above the other where the row is narrower than 56rem, and the funnel is never drawn wider than its 560px; `copilot.spec.ts` "with the panel open, the sales funnel keeps its labels readable"; `copilot-empty.png` remade, no other baseline changed; `dashboard.md` |
| U4 | Minor | `ui-check`: the panel is 368px, the spec said 400px | The spec now says a 400px column: the panel and the page's 32px margin (`copilot.md`, `interface.md`) |
| U1 | Important | Found in the walk: at 1280 with the panel open, the dashboard's Open pipeline figure ran out of its panel ("$1,937,60…") | The figure row goes two across where it's narrower than 56rem (a container query); `copilot.spec.ts` "with the panel open in a 1280px window, every dashboard figure fits its panel"; `copilot-empty.png` remade, no other baseline changed; `dashboard.md` |
| M10 | Minor | The Linux baselines weren't remade | Remade with the new `npm run baselines:linux`, 28 of 28 passing in Playwright's image |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M1 | Minor | `backend/ordo/copilot.py`, `send_to_model` | A failed OpenRouter call writes no log line | A 404 under `require_parameters` reads "can't reach its model" and leaves nothing in the log |
| M2 | Minor | `CopilotPanel.tsx`, the error block | `copilot_too_long` shows a Try again that can't work | A long question past 256 KB. **Fixed** on `fix/open-findings` (`bd7ee8a`) |
| M3 | Minor | `copilot.py`, `_check_length` | The size limit counts Turkish letters as 6 bytes (`ensure_ascii`) | A Turkish conversation reaches the limit sooner |
| M4 | Minor | `CopilotPanel.tsx`, `announcement` | The error, "Working…" and notices aren't in the live region | A screen-reader user hears nothing on a 429 |
| M5 | Minor | `ui/contrast.test.ts` | `ink-muted`, `sea-green-text` and `raspberry-strong` on `cerulean-tint` (the cards) aren't tested | Light `ink-muted` on that tint is about 4.59:1, with no guard. **Fixed** on `fix/minor-tests-guards` (`5c0abaf`): all three pass in both modes |
| M6 | Minor | `copilot/tools.ts` | 1,330 lines, past the 400-line guide | A split into reading and changing tools |
| M7 | Minor | `useConversation.ts` | No test for Stop while a change saves; a question in flight isn't stopped on sign-out | –. Test half **fixed** on `fix/minor-tests-guards` (`5c0abaf`): Stop while a change saves. Open: a question in flight on sign-out, for the Copilot branch |
| M8 | Minor | `tools.ts`, `ChangeCard.tsx`, `keyboard.spec.ts` | A move to the current stage shows "X → X"; timelines cut at 50 without a note; a value starting with a digit is set in mono; the Turkish label of the arrow is "→"; the panel's Tab walk stops on `BODY` instead of failing | – |
| M9 | Minor | `e2e/fixtures.ts` | Copilot's 429, 502 and 503 are accepted in every test | An unexpected 502 elsewhere isn't flagged by the console check. **Fixed** on `fix/minor-tests-guards` (`b622069`): only Copilot's limit test lists its 429 |
| P2 | Minor | The model's own answer | In Turkish the free model once wrote "Kaybetti" for Lost (the glossary says "Kaybedildi"), "Gecikmiş (overdue)" and dates as "12 Dec 2026" | The model's text isn't covered by the catalog checks (`copilot.md`); a stronger `OPENROUTER_MODEL` would help |
| U5 | Open, for the person | Deals table beside the panel | At 1280 (and in dark English at 1440) the last columns, Probability and Close date, sit in the table's sideways scroll, whose bar is at the foot of a long table | As the spec says (what no longer fits scrolls sideways inside its own panel). Left for the person to decide, for example fewer columns beside the panel |
| U6 | Minor | Pipeline beside the panel | "Negotiation" is cut to "Negotiat…" in its column header; at 1280 the header's New deal drops onto its own row | – |
| U7 | Minor | `CopilotPanel.tsx`, `announcement` | The live region reads an answer's raw markdown ("- **Ceiling fans** – Lost") | A screen reader says the asterisks |
| U8 | Minor | `ToolLine.tsx` | A count can wrap alone onto the line's second row ("…31 Dec 2026:" / "4") | – |
| U9 | Minor | `ChangeCard.tsx` | The focused card heading shows no ring | A sighted keyboard user can't see where the focus is until the next Tab |
| U10 | Minor | `copilot.md` | The dashboard's tool line ("Read the dashboard · This year") links to `/`, where the spec speaks of links to one record | Spec wording |
| U2 | Minor | `CopilotPanel.tsx`, `CopilotButton` | The open Copilot button's `mist-tint` hardly shows on the light page | Open and closed look almost the same in light mode |

### 18 Dec 2026: billing (quotes, invoices and bills)

- **Range:** `694ca10..d216cf1`, 5 commits on `billing`, merged into `main` as `d789991` before this review, so the fixes are a follow-up commit on `main`. `npm run check` passed on `d216cf1`, and the person reports CI passed on `d789991`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only. `ui-check` couldn't run: the Playwright MCP server didn't connect. In its place the author walked the billing screens in Chrome through the Playwright library (light and dark, English and Turkish, 1440 and 1280, no console errors) and read the downloaded Turkish PDF.
- **Verdict:** ready with fixes. No Critical findings.
- **Fixed before merge** (each with a test that failed first, except documents):

| # | Severity | Finding | Fix and test |
| --- | --- | --- | --- |
| I1 | Important | Deleting a quote unlinked its invoice without a stamp | `delete_quote` stamps it; `test_deleting_a_quote_keeps_its_invoice` checks `updated_by` |
| I2 | Important | Deleting a contact cleared it from quotes and invoices only through the foreign key, unstamped and unmentioned | `delete_contact` unlinks and stamps them, the impact counts `documents`, the dialog says so; `test_delete_keeps_their_quotes_and_invoices_and_says_so`, `deals/api.test.ts`. The same held for a product's lines: `delete_product` now unlinks and stamps them, `test_delete_keeps_the_quote_lines_made_from_it` |
| I3 | Important | The contact-at-organization rule ran on every draft save | Checked only when the links change, as for a deal; `test_a_contact_who_moved_does_not_block_saving_the_draft` |
| I4 | Important | The spec said a product links to nothing; the Deleting table lacked Contact, Product and Quote rows | `spec.md`, `products.md`, `records.md` |
| I5 | Important | An overdue badge read "Gecikenler" ("the overdue ones") | Badges look up the `status` context first: `Overdue_status` is "Gecikti"; `invoices.test.tsx` |
| I6 | Important | Status moves weren't pinned from every status | A matrix of every action from every status, with the day boundary, in `test_quotes.py` and `test_invoices.py`; stamping on a status change |
| I7 | Important | Focus fell to the page after a status action or Remove line; no keyboard walk | Focus goes to the heading or the next line; `quotes.test.tsx`, and a billing walk in `keyboard.spec.ts`, which also found the date fields' calendar button without the ring (fixed in `styles.css` for every date field) |
| I8 | Important | No test that `0003` keeps existing data | `test_the_billing_migration_keeps_the_data_already_there`; `test_migrations.py` imports the billing tables itself |
| M4, M6, M7 | Minor | Spec wording: copy saves first, nine suppliers and categories, Unpaid excludes draft invoices | `billing.md`, `sample-data.md` |
| M5 | Minor | Misplaced doc comments, an unchecked cast, a double import | Tidied |
| M8 | Minor | The PDF showed a quantity as typed ("007") | Shown as saved (7); `documents/api.test.ts` |
| M9 | Minor | Q-10000 said to sort before Q-9999 | Not so: the text sort orders numbers by size. Kept, with a test that guards it |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M1 | Minor | `e2e/__screenshots__/light-unchanged.spec.ts/linux/` | Linux light baselines not remade since before Products, with no billing screens | Nothing on CI compares them; Docker Desktop wasn't running. **Settled** (29 Dec 2026): `npm run baselines:linux` makes the set, and `scripts/check-linux-baselines.mjs` in `npm run lint` fails while it's behind (`c4aaf11`) |
| M2 | Minor | `pdf/render.test.tsx` | No test proves Turkish letters in the PDF; checked by eye in the downloaded PDF only | Removing the Latin Extended font keeps the tests green. **Fixed** on `fix/minor-tests-guards` (`be6e409`): `fonts.test.ts` |
| M3 | Minor | `pdf/PdfPreview.tsx` | Nothing guards that the PDF library loads only on quote and invoice pages | A static import would pass. **Fixed** on `fix/minor-tests-guards` (`65650bf`): an ESLint rule, which saw relative paths and covered `PdfPreview.tsx` only after the review's I1 and I2 (`16329b9`) |
| M9b | Minor | `billing/documents.py` `insert` | Deleting the newest quote frees its number for the next one, though the customer may hold its PDF | Delete Q-0011, add a quote: it is Q-0011 again |
| M10 | Minor | `backend/tests` | No case for a total of exactly $100 billion being accepted | –. **Fixed** on `fix/minor-tests-guards` (`4666388`): exactly $100 billion saves and a cent more is refused, in `shared/cases.json` for quotes and invoices |
| U1 | Minor | `billing/StatusBadge.tsx`, `ui/badges.tsx` | The neutral chip (Draft, Archived, New) has almost the page's colour, so in light mode it doesn't show on a page header | Q-0010's "Draft" badge in light mode |
| U2 | Minor | `billing/pdf` | Instrument Sans's "fi" ligature copies out of the PDF as "f" + nothing ("fyat") | Copy "Birim fiyat" from the PDF |
| U3 | Minor | `ui/fields.tsx` Combobox | A long product name runs under the chevron at 1280 instead of ending in "…" | Fixed after ui-check (U-I4 below): every `.input` ends long text in "…" |
| P1 | Minor | Postgres | `0003` hasn't been run on a real Postgres | – |

- **ui-check, after the fixes:** with the Playwright MCP server connected, `ui-check` walked the billing screens on `7023085` (light and dark, English and Turkish, 1440 and 1280). Its screenshots are in `.playwright-mcp/ui-check-*.png`. The author checked each finding in Chrome before fixing it.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| U-I1 | Important | The PDF preview was cut off on the right and at the bottom on the quote and invoice pages | Fixed: the viewer fits the whole page (`#view=Fit`, was `FitH`); checked at 1440 and 1280. Decision in `billing.md` |
| U-I2 | Important | Dates and numbers in the billing lists were in Instrument Sans | Fixed: JetBrains Mono, dates on one line; the number column through a `mono` option on `DataTable`. `quotes.test.tsx`, `bills.test.tsx` |
| U-I3 | Important | "Skip to content" on a quote page set off React Router's blocker warning, since `#main` changed the address | Fixed: the link moves focus without navigating. `keyboard.spec.ts` checks the address and that no blocker warning is logged |
| U-M3 | Minor | The empty Category select read in full ink, unlike a placeholder | Fixed in `styles.css` for every select |
| U-I4 | Minor | Picker text ran under the chevron at 1280 ("Choose an organization firs") | Fixed in `styles.css`: long text ends in "…" (also U3 above) |
| U-M1 | Minor | The preview took 8 to 25 seconds to appear on a draft | Not reproduced once warm: under 2 seconds on Q-0010. The first draw on a fresh server takes 7 to 9 seconds, and in one full run it went past the quote baseline's 7-second wait; on a busy machine it also went past the console walk's. Every end-to-end wait for a preview is now 20 seconds, and the Tab and console walks, which the billing screens had brought near the 30-second limit, are split by screen. Warming the PDF code at server start (`server.warmup`) didn't make it faster. In the last full run the first preview of `billing.spec.ts` never drew: its trace shows the PDF library's font requests to the test server (`/@fs/.../instrument-sans-*.woff`) getting no answer for 25 seconds. Not reproduced with 30 font fetches at once against a fresh Vite server (4 seconds cold, under 1 second warm). The repo is under OneDrive, which may hold file reads. Open, to measure on a production build and outside OneDrive |
| U-M2 | Minor | The PDF viewer's dark grey shows in light mode | Open: Chrome's own viewer, which the page can't style. Drawing the preview as an image would fix it |
| U-M5 | Minor | Turkish "Fatura numarası" and "Fatura tarihi" on the bill form, where "fatura" also means an invoice | No change: the form's title, "Yeni gider faturası", sets the meaning |

### 27 Nov 2026: multi-user, re-review after the independent review's fixes

- **Range:** `840cb33..b631161` on `main`, with the focus on `1af63a5..b631161` (`9ef82f9`, `1551b93`, `75a8e3a`, `b631161`). The branch was fast-forwarded into `main` and deleted at the person's request before this review, so the fixes are a follow-up commit on `main`.
- **Reviewer:** the `reviewer` subagent, reading code and documents only. The author checked each finding and ran the tests.
- **Verdict:** ready to merge, with fixes. No Critical findings. One Important (I1), small and local, now fixed. CI on `b631161` was not confirmed when the review ran: the repo is private and `gh` isn't installed here. **CI passed on `8581d4b`**, the fixes and the IMPROVE pass, as the person read it on GitHub on 27 Nov.
- **Checked and met:** the ten findings of [INDEPENDENT_REVIEW.md](INDEPENDENT_REVIEW.md) hold in the code; failed reloads keep a loaded screen and its open form on every screen, and a 404 on a record page shows not found; the specs describe all of it. Plan Review Focus 1 to 6 still hold: the token checks, the user only from `Authorization`, the e2e servers without `DATABASE_URL` or the Supabase settings, `data/` fingerprinted, no Postgres in local mode.
- **Fixed:**

| # | Severity | Finding | Fix | Test that failed first |
| --- | --- | --- | --- | --- |
| I1 | Important | `test_dashboard.py`: the "one moment" test passes on SQLite without `db.read()`, so nothing guarded the Postgres isolation level. | Two tests: `db.read()` asks for `REPEATABLE READ` and read only on Postgres and for nothing on SQLite; every dashboard query runs in one `db.read()` connection. | `test_db.py` "on postgres a read sees one moment…" (no options asked, with them removed from `read()`); `test_dashboard.py` "every dashboard query runs in one read transaction" (no `db.read()`, with the dashboard back on `engine().connect()`). |
| M1 | Minor | `FormDialog`'s and `LoadError`'s doc comments sat above the new helpers. | Moved back. | – |
| M2 | Minor | `ui/focusHeading.ts`: a heading drawn late took focus from a control the person had moved to. | Waiting stops when focus moves; `interface.md` says so. | `AppLayout.test.tsx` "leaves focus where the person moved it while the page was loading" (focus went to the heading). |
| M4 | Minor | `api.ts`: the session number was read before the token. | Read after it. | – (only reachable with Supabase's async `getSession()`; no fake of it exists in the unit tests) |
| M5 | Minor | The independent review's entry said every fix had a test that failed first, and wasn't in the template. | Corrected above. | – |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| M3 | Minor | `crm/pipeline/PipelinePage.tsx:212-224` | The late-move guard is tested only in `e2e/team.spec.ts`, which CI doesn't run. A jsdom test was tried on 26 Nov: the keyboard move sends no POST there. | No unit test fails if the `session !== currentSession()` checks go. **Skipped**, the person's choice (30 Dec 2026): the keyboard move sends no POST in jsdom |

### 26 Nov 2026: independent multi-user code review

- The review covers `840cb33..1af63a5`, 38 commits on `multi-user`.
- **Not ready.** The review records one Critical, five Important and four Minor findings. [INDEPENDENT_REVIEW.md](INDEPENDENT_REVIEW.md)
- **Reviewer:** an independent agent review; its report is the linked file.
- All ten were confirmed in the code and fixed on 26 Nov (`9ef82f9`), each with a test that failed first except finding 5: its dashboard test passes on SQLite without the fix, because SQLite already reads from one moment. The 27 Nov re-review (I1) caught it, and tests that fail without the fix came then. Finding 1 asked for a folder per run; the fix keeps the shared folder and deletes only old `ordo-test-*.db` files, which the finding's test (`test-db-guard.spec.ts`) accepts. Closed on 27 Nov: the keyboard end-to-end tests pass alone and in a full `npm run check` (the combined-run failures were load), the spec describes the fixes, findings 4 and 5 hold on a real PostgreSQL 17 (a throwaway Docker check; the old counter code reproduced the id clash), and the rule from finding 2 now covers every screen, not only record pages: a screen that has loaded keeps its data when a reload fails. Details in `STATUS.md`.

### 26 Nov 2026: multi-user (sign-in, search, user menu, Supabase and Render)

- **Range:** `840cb33..5ced3df`, 37 commits on `multi-user` (it includes `cc49e0e` from `split-spec`). Planned in [changes/multi-user/plan.md](changes/multi-user/plan.md). CI hasn't run: the branch isn't pushed.
- **Reviewer:** the `reviewer` subagent, reading code and documents only. It ran no tests; the fixes below were tested by the author.
- **Verdict:** not ready. No Critical findings. Three Important: a lost form on a failed health check (I1), the plan's missing Review Focus list (I2), and the by-hand run against the image, Supabase and Render that success criteria 6 and 7 need (I3).
- **Checked and met:** every `/api` route behind `current_user` and token checks as specified; stamps from the signed-in person only, and a stage change with its entry in one transaction; `value_cents` as BIGINT, with the migrations equal to `metadata`; tests that can't reach Supabase; search folding the same on both sides; Turkish for every new string; the session's data cleared when the person changes.
- **Fixed before merge**, the code ones each with a test that failed first:

| # | Severity | Finding | Fix | Test that failed first |
| --- | --- | --- | --- | --- |
| I1 | Important | `AuthGate.tsx`: one failed `/health` refetch on tab return showed the unreachable panel in place of the app, so an open form and its text were lost. | The panel shows only before the first answer; after that the page stays and the check retries quietly. | `AppLayout.test.tsx` "keeps the page and what's typed when a check on the way back to the tab fails" (the panel replaced the page). |
| I2 | Important | `plan.md` had no Review Focus list. | Added, from Risks 1 to 6 and 9. | – |
| M1 | Minor | STATUS's "How to run it" and `AGENTS.md` still described `data/ordo.db` and a backed-up `npm run seed`. | Both match `architecture.md` now, with `dev:local` and `seed:local`. | – |
| M2 | Minor | STATUS pointed to a ledger that isn't in the repo. | The pointer is gone; the rulings it cites are explained where cited. | – |
| M3 | Minor | The unreachable panel lost its sidebar with no decision recorded. | Recorded in `interface.md`'s Decisions: no session yet, so no sidebar; and only before Ordo has loaded (I1). | – |
| M4 | Minor | `SearchBox.tsx`: Enter during a pending search opened a hit of the previous text. | Enter opens a hit only when the results are the current text's; `search.md` says so. | `SearchBox.test.tsx` "doesn't open a result of the previous text…" (went to `/organizations/1`). |
| M5 | Minor | `auth.ts`: a Supabase 429 read "Wrong email or password." | "Too many sign-in tries. Wait a minute, then try again.", with its Turkish; `accounts.md` and `interface.md` list it. | `auth.test.ts` "maps each failure to its message" (got the wrong-password text). |
| M6 | Minor | `plan.md` said `dashboard.py` casts its sums; it sums in Python. | Corrected. | – |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| I3 | Important | Dockerfile, `0001_initial.py`, `db.py`, STATUS "Yapılacaklar" 1 to 4 | The Postgres path, the image and Render have never run; criteria 6 and 7 aren't met. A person's task. | `public` on Supabase has no tables ([changes/multi-user/supabase-check.md](changes/multi-user/supabase-check.md)). **Settled** (30 Dec 2026): the person reports Supabase, the image and Render done (STATUS, Yapılacaklar 2 to 4); not checked by the agent |
| – | Important | CI | The fixes need a push and a green CI run on the last commit, then a short re-review. | Pushed 27 Nov; CI failed on `1551b93` (ruff I001), fixed in `75a8e3a`. The re-review ran on 27 Nov (entry above). |

### 20 Nov 2026: dark mode, second review

- **Range:** `f3aee36..d590fcd`, 4 commits on `dark-mode`. `d590fcd` changes documents only, so the code is the same as in the first review.
- **Reviewers:** the `reviewer` subagent, reading code and docs only, and the `ui-check` subagent, which walked every route in the running app in both themes and both languages through the Playwright MCP server.
- **Verdict:** not ready, with fixes. No Critical findings and no code finding above Minor. D2 is a person's task, and the fixes' commit needs its own CI run.
- **D1 settled:** CI run 44746874903 on `d590fcd` passed, the end-to-end suite and the 23 Linux light baselines included. Its code is identical to `0cf9e78`, whose run failed, so that failure was a flaky test, not the light-mode guard. Which test it was is still unknown: the log and report need a GitHub sign-in.
- **Fixed before merge:**

| # | Severity | Finding | Fix | Test that failed first |
| --- | --- | --- | --- | --- |
| D3 | Minor | No test ran the inline script's storage-blocked fallback (`frontend/index.html:18-20`). | A test in `e2e/theme.spec.ts`: storage throws, the mode is in `window.name`, `main.tsx` is blocked, and `<html>` must be dark. | It passed on the code as it was; with the fallback broken on purpose it failed (`light` instead of `dark`). |
| D4 | Important | `docs/changes/dark-mode/plan.md` had no Review Focus list. | Added. | – |
| D5 | Minor | In dark mode an input's hover border (`#a9babf`) was dimmer than its rest border, and `styles.css` wasn't scanned for colours of its own (`#05c492`, `#a91d44`, `#a9babf`). | The three are tokens now: `field-hover` (dark `#eef2f3`), `sea-green-hover`, `raspberry-deep-hover`. Light values unchanged. | `tokens.test.ts` "styles.css writes colours only in its two token blocks" (3 lines found); `contrast.test.ts` "an input's border stands out more on hover than at rest" (dark: 10.5:1 against 14.4:1). |
| D6 | Minor | No contrast pair for ink on `cerulean-tint` (highlighted menu items). | Added to `contrast.test.ts`. | – (it passes in both modes) |

- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| D1 | Important | CI on the fixes' commit | It needs to be pushed and pass on GitHub. The flaky test from `0cf9e78` is unnamed. | If it comes back, download the run's `playwright-report` to name it. **Settled** (29 Dec 2026): CI no longer runs the end-to-end suite (`npm run check:quick` and gitleaks only), and has passed on every change since |
| D2 | Important | `docs/STATUS.md`, Dark mode | Success criterion 5: the by-hand pass by a person. `ui-check` covered the screens in both languages and themes by screenshot, but not native date pickers or scrollbars by hand. | Not looked at by a person. |
| D7 | Minor | `docs/IMPROVE.md` step 4, `d590fcd` | The IMPROVE pass ran before the review fixes, and its edits share a commit with the review log. | Process only: run it again after D1 and D2. **Settled** (29 Dec 2026): IMPROVE.md now runs after the review's fixes, and every change since has had its pass in a commit of its own |
| U1 | Minor | Pipeline at 1280 wide, both modes | The Negotiation column title is cut to "Negotiati…". Not caused by dark mode. | The spec says nothing breaks down to 1280. |
| U2 | Minor | Dashboard funnel at 1280 wide | The funnel scales down, and its labels drop to ≈10 px, under the 12 px minimum. Not caused by dark mode. | Small labels at 1280. |
| U3 | Minor | Dashboard, won-and-lost tooltip | It reads "Lost : 2" before "Won : 2": a space before the colon, and the reverse of the legend's order. | Recharts' default format. **Fixed** (`234f060`) |
| U4 | Minor | Toaster | Its region is labelled "Notifications alt+T" in English on a Turkish screen (sonner's default). Not visible, but read by screen readers. | English in Turkish for screen-reader users. **Fixed** on `fix/open-findings` (`e9d4eb1`): "Bildirimler" |

### 20 Nov 2026: dark mode

- **Range:** `f3aee36..0cf9e78`, 3 commits on `dark-mode`. Planned in [changes/dark-mode/plan.md](changes/dark-mode/plan.md).
- **Reviewer:** an agent, against [What to check](#what-to-check) and the plan's Proof list, with `npm run check` run locally. Findings only; style was left out on request.
- **Verdict:** not ready. No Critical findings, and no code finding above Minor. But CI is red on the last commit, for a reason not yet known (D1), and success criterion 5 isn't done (D2).
- **Checked and met:** the scope matches the intent (the device's own dark setting isn't followed). Every colour is a token, both modes are checked against `styles.css`, and the colour test now also catches `white`, `black`, `rgb()` and `ink/` opacity classes. Contrast is tested in both modes on every surface. Fills that carry text use `midnight` and `white`, so they stay the same in both modes. Charts redraw through `useColors()`. The tab fallback is shared with the language and tested both ways. There's no flash on reload, proven with the app script blocked. Tema / Açık / Koyu are in `tr.json`. The switch works with the keyboard, and the dark passes of the keyboard and console tests run. Nothing loads from the network. The spec and STATUS describe the change.
- **Open:**

| # | Severity | Where | Finding | How it shows |
| --- | --- | --- | --- | --- |
| D1 | Important | CI run 44738200576 on `0cf9e78`, step "Run every check" | CI fails in the end-to-end suite: lint, types, secrets and both unit suites passed, and the Playwright report was uploaded. The failing test isn't known yet: the log needs a GitHub sign-in. The first suspect is `light-unchanged.spec.ts` on Linux, with `maxDiffPixels: 0` (`e2e/playwright.config.ts:31`), but that is a guess. | Success criterion 1 and plan Phase 5 step 4 ("confirm CI is green") aren't met. The light-mode guard isn't known to work on GitHub. **Settled** (29 Dec 2026): CI no longer runs the end-to-end suite, which runs here before every push, and has passed on every change since; the light-mode shots run here, the Linux set kept up by `npm run lint` |
| D2 | Important | `docs/STATUS.md`, Dark mode, "Still to do by a person" | Success criterion 5, every screen checked by hand in dark mode in English and Turkish, isn't done. | Native date pickers, scrollbars and Turkish dark screens haven't been looked at by a person. |
| D3 | Minor | `frontend/index.html:18-20` | The inline script's tab fallback (storage blocked) copies `theme.ts`'s pattern, and no test runs that path. | If the two patterns drift apart, a dark tab with storage blocked flashes light on every reload, and every test still passes. **Fixed** on `fix/minor-tests-guards` (`be6e409`): `theme.test.ts` runs the script |

### 19 Nov 2026: whole project

- **Range:** the whole project on `main` at `48fb40d`, against every section of [What to check](#what-to-check). The fixes are in the working tree, not yet committed.
- **Reviewer:** an agent, with `npm test` run before and after.
- **Verdict:** ready to merge, with fixes. No Critical findings. One Important (S1), small and local.
- **Fixed**, each with a test that failed first (S5 is documents only):

| # | Severity | Where | Finding |
| --- | --- | --- | --- |
| S1 | Important | `backend/ordo/crm/dashboard.py:17`, `backend/ordo/seed.py:152` | Stage keys listed outside `crm/deals.py`, against the spec's one stage list. |
| S2 | Minor | `charts.tsx`, `badges.tsx`, `ActivityForm.tsx`, `Timeline.tsx` | Brand colours written as hex values in components. |
| S3 | Minor | `PipelinePage.tsx:244` | A colour that wasn't a token (`#E8EEF0`); now the `column` token. |
| S4 | Minor | `crm/deals/api.ts`, `crm/deals.py` | No upper limit on a deal's value: 17 digits changed the number, and a huge one crashed the save with a 500. |
| S5 | Minor | `docs/STATUS.md` on `main` | Pointed to a review ledger that wasn't there. |

- **Also fixed:** M1–M10 from the Turkish interface review.
- **Re-review of the fixes**, against the same checklist, found one more, now fixed: the new check for invisible characters had real control characters in its own pattern, so git read `i18n.test.ts` as a binary file. The pattern is written with escapes now, and the check covers test files too. A probe file with a control character made it fail.
- **Open:** none.

### 19 Nov 2026: Turkish interface

- **Range:** `964d970..11903db`, 10 commits on `mvp`. Planned in [changes/mvp/plan-turkish.md](changes/mvp/plan-turkish.md).
- **Reviewer:** an independent agent review against the plan's Review Focus list.
- **Verdict:** ready to merge, with fixes. No Critical findings. Review Focus 2, 4 and 5 were met as built. Focus 1 and 3 were met after the fixes.
- **Fixed before merge**, in `aa80d02`, each with a test that failed first:
  1. Two English labels on Turkish screens, "No job title" and "No organization", because the catalog check missed text in `??`, ternaries and fragments. The check now covers them.
  2. Two server messages without Turkish: "This contact isn't at the deal's organization" and "Something went wrong on the server." The backend message check now also scans `invalid()`, `ApiError()` and `_body()`.
  3. `fold()` ignored letter marks only partly, so "ISIK" didn't find "Işık".
  4. The form pickers filtered with plain `toLowerCase()`, so "istanbul" didn't find "İstanbul".
  5. The English fallback in `ConfirmDelete` had changed. Graded Important because it contradicted decision D4.
- **Left open (Minor), all fixed on 19 Nov 2026** with the whole-project review below. Each fix is listed in [STATUS.md](STATUS.md#review-fixes-19-nov-2026). The table keeps what was found:

| # | Where | Finding | How it shows |
| --- | --- | --- | --- |
| M1 | `frontend/src/crm/activities/ActivityForm.tsx:182` | The Done error message is shown without `t()`. | Ticking Done with no follow-up date, in Turkish, shows "Add a follow-up date first" in English. Hard to reach, because Done only shows when there's a date. |
| M2 | `frontend/src/api.ts:55` | The fallback "Something went wrong." has no Turkish entry. | An error response without a message shows English on a Turkish screen. |
| M3 | `frontend/src/i18n.ts:48` | With storage blocked, `setLanguage` reloads, and the reload falls back to the browser language. The choice is lost, despite what the comment says. No test. | In a private window with storage blocked, switching to Turkish on an English browser does nothing visible. |
| M4 | `frontend/src/crm/deals/DealsPage.tsx:31-34` | The stage name is translated in `accessorFn` and passed to `StageBadge` as `name`. Two places translate stage names. | None today. A later change to one of them could translate twice or not at all. |
| M5 | `frontend/src/ui/AppLayout.tsx:127` | The sample-data note splits a translated sentence on an invisible U+0001 character. | None today. Hard to see in an editor, and easy to break by retyping the line. |
| M6 | `frontend/src/ui/DataTable.test.tsx` | The Turkish sort test runs with the collator built for the test's language, which is English. | The test could pass while Turkish sorting is wrong. |
| M7 | `frontend/src/format.ts:73`, `:117` | Turkish date and percent formatters are built on every call. | None at Ordo's size. A cost on long lists. |
| M8 | `backend/ordo/crm/organizations.py:93`, `:107` | Lists the server sorts, such as an organization's contacts and the industry suggestions, use SQLite's order. | Names starting with Ç, Ö, Ş or İ come after Z. The main tables are fine: they sort in the browser. |
| M9 | `frontend/src/ui/AppLayout.tsx:93-101` | The language options have no `lang` attribute. | A screen reader reads "Türkçe" with English pronunciation. |
| M10 | `frontend/src/ui/DataTable.tsx:101` | The `flushSync` fix has no unit test. Only the e2e suite covers it, and only under load. | A refactor could remove it without a fast test failing. |

### 18 Nov 2026: MVP, phases 0 to 8

- **Range:** `cc4694e..c5b3708`, then the follow-up fixes up to `ae37743`.
- **Review:** each phase was reviewed against [changes/mvp/plan.md](changes/mvp/plan.md), then the manual walk-through (Quality bar item 9) was done by hand.
- **Found in the walk-through and fixed:** ticking a follow-up in a timeline showed "Something went wrong on this page", because Chrome's translator had changed the page. Fixed in `54c07e4`, and the recheck passed (`ae37743`). The same commit fixed two problems found on the way: two quick clicks on a sort heading could leave the sort ascending, and the search-and-pick field left a timer running after it closed. Details are in `docs/STATUS.md`.
- **Open:** none recorded.

### Template for a new entry

```markdown
### <date>: <what was reviewed>

- **Range:** `<from>..<to>`
- **Reviewer:** <who or which agent>
- **Verdict:** <ready / ready with fixes / not ready>
- **Fixed before merge:** <list, with commit>
- **Open:** <table of Minor items, or "none">
```
