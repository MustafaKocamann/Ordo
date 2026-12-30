# Aged balances: the plan

Each step is its own commit, with its code, its tests and the spec it changes. The intent is [intent.md](intent.md); the person's four decisions are in it.

## 1. The sample data: every bucket on both sides

In `seed.py`, three older paid invoices and three older paid bills become unpaid. Their days overdue are fixed against today, so they stay in their bucket whatever day the seed runs:

| Record | Dated | Due after | Overdue by | Bucket |
| --- | --- | --- | --- | --- |
| Invoice to organization 2 (INV-0028) | 85 days ago | 30 days | 55 days | 31-60 |
| Invoice to organization 6 (INV-0026) | 105 days ago | 30 days | 75 days | 61-90 |
| Invoice to organization 18 (INV-0022) | 165 days ago | 30 days | 135 days | More than 90 |
| Ledgerly Software LS-77105 | 63 days ago | 30 days | 33 days | 31-60 |
| Packright Materials PR-11688 | 100 days ago | 30 days | 70 days | 61-90 |
| Brightwork Equipment Hire BEH-7310 | 160 days ago | 30 days | 130 days | More than 90 |

With the ones already open (an invoice not yet due and two 8 and 20 days overdue; four bills not yet due and four 3 to 15 days overdue), each view has a document in every bucket. Revenue and expenses count on the issue and bill dates, so Profit and loss is unchanged; the sample books lose six payment entries (147 to 141). Cash, Receivable and Payable move, so in the same commit:

- `sample-data.md`: the counts (1 draft, 1 sent, 5 overdue and 23 paid invoices; 39 paid, 4 unpaid and 7 overdue bills), 141 entries and "Showing 50 of 141", and the Balance sheet paragraph's figures, read from the route on the tests' date (18 Nov 2026, the `client` fixture), not from a dev server. `test_accounting_balance_sheet.py` checks that paragraph against the route, so it fails until they're right.
- The tests that count the sample records' statuses or entries (`test_invoices.py`, `test_bills.py`, the Journal's, the e2e walks that count them), and the frozen checks run unchanged.

## 2. The route

`backend/ordo/accounting/aged_balances.py`, with `GET /api/accounting/aged-balances?on=YYYY-MM-DD` (`OnQuery`, today by default), included in `accounting/__init__.py`.

