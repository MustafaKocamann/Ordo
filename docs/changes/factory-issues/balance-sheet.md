# Intent: balance sheet

## Problem

Nobody can see what the business owns and owes on a given day, or check for themselves that the books balance.

## Outcome

The Balance sheet page under Accounting shows two columns side by side. On the left, what the business owns: Cash and Receivable. On the right, what it owes and what belongs to the owner: Payable, Tax payable, Owner's equity and profit to date. Each column's total is at the bottom, with a clear sign when the two are equal. Above the columns, two stacked bars of the same height, one for each side, are built from the accounts in their own colours. A slider moves through the last 12 months, stopping at the end of each month and at today. Moving it redraws the bars and the figures for that date, so you can watch the business change month by month and stay in balance. Clicking any figure opens the entries up to that date.

## Constraints

- Every figure comes from the state of the books at the end of the chosen date.
- Profit to date is all revenue minus all expenses up to that date, because the books are never closed.
- If the two sides ever differ, the page says so plainly, with the difference, instead of hiding it.
- The slider works with the keyboard as well as the mouse.
- The bars match the dashboard's charts: the same chart library, the brand's colours in light and dark mode, and the same tooltips.
- All unit tests, old and new, run in under a second on this machine, because CI runs on a much slower one.
- No new dependency unless the plan justifies it.

## Not in this change

- Comparing two dates side by side.
- Financial ratios.
- Exporting or printing the table.

## Success criteria

1. `npm run check` passes.
2. For every date on the slider, each account's figure matches its balance in the books on that date, and the two sides are equal.
3. Clicking a figure lists every entry up to that date.
4. On a fresh copy with sample data, the bars and columns are filled for every month and the page looks like part of the app.
