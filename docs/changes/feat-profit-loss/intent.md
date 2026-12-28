# Profit and loss

Issue #8. Branch `feat/profit-loss`, from `main` after PR #37 (`5dbf1a7`).

## Problem

The dashboard shows sales and cash, but nobody can see whether the business is making a profit or where the money goes. The books already hold every figure: each sent invoice credits Revenue on its issue date, and each bill debits its category's expense account on its bill date ([accounting.md](../../specs/accounting.md)). The Profit and loss page under Accounting still says "Coming soon".

## Outcome

`/accounting/profit-and-loss` shows the business's profit, month by month, from the books.

- **A period, kept in the address.** A Month, Quarter or Year switch (the `.seg` look the Accounting links use), with Earlier and Later arrows that step a period at a time. It opens on the current month. Later stops at the current period, and the current period is marked "so far". The choice is kept in the address (`?period=quarter&at=2026-Q4`), as the Journal's filters are, so a refresh or a link keeps it.
- **A chart of the last 12 months**, ending with the current month. Each month has two columns side by side, Revenue in Sea Green and Expenses in Raspberry, with Profit as a line on the same axis. The tooltip gives the month's revenue, its expenses by category and its profit. Clicking a month chooses it, as the Month period. The chart uses the dashboard's library, grid, axes and tooltip (`ui/chartParts.tsx`), in light and dark mode. It's hidden from screen readers, since the table holds the same figures.
- **A table for the chosen period**, with columns for this period, the period before, and the change:
  - Revenue.
  - Expenses: each bill category with an amount in either period, in the chart of accounts' order, and Total expenses.
  - Profit, which is negative for a loss, and Profit margin, profit as a share of revenue.
- **The change from the period before:**
  - Revenue, a category and Total expenses show a percentage. They show "New" when the period before had nothing, a dash when both periods had nothing, and nothing divides by zero.
  - Profit shows the difference in dollars, since its sign can flip.
  - The margin shows the difference in percentage points, and a dash when either period has no revenue.
  - The current period's change compares a period so far with a whole one, and its heading says so.
- **The entries behind a figure.** Revenue and each category's amount link to the Journal, filtered by that account and the period's dates (`/accounting/journal?account=revenue&from=…&to=…`). There every entry links to its invoice or bill. Totals, profit and the margin come from several accounts and aren't links.
- **One line under the heading** says that revenue counts when an invoice is sent and a bill on its date, so profit isn't the cash in the bank.
- **A company with nothing in its books yet** gets an empty state saying what will appear, not a chart of zeros.
- **One endpoint**, `GET /api/accounting/profit-and-loss?from=YYYY-MM&to=YYYY-MM`, returns each month's revenue and each category's expenses in cents. It reads them in one grouped query on the journal, in one `db.read()`, for the signed-in company only. A reversal nets out in the month of the entry it reverses. The 120-month limit and the 422 messages are the months route's. The page sums the months into quarters and years. It lives in its own file, `accounting/profit_loss.py`, since `reports.py` is already 455 lines.
- **Sample data with a year in it.** Today's sample invoices and bills cover only the last 70 days, so the chart would be empty for nine months. Older invoices and bills are added, all paid and dated 3 to 12 months back: monthly rent, utilities and software, the year's raw materials and shipping, and invoices to the organizations whose deals were won. They're numbered after today's records, so INV-0001 to INV-0008 and today's bills keep their numbers, and the books are opened from them as now.
- English and Turkish, with every new word in the catalogs.

## Constraints

- Every figure comes from the books, not worked out again from invoices and bills. Each month's revenue and expenses equal that month's journal lines exactly, reversals included.
- One company's entries never count in another's figures. A negative test with two companies proves it.
- No new dependency: `recharts` draws the chart, and the Journal lists the entries.
- The chart's colours are the brand's: `tokens.ts`, checked against the light and dark panels. They come with a legend and the tooltip, so no figure relies on colour alone.
- The seven frozen books checks stay as they are. If the sample data needs a new hash, the person approves it first.

## Not in this change

- Budgets, or comparing against one.
- A cash-basis view, or cash flow.
- Exporting or printing the table.
- A custom date range, or comparing with the same period a year earlier.
- Taxes. `tax_payable` stays at zero.
- Profit on the dashboard, and a Copilot tool for it.
- The Balance sheet (#9) and Aged balances (#11), which keep saying "Coming soon".
- Splitting `reports.py`, which isn't needed for this change.

## Where it departs from issue #8

The issue was written before the books, companies and import were built. Three of its lines don't fit today's Ordo:

- **"Expenses stacked beside it by category colour", "the same colours as the spending chart in the dashboard's Money section".** The dashboard has no Money section and no spending chart. Ten categories don't fit the brand's five series colours: a sixth colour would be made up, and colouring the largest four would repaint a category as the ranking changed. The chart shows Revenue against Expenses, with each category in the tooltip and the table.
- **"Clicking any figure opens the entries behind it".** It does for revenue and each category, through the Journal. A total, the profit and the margin each come from several accounts, which the Journal doesn't filter by.
- **"All unit tests run in under a second".** Ordo's rule is that a backend test fails at 5 seconds, and that rule stays.

## Area files

- `accounting.md`: the page, the endpoint, the rules for the change, and the decisions.
- `sample-data.md`: the year of invoices and bills.
- `spec.md`: the Accounting section, "Not in Ordo yet" (Reports) and the Quality bar.
- `architecture.md`: `profit_loss.py` in the repo layout.
- `languages.md`: the glossary (profit margin, "so far").
- `testing.md`: the new tests.

## Success criteria

1. `npm run check` passes, and CI passes on the branch's last commit.
2. Each month's revenue and each category's expenses equal that month's lines in the books, reversals included, and the table adds up: Total expenses is the sum of the categories, and Profit is Revenue less Total expenses.
3. Another company's entries never appear in the figures.
4. Month, Quarter and Year, and Earlier and Later, show the right periods and the right changes, with "New", the dash, dollars for profit and points for the margin where the rules say.
5. Revenue and a category's amount open the Journal on exactly the entries behind them.
6. Signed in to the sample company, the chart shows a full year with shape, in light and dark mode, in English and Turkish, and the page looks like part of the app. It's reached and used by keyboard, and the console stays clean.
