# Intent: the books

## Problem

Ordo records invoices, payments and bills, but it keeps no books. Nobody can see whether the business is making a profit, what it owns and owes on a given day, or check that the figures add up the way an accountant would expect.

## Outcome

Ordo keeps double-entry books in the background. Every event that moves money makes a journal entry: issuing or voiding an invoice, recording or deleting a payment, adding, changing or deleting a bill, marking it paid or unpaid, and the opening cash balance in Settings. Existing records get their entries too, so the books are complete from day one.

A new Accounting section in the menu holds four pages for the reports to come: Profit and loss, Balance sheet, Journal and Aged balances. For now each one says its report is coming soon. The backend provides what those reports will need: the balance of any account on a given date, each account's totals by month, and the entries behind any figure, each linked to the invoice, payment or bill it came from.

## Constraints

- A fixed chart of accounts: Cash, Receivable, Payable, Tax payable, Owner's equity, Revenue, and one expense account for each expense category (Software, Contractors, Travel, Office, Marketing and Other).
- When an invoice is issued, on its issue date, Receivable is debited with the total; Revenue is credited with the subtotal and Tax payable with the tax. When a payment is made, on the payment date, Cash is debited and Receivable credited.
- When a bill is added, on the bill date, the expense account for its category is debited with the total including tax, and Payable is credited. Ordo doesn't reclaim tax on expenses, so the tax counts as part of the expense. When it's marked paid, on the day it's paid, Payable is debited and Cash credited.
- The opening balance in Settings debits Cash and credits Owner's equity, on its own date.
- Every entry balances: its debits equal its credits to the cent. Amounts are whole cents.
- Entries are never changed or deleted. When something is voided, deleted, changed or undone, a reversing entry cancels the old one and carries the same date as the entry it reverses; a changed bill or opening balance then gets a new entry. So each month's figures keep matching the records.
- An entry is made in the same database transaction as the change that causes it, so there's never a journal entry without its record or a record without its journal entry.
- Each entry records which record it came from, what kind of event it was, and who made the change.
- These four checks run in their own test file (`backend/tests/test_books_checks.py`), and no later change may edit that file: every entry balances; the books as a whole balance; Receivable equals what issued invoices still show as owed; Payable equals the total of unpaid bills.
- The Accounting pages follow the app's design (light and dark mode), and each placeholder says plainly what its page will show.
- All unit tests, old and new, run in under a second on this machine, because CI runs on a much slower one.
- No new dependency unless the plan justifies it.

## Not in this change

- The reports themselves.
- Entering journal entries by hand or changing the chart of accounts.
- Closing the year, tax returns, or reclaiming tax on expenses.
- Bank accounts or reconciling with a bank statement.

## Success criteria

- `npm run check` passes.
- Every issued invoice, payment, void, bill, paid bill and opening balance makes exactly the entries above, and a reversing entry cancels its entry exactly.
- On the sample data, and after every kind of change, Receivable matches the invoices, Payable matches the bills, and the books balance.
- On a fresh copy with sample data, the books' Cash balance today equals the cash balance the dashboard's cash flow chart shows for today.
- The Accounting section appears in the menu with its four pages, and each one says what's coming.
