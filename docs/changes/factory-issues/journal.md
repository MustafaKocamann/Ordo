# Intent: journal

## Problem

The books are hidden. Nobody can see the entries an invoice or a bill made, or follow an account's balance over time.

## Outcome

Every invoice, payment and bill has an Accounting panel showing the entries it made: each line's account, debit and credit, with reversing entries marked. The Journal under Accounting lists every entry, newest first, with filters for account and date and a search by description or document number, and each entry links to the record it came from. Clicking an account anywhere opens its ledger: a chart of its balance over the last 12 months and every line that touches it, with a running balance.

## Constraints

- Everything here is read only. Entries can't be changed from these pages.
- Debits and credits show the way an accountant expects: in two columns, with each entry's totals equal.
- The Journal and every ledger stay fast with all the entries in the sample data, loading more as you scroll or page.
- The chart matches the dashboard's other charts: the same chart library, the brand's colours in light and dark mode, and the same tooltips.
- All unit tests, old and new, run in under a second on this machine, because CI runs on a much slower one.
- No new dependency unless the plan justifies it.

## Not in this change

- Entering or editing journal entries.
- Exporting the journal.

## Success criteria

1. `npm run check` passes.
2. The Accounting panel on an invoice, payment or bill shows every entry it made, reversing entries included.
3. Each ledger's running balance ends at the account's balance in the books.
4. The filters and search find the right entries.
5. On a fresh copy with sample data, the Journal, the ledgers and the panels are filled and look like part of the app.
