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

## Rulings (20 Dec 2026)

The intent was written before it was checked against Ordo, which has no payment records, no taxes, no opening balance and no cash flow chart. The person ruled on each, and where these say otherwise they replace the text above:

- **Payments and voids are today's actions.** Mark as sent issues an invoice (its entry on the invoice's date). Mark as paid is its payment (on `paid_on`), and Mark as unpaid reverses that payment. Deleting a sent or paid invoice voids it: its payment, if any, and its issue are reversed. A draft makes no entry.
- **No tax lines yet.** Revenue is credited with an invoice's whole total, and a bill's whole amount is its expense. Tax payable stays in the chart at zero, for the change that brings taxes.
- **One expense account for each of Ordo's ten bill categories**, not the six above, so every bill has its account without a lookup.
- **No opening balance and no cash flow chart in this change.** Cash starts at zero. The last success criterion becomes: on a fresh copy with sample data, the books' Cash balance today equals the total of the paid invoices minus the total of the paid bills, each paid on or before today. The opening balance comes with the change that adds Settings.
- **"Under a second"** is read as each unit test, old and new, taking under a second, since the whole backend suite already takes about 40 seconds. Any old test over a second is reported, not changed here.

## Area files this change touches

[spec.md](../../spec.md) (the sections, the index), a new [accounting.md](../../specs/accounting.md) (the books' data model, chart of accounts, the entries each action makes, the endpoints, the pages and the decisions), [billing.md](../../specs/billing.md) (each action's entries), [interface.md](../../specs/interface.md) (the sidebar and the routes), [architecture.md](../../specs/architecture.md) (the new area's folders, opening the books at start), [languages.md](../../specs/languages.md) (the glossary), [sample-data.md](../../specs/sample-data.md) and [testing.md](../../specs/testing.md) (the frozen checks file and its guard).
