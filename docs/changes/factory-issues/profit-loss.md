# Intent: profit and loss

## Problem

The dashboard shows sales and cash, but nobody can see whether the business is making a profit or where the money goes.

## Outcome

The Profit and loss page under Accounting opens on a chart of the last 12 months: each month's revenue as one column, expenses stacked beside it by category colour, and a bold line for profit. Below the chart is a table for the chosen period: revenue, each expense category, total expenses, profit, and profit margin as a percentage. A switch chooses month, quarter or year; arrows step back through earlier periods, and every figure shows its change from the period before. Clicking any figure in the chart or the table opens the entries behind it, each linked to its invoice or bill.

## Constraints

- Every figure comes from the books, not worked out again from invoices and bills.
- Revenue counts when an invoice is issued and expenses on their bill date, so the page explains in one line that profit isn't the same as cash.
- Expense categories use the same colours as the spending chart in the dashboard's Money section.
- The chart matches the dashboard's other charts: the same chart library, the brand's colours in light and dark mode, and the same tooltips.
- A change from a period with nothing in it shows as "new", not as a percentage, and nothing divides by zero.
- All unit tests, old and new, run in under a second on this machine, because CI runs on a much slower one.
- No new dependency unless the plan justifies it.

## Not in this change

- Budgets or comparing with a budget.
- A cash-basis view.
- Exporting or printing the table.

## Success criteria

1. `npm run check` passes.
2. Each month's revenue and expenses match that month's entries in the books exactly, and the table adds up.
3. Clicking a figure lists every entry behind it.
4. The month, quarter and year switch and the arrows show the right periods and the right changes from the period before.
5. On a fresh copy with sample data, the chart shows a full year and the page looks like part of the app.