- One `db.read()`, three queries, whatever the number of documents: the open amount of each source on Receivable and Payable up to `on` (lines joined to their entries, grouped by `source_kind` and `source_id`, kept when above zero: Receivable's debits less credits for an invoice, Payable's credits less debits for a bill); the invoices among them with their organization's name (outer join); the bills among them.
- `{on, receivable, payable}`, each `{rows, totals}`. A row is `{key, name, organization_id, buckets, total_cents, documents}`: an organization's id as its key, `none` for invoices whose organization was deleted (name null), a supplier's folded key for bills (lower-cased, runs of spaces collapsed, as a bill number's key is), named as its newest bill spells it. `buckets` has the five keys `not_due`, `days_1_30`, `days_31_60`, `days_61_90`, `days_over_90`, each in cents; `totals` the same five and `total_cents`. A document is `{kind, id, label, issue_date, due_date, days_overdue, bucket, amount_cents}` (`issue_date` is a bill's `bill_date`), oldest due date first.
- `days_overdue` is `on` less the due date; zero or less is `not_due`, then 1-30, 31-60, 61-90 and 91 or more. The rows come oldest unpaid debt first: the earliest due date among its documents, then the larger total, then the name folded (`crm/search.py`'s `fold`).
- In `READS` of `test_company_isolation.py` and `QUERIES` of `test_reads_one_moment.py`.
- `backend/tests/test_accounting_aged_balances.py`, on fixed dates around 18 Nov 2026: an invoice and a bill at 0, 1, 30, 31, 60, 61, 90 and 91 days past due, each in its bucket; a paid invoice open before its `paid_on` and gone from it; a draft and a deleted invoice never there; an invoice whose organization was deleted under `none`; two bills from one supplier spelt differently in one row; a bill's changed due date moving its bucket; each row's buckets adding up to its total and the documents to the buckets; the order; on the sample data, the totals equal to `/accounts?on=` Receivable and Payable on each of the Balance sheet's 12 days, and every bucket with a row on both sides today; the same number of queries with more documents; a bad `on` (422) and no token (401).

## 3. The page's rules, in `agedBalances.ts`

Pure functions, tested in `agedBalances.test.ts`: the view read from the address (`?view=payable`, anything else Receivable); the day read from it (`?on=`, a bad one, one after today or before the year 1000 giving today); the address a choice writes (today's and Receivable's nothing); the five buckets in order with their names and colours; a row's bar parts (the buckets above zero); the longest row's total, which every bar is drawn against; and the name of a row (No organization for `none`).

## 4. The page

`AgedBalancesPage.tsx` and `AgedBalancesBar.tsx`, in place of the coming-soon panel (`pages.tsx` loses `REPORTS`; `routes.tsx` points the path at the page).

- Under the heading, one line: what customers owe us and what we owe suppliers, by how long each invoice or bill has been due.
- A panel with the view, two `aria-pressed` buttons in the `.seg` look in a group labelled "View" (Görünüm), "What customers owe us" and "What we owe suppliers"; and the day, a native date input labelled "Balances at the end of" with `max` today, and a **Today** button, `aria-disabled` on today. Every change goes through `useAddressParams`.
- A legend of the five buckets in their colours, then a table: the name (a disclosure button, `aria-expanded` and `aria-controls`), the bar, the five buckets and the total, money to the cent in mono, right-aligned, so the buckets visibly add up. Under it a total row. An open row shows its documents under it in a small table: the number linked to its invoice or bill, issued, due, days overdue and amount.
- Each bar is a recharts horizontal stacked `BarChart` with one item, in a `ChartArea`, scaled to the longest row so the lengths compare, in the buckets' colours with a line of the panel's colour between parts, and the dashboard's tooltip (`bg-tooltip`, the row's buckets and total). The table holds every figure in words, so the bars are hidden from screen readers with no table of their own.
- The request is one for both views, so switching asks for nothing; a new day asks again and keeps the last answer drawn while it loads.
- Empty: a view with no rows says so for the day ("No customer owed us anything at the end of this day.", "We owed no supplier anything at the end of this day."), the controls staying. Loading and errors as on every screen; the figures kept when loading again fails.
- `AgedBalancesPage.test.tsx`, with the fake server: today's rows, order, buckets, totals; the view in the address; the day in the address and a new request; Today; a bad or later `on` falling back to today; two changes in one `act` with `fireEvent` (the view, then the day; the day, then Today) both kept; opening and closing a row, its documents and links; No organization; the empty views; the error and kept figures; Turkish.

## 5. End to end

- `e2e/aged-balances.spec.ts`: on the sample data, both views with a row in every bucket, the total equal to Receivable and Payable from `/accounts`, a row opened with its documents and a link to its invoice, and an earlier day from the date input, in the address.
- `e2e/accounting.spec.ts` loses the coming-soon line; `states.spec.ts` the empty view and the error; `keyboard.spec.ts` adds the page to `CHART_SCREENS`; the console and Turkish walks keep it.

## 6. The spec and the records

`accounting.md` (the route, the page, the decisions), `interface.md`, `languages.md`, `visual-design.md`, `testing.md`, `architecture.md`'s layout (both new backend files and the three frontend ones), `docs/spec.md` (the Accounting summary, Not in Ordo yet, quality bar 14). The coming-soon line is searched for in the whole of `docs/` and gone. Then `ui-check` in both themes and both languages, `npm run check`, and `docs/STATUS.md`.

## Review Focus

- The totals: on any day, each view's total equals Receivable or Payable in the books, and a row's buckets add up to its total (the route reads the journal, not the records' status).
- The boundary days: 0, 1, 30, 31, 60, 61, 90 and 91 days past due, on fixed dates.
- Company isolation and one read moment: the route in `READS` and `QUERIES`, three queries whatever the number of documents.
- The address: every control's change starts from the last one asked for (`useAddressParams`), with two changes in one `act`.
- The sample data's change: Profit and loss unchanged, the Balance sheet paragraph and every count read from the tests' date, the frozen checks passing.
- The page in both themes and languages, the bars' colours from calm to alarm, the keyboard alone, and no Tab stop inside a bar.
- No "Coming soon" left anywhere in `docs/`, and the new files in `architecture.md`.
