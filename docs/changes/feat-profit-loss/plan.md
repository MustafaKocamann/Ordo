# Profit and loss: plan

For the [intent](intent.md). Each step is its own commit, with its tests written first, and with the spec's lines for that step in the same commit (AGENTS.md, Changes). A sentence about what a test or a rule does is written from the code, not from this plan (REVIEW.md, Known traps).

## 1. The endpoint

`backend/ordo/accounting/profit_loss.py`, a new file. `reports.py` is 455 lines, past the 400 at which a file is split (REVIEW.md, Code organisation).

- `GET /api/accounting/profit-and-loss?from=YYYY-MM&to=YYYY-MM` takes `reports.MonthsQuery`, so it has the same three 422 messages and the same 120-month limit. `reports._months` becomes the public `months_between`, as a second module now uses it.
- **One grouped query** on `journal_lines` joined to `journal_entries`, where `company_id` is the signed-in company, the account is `revenue` or starts with `expense_`, and the entry's month is from `from` to `to`. It groups by month and account and sums debits and credits. Revenue is credits minus debits, and an expense is debits minus credits, so a reversal (dated by the entry it reverses) nets out in that month.
- **The answer** is a list, one item a month, including the empty ones: `{month, revenue_cents, expenses: {<category>: cents}}`. It has all ten categories, in `CATEGORIES` order, with zeros where a category has nothing.
- **One read:** the query runs in `db.read()`.
- **Wiring:** the router is included in `accounting/__init__.py`.
- **Tests:** `backend/tests/test_accounting_profit_loss.py`, on `empty_client` with invoices and bills made through the API.
  - A sent invoice counts in its issue month, and a bill in its bill month.
  - A payment changes nothing: it moves Cash, Receivable and Payable only.
  - Deleting a sent invoice nets its month back to zero.
  - A bill whose category and amount change moves the amount from the old category to the new one, in the bill's month.
  - The months between have zeros, and a month's boundary days count.
  - The 422s are covered: a bad month, `to` before `from`, and 121 months.
  - For a range covering every entry, the totals equal `/api/accounting/accounts`' Revenue and expense balances.
- **The guards:** two existing tests fail until the route is listed, so the route can't skip them.
  - Isolation: `test_company_isolation.py`'s `READS` gets `_profit_loss`, which checks that Lale's figures hold only Lale's invoice and bill, and that the sample company's hold none of hers.
  - One moment: `test_reads_one_moment.py`'s `QUERIES` gets the route. `test_accounting_reports.py`'s list of signed-out routes and its one-read parametrize get it too.
- **Spec:** `accounting.md`'s API table gets the route, with a decision on why it's one route and not eleven calls to `/months`: one moment for all eleven accounts, in one query. `architecture.md`'s layout gets the file.

## 2. A year of sample data

`backend/ordo/seed.py`: `SAMPLE_INVOICES` and `SAMPLE_BILLS` get older records, appended after today's.

- **Numbers:** INV-0009 onwards, and the bills' next ids, so INV-0001 to INV-0008 and the 12 bills keep their numbers and ids. Every new record is paid.
- **Dates:** 3 to 12 months back, so every month of the last 12 has revenue and expenses.
  - Bills: rent every month, utilities and software most months, and raw materials, shipping and equipment in some. The monthly profit varies, with one month at a loss, so the chart's line goes below zero once.
  - Invoices: each to an organization whose deal was won around that month, from its products, rising over the year as the won deals do (`sample-data.md`).
- **The books:** `journal.open_books` writes the entries as now. `test_books_checks.py` and `check-frozen.mjs` must pass unchanged. If the frozen hash changes, stop and ask the person.
- **Tests that follow the counts:**
  - `test_seed.py`'s `(10, 8, 12)` changes.
  - Every test that expects the next invoice to be INV-0009 moves to the new next number: `e2e/billing.spec.ts` and the backend and Copilot tests. Find them with `rg "INV-0009"` and a search for the counts.
  - The invoice and bill lists' e2e tests, if they count rows.
- **Spec:** `sample-data.md`'s Invoices and Bills rows, and the books paragraph.

