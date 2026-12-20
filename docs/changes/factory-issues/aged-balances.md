# Intent: aged balances

## Problem

The dashboard shows how much is overdue in total, but not who owes it or for how long. The same goes for what we owe suppliers.

## Outcome

The Aged balances page under Accounting has two views: what customers owe us and what we owe suppliers. Each lists the organizations with an unpaid amount and splits what they owe into buckets: not yet due, 1-30, 31-60, 61-90 and more than 90 days overdue. Each organization has a horizontal bar made of these parts, with colours going from calm to alarm, and the list starts with whoever has the oldest unpaid debt. A total row sits at the bottom. Clicking an organization shows its open invoices or bills, and a date picker shows the balances as they stood on an earlier day.

## Constraints

- Amounts are aged by due date.
- The totals agree with the books: on the chosen date, what customers owe equals Receivable and what we owe equals Payable.
- The buckets use the same colours as the overdue receivables and payables chart in the dashboard's Money section.
- The bars match the dashboard's charts: the same chart library, the brand's colours in light and dark mode, and the same tooltips.
- All unit tests, old and new, run in under a second on this machine, because CI runs on a much slower one.
- No new dependency unless the plan justifies it.

## Not in this change

- Sending statements or reminders.
- Exporting or printing the report.

## Success criteria

1. `npm run check` passes.
2. Each organization's buckets add up to what it owes, and the totals match Receivable and Payable in the books on the chosen date.
3. Tests with fixed dates prove which bucket every invoice and bill falls into, the boundary days included.
4. On a fresh copy with sample data, both views have customers and suppliers in every bucket, and the page looks like part of the app.
