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

## Rulings (21 Dec 2026)

The intent was written before it was checked against what the books and the app have today. The person approved each on 21 Dec 2026. They replace the text above where they differ:

- **A payment has no page of its own, so its entries show in a separate Payment section of its invoice's or bill's Accounting panel.** There are no payment records: Mark as paid is the payment (see [accounting.md](../../specs/accounting.md#decisions)). The panel groups the entries in two sections: the invoice's or bill's own (issue, or added) and **Payment** (the payment and its reversals), so "every invoice, payment and bill" is covered by two panels with the payment shown apart. A real payment record with its own page is left out.
- **A ledger lists the lines dated up to a day, today by default.** Like every balance in the books, so the last running balance equals the account's balance that day (`/api/accounting/accounts?on=`). The Journal lists every entry whatever its date, an invoice dated in the future included.
- **"Loading more" is a button, "Show more".** It adds the next 50 and says "Showing 50 of 214". A button is a Tab stop and works with the keyboard; scrolling that loads by itself would need more care to stay reachable.
- **The Journal's search finds a document number, a supplier or the words of an entry's description**, in either language and with Turkish letters folded as in the tables (`I`, `İ`, `ı` and `i` alike). The server does the filtering, since the Journal is paged and a search must see every entry.
- **Account names are shown for the first time**, so the glossary's names (Cash to Owner's equity, and each expense account's category name) join `tr.json` here, as [languages.md](../../specs/languages.md) says.

## Area files this change touches

[accounting.md](../../specs/accounting.md) (the new endpoints, the pages, the panel, the decisions), [interface.md](../../specs/interface.md) (the routes and the empty states), [billing.md](../../specs/billing.md) (the Accounting panel on an invoice's and a bill's page), [languages.md](../../specs/languages.md) (the account names and the entry sentences), [sample-data.md](../../specs/sample-data.md) (what the Journal shows on a fresh copy), [architecture.md](../../specs/architecture.md) (the folders), [testing.md](../../specs/testing.md) if a check changes, and [spec.md](../../spec.md) (the Accounting section and "not in it yet").