## 3. Periods and changes, as pure functions

`frontend/src/accounting/profitLoss.ts`, with `profitLoss.test.ts`. The page has no logic of its own beyond these.

- **`parsePeriod(params, today)`** reads `period` and `at` from the address. `month` takes `YYYY-MM`, `quarter` takes `YYYY-Qn` and `year` takes `YYYY`. Anything missing or invalid falls back to the current month. A period after today also falls back to the current period.
- **Moving between periods:**
  - `previous(p)` and `next(p)` step one period. Q1's previous is Q4 of the year before, and January's is December.
  - `isCurrent(p, today)` tells whether a period is the current one.
  - `monthsOf(p)` gives the period's months.
  - `firstDay(p)` and `lastDay(p)` give the dates for the Journal's link. The last day handles February in leap years.
- **`sum(months, p)`** adds up a period: revenue, each category, total expenses and profit, in cents.
- **`change(current, before)`** gives the change for an amount: a percentage, "new" when `before` is 0 and `current` isn't, and none when both are 0. There's never a division by zero.
  - `profitChange` is the difference in cents.
  - `marginChange` is the difference in points, and none when either period has no revenue.
  - `margin(revenue, profit)` is none when revenue is 0.
- **Tests:** a table of cases for each function, including a quarter across a year, a leap February, "so far", a negative previous profit, and zero revenue.

## 4. The page

`frontend/src/accounting/ProfitLossPage.tsx`. The route renders it in place of `AccountingPage report="profit-and-loss"`, and `REPORTS` loses its Profit and loss entry. The heading and the row of Accounting links are the same as on the other three pages: a small `AccountingShell` in `pages.tsx` holds them, used by all four.

