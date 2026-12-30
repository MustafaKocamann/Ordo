# Balance sheet

Issue #9. Branch `feat/balance-sheet`, from `main` after PR #46 (`51ee2f8`).

## Problem

Nobody can see what the business owns and owes on a given day, or check for themselves that the books balance. The Balance sheet page under Accounting only says it's coming soon. The books can answer one account's balance on one day (`/api/accounting/accounts?on=`), but no screen shows them side by side.

## Outcome

`/accounting/balance-sheet` shows the business's position on a chosen day, from the books:

- **Two columns side by side.** On the left, what the business owns: Cash and Receivable. On the right, what it owes and what belongs to the owner: Payable, Tax payable, Owner's equity and **Profit to date**. Each column's total is at the bottom, with a clear sign when the two are equal. If they ever differ, the page says so plainly, with the difference, and hides nothing.
- **Two stacked bars above the columns,** one for each side, the same height, built from the accounts in their own colours, with the dashboard's chart library, grid, tooltip and money axis (`moneyTicks`), in light and dark mode, hidden from screen readers with a text alternative as every chart is.
- **A slider through the last 12 months:** 12 stops, the end of each of the 11 months before this one and today, as an account's ledger has 12 months ending today. Moving it redraws the bars and the figures for that day. It works with the keyboard (arrows, Home, End) as well as the mouse, and a screen reader hears the day. The day is kept in the address (`?at=2026-11` for the end of November, nothing for today), as Profit and loss keeps its period.
- **Every figure opens its entries up to that day:** an account's figure links to the Journal on that account with `to` the chosen day, and Profit to date to the Journal's new **Revenue and expenses** choice (decision 2). The totals come from several accounts and aren't links, as on Profit and loss.
- **One request for all 12 stops,** a new route `GET /api/accounting/balance-sheet?on=YYYY-MM-DD` that reads in one `db.read()`, so moving the slider asks for nothing and every stop is one moment of the books. It's in `QUERIES` of `test_reads_one_moment.py` and `READS` of `test_company_isolation.py`.
- **Profit to date** is all revenue minus all expenses up to the day, because the books are never closed. **Each figure is the state of the books at the end of the chosen day.**
- In English and Turkish, in light and dark mode, with Loading, error and empty states as on every screen. The "coming soon" line goes.

## Two decisions, made by the person (30 Dec 2026)

The person chose A for both.

**1. A negative figure in a stacked bar.** On a fresh copy of the sample data, Cash is below zero at the end of January to May (as low as -$8,903 at the end of March) and Profit to date is a loss in the same months (-$7,178 at the end of February), because the books have no opening balance: Cash is the paid invoices minus the paid bills. Both sides are still equal, but a stack can't draw a negative part and keep both bars the same height.

- **A (chosen):** a figure below zero moves its part of the bar to the other side, under a name that says what it is: Cash below zero is **Overdrawn cash** (Kasa açığı) on the owes side, a Profit to date (Dönem kârı) below zero is **Loss to date** (Dönem zararı) on the owns side. Then both bars stay the same height and every part is a positive amount, as an accountant moves an overdraft to the liabilities. The columns keep each account where the issue puts it, with its minus sign.
- **B:** negative parts are drawn below a zero line. The bars' heights then differ, though their sums are equal, which goes against the issue's "same height".

**2. Profit to date's link.** It comes from Revenue and the ten expense accounts, and the Journal filters by one account.

- **A (chosen):** the Journal's Account filter gets one more choice, **Revenue and expenses** (Gelir ve giderler), which the route reads as those eleven accounts, and Profit to date links to it with `to` the day. Every figure in the columns is then a link, as the issue's third criterion asks.
- **B:** Profit to date isn't a link, as the totals aren't. Profit and loss already shows where profit comes from, month by month.

## Left out

- Comparing two days side by side, financial ratios, exporting or printing (the issue's own list).
- A day before the last 12 months: the route answers any day, but the slider offers only its 12 stops, and an `at` outside them shows today.
- An opening balance or owner's money put in, which would make Cash start above zero: the books have none, and that comes with Settings ([accounting.md](../../specs/accounting.md#decisions), "Cash starts at zero").
- Aged balances (issue #11), its own change.
- No new dependency: the bars use recharts, and the slider is `radix-ui`'s Slider, already a dependency, or a native range input if the plan finds it simpler.

## Constraints (from the issue)

- Every unit test, old and new, under a second on this machine ([testing.md](../../specs/testing.md)), as CI runs on a slower one.
- `npm run check` passes.
- For every stop on the slider, each account's figure matches its balance in `/api/accounting/accounts?on=` that day, and the two sides are equal: a backend test on the sample data checks all 12.
- Clicking a figure lists every entry up to that day.
- On a fresh copy with sample data, the bars and columns are filled for every stop and the page looks like part of the app, checked by eye in both themes and both languages (`ui-check`).

## Area files this change touches

- [accounting.md](../../specs/accounting.md): the route, the Balance sheet page, the Journal's new filter choice, the decisions.
- [spec.md](../../spec.md): the Accounting section, "Not in Ordo yet" and Quality bar item 14, which still say the Balance sheet is coming.
- [testing.md](../../specs/testing.md): the new tests, and the Turkish walk's Balance sheet screen.
- [sample-data.md](../../specs/sample-data.md): what a fresh copy's balance sheet shows.
- [visual-design.md](../../specs/visual-design.md), if the bars need colours beyond the brand's chart series.