- **Data:** two queries with `useProfitLoss(from, to)` in `accounting/api.ts`.
  - The chart's: the last 12 months, up to the current month.
  - The table's: from the period before's first month to the chosen period's last month, at most 24 months.
  - A page stepped back years still asks for at most 24 months.
  - Loading and errors are as on every screen: a page that has drawn keeps what it shows when a reload fails ([interface.md](../../specs/interface.md#error-states)).
- **Under the heading:** the one line on revenue and bills, then the period control.
  - A `.seg` group for Month, Quarter and Year, with `aria-pressed`.
  - The period's name ("December 2026", "Q4 2026", "2026"), with "so far" on the current one.
  - **Earlier** and **Later** buttons with `aria-label`s.
  - At the current period, Later is `aria-disabled` and a press does nothing. It's never `disabled`, which would drop its focus to the page once pressed into the current period (interface.md, "A control that's working keeps its focus"; the lint rule).
  - Every change goes through `useAddressParams`.
- **The chart:**
  - A `recharts` `ComposedChart` of 12 months: Revenue and Expenses `Bar`s side by side, and a Profit `Line`, all on one money axis with `$1.2M` ticks.
  - Colours: `tokens.ts`'s `seaGreen` and `raspberry`, and the ink for the line, in each mode, checked against the light and dark panels.
  - A legend, the grid and the axes from `chartParts.tsx`.
  - A tooltip with the month, Revenue, each category with an amount, Expenses and Profit, in the tooltip's ink, numbers in mono.
  - Clicking a month's columns sets `period=month&at=<month>`.
  - The chart is `aria-hidden`, with a `TextAlternative` holding the 12 months' figures.
- **The table:**
  - The rows are Revenue, an Expenses heading, each category with an amount in either period, Total expenses, Profit and Profit margin.
  - The columns are the period, the period before, and Change, with numbers right-aligned in mono and money as `$12,500`.
  - Revenue's and each category's amount in the period's column are links to `/accounting/journal?account=<key>&from=<firstDay>&to=<lastDay>`.
  - A loss is shown with its minus sign, in the ink.
- **Empty:** a company whose 12 months and table have nothing shows an empty state saying what will appear here. It doesn't draw a chart of zeros.
- **Words:** every new string goes in `tr.json` (Kâr ve zarar, Gelir, Giderler, Toplam gider, Kâr, Kâr marjı, "şimdiye kadar", Yeni, and the line on revenue and bills). `languages.md`'s glossary gets profit margin and "so far".
- **Tests:** `ProfitLossPage.test.tsx` with the fake server.
  - The figures and the change rules as shown.
  - Each link's address.
  - Month, Quarter, Year, Earlier and Later change the address and the figures.
  - Later at the current period stays enabled, `aria-disabled`, focused, and does nothing.
  - The empty state, the error state and the kept figures when a reload fails.
  - Turkish.
  - The chart is tested through its `TextAlternative`.
- **Spec:** `accounting.md`'s Pages section: the page, in place of its "Coming soon" row, and its decisions.

## 5. End to end

- **`e2e/accounting.spec.ts`:** Profit and loss leaves the "Coming soon" list, and its heading test stays.
- **`e2e/profit-loss.spec.ts`**, signed in to the sample company:
  - The chart shows 12 months.
  - The table's Total expenses is the sum of its categories, and Profit is Revenue less Total expenses.
  - Revenue's link opens the Journal on the revenue account and the period's dates, and the entries' sum there equals the figure.
  - Month, Quarter, Year, Earlier and Later work by keyboard. Later at the current period keeps its focus.
  - Turkish, and dark mode.
  - The fixture fails on any console error.
- **The walks** (`keyboard`, `console`, `turkish`, `auth.setup`) already visit the page, so `check-walks.mjs` needs nothing.
- **Baselines:** `light-unchanged.spec.ts` covers `/accounting/profit-and-loss` and the invoice and bill lists, which change with the page and the sample data.
  - The Windows set is remade, then `npm run baselines:linux` from the last commit, with Docker Desktop running.
  - If Docker can't run, the Linux set is listed as open in STATUS and in the review's findings (REVIEW.md, Known traps).
- **Spec:** `testing.md` describes the new tests.

## 6. The spec and the summary

- `spec.md`:
  - The Accounting bullet says what the Profit and loss page shows.
  - "Not in Ordo yet", Reports: the Balance sheet and Aged balances still say theirs are coming.
  - Quality bar 14 gets the page's figures matching the books.
  - `accounting.md`'s first paragraph and Pages table say two reports are still to come, not three.
- `STATUS.md`: the section becomes done, with the commits, the tests and the checks.

## 7. Checks

1. Each step's own tests while building, then `npm run check` (PowerShell, a `C:\` path, with nothing heavy running).
2. `ui-check` on the page, in local mode, in both themes and languages at 1440 and 1280. Its findings are fixed or written down before the review.
3. Push at the person's word. Then read CI with `gh run list --branch feat/profit-loss --limit 1` and write the result in REVIEW.md and STATUS in one commit.

## Review Focus

- **The sums:** revenue is credits minus debits and an expense is debits minus credits. A reversal nets out in the month of the entry it reverses. A payment changes nothing. The range's totals equal the account balances.
- **The company:** the query filters on `company_id`. `READS` in `test_company_isolation.py` and `QUERIES` in `test_reads_one_moment.py` list the route, and both of their tests ran it.
- **The period math:** quarters and years across a year end, a leap February, the fallbacks for a bad or future address, and "so far" on the current period only.
- **The change rules:** "New", the dash, dollars for profit and points for the margin. No division by zero anywhere, and a margin with no revenue.
- **Focus:** Later at the current period is `aria-disabled`, never `disabled`, and keeps its focus by keyboard in Chrome. A month clicked in the chart is also reachable by keyboard through the period control.
- **The links:** Revenue's and a category's link carry the period's first and last day, and the Journal there shows exactly the entries behind the figure.
- **The chart:**
  - Colours from `tokens.ts` in both modes, a legend, and the `TextAlternative`.
  - The tooltip's text in its ink, not in the series' colours.
  - One axis.
- **The sample data:** today's invoice and bill numbers unchanged, `test_books_checks.py` and the frozen hash unchanged, and a full year in the chart.
- **The spec:** every sentence about the page, the endpoint and the tests says what the code does (the Known trap).
- **The brand:** numbers in JetBrains Mono, right-aligned in the table, money with its currency, no exclamation marks, and Turkish for every string.
