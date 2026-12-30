# Aged balances

Issue #11. Depends on the books (journal entries and the Accounting section), which are in.

## Problem

The dashboard shows how much is overdue in total, but not who owes it or for how long. The same goes for what we owe suppliers. The Aged balances page under Accounting only says it's coming.

## Outcome

The Aged balances page (`/accounting/aged-balances`) has two views: what customers owe us (**Receivable**) and what we owe suppliers (**Payable**).

- Each view lists the organizations (or suppliers) with an unpaid amount on the chosen day, and splits what each owes into five buckets by how many days past its due date each document is on that day: **Not yet due** (due on the day or later), **1-30**, **31-60**, **61-90** and **More than 90** days overdue.
- Each row has a horizontal stacked bar of its buckets, coloured from calm to alarm, drawn with recharts as the dashboard's charts are, with the brand's colours in light and dark mode and the same tooltip.
- The list starts with whoever has the oldest unpaid debt: the earliest due date among its open documents, then the larger amount, then the name.
- A total row at the bottom adds up each bucket and the whole; it equals Receivable (or Payable) in the books on that day.
- Clicking an organization shows its open invoices (or a supplier's open bills) on that day, each with its number, dates, days overdue and amount, linked to its page.
- A date picker shows the balances as they stood at the end of an earlier day; today by default.
- English and Turkish, light and dark, the keyboard alone, and a text alternative for the bars.

## How a document is open on a day

The amounts come from the books, so the totals match them by construction:

- An invoice's open amount on day D is its Receivable lines' debits less credits up to D; a bill's is its Payable lines' credits less debits up to D. One grouped query over the journal, by source, in one `db.read()`.
- Only documents with an amount above zero are listed. Each is joined to its record for its organization (or supplier), its number and its due date. A deleted document's entries net to zero, so it never shows.
- Days overdue on D are D less the due date; zero or less is Not yet due. 30 is in 1-30, 31 in 31-60, 60 in 31-60, 61 in 61-90, 90 in 61-90, 91 in More than 90.

## Four decisions, made by the person (30 Dec 2026)

1. **The buckets' colours.** The issue asks for the colours of "the overdue receivables and payables chart in the dashboard's Money section", and the dashboard has no such chart. The buckets go from calm to alarm in brand tokens that are the same in both modes: Not yet due Sea Green, 1-30 Marigold, 31-60 Coral, 61-90 Raspberry, More than 90 `raspberry-deep` (#C42350).
2. **Filling every bucket in the sample data.** Today the open invoices are 8 and 20 days overdue and the open bills up to 15, so 31-60, 61-90 and More than 90 are empty in both views. Three older paid invoices and three older paid bills become unpaid. Revenue and expenses count on the issue and bill dates, so Profit and loss doesn't change; Cash, Receivable and Payable do, so the Balance sheet's sample figures and the status counts in `sample-data.md` change with them.
3. **The documents open in place.** An organization's (or supplier's) name is a disclosure button (`aria-expanded`); its open documents show in a small table under its row, and several can be open at once. No new route.
4. **The day is a native date input, up to today.** Any day up to today, kept in the address as `?on=YYYY-MM-DD` (nothing for today), with a **Today** button to come back, as the Journal's From and To are native date inputs.

Decided by the plan, not asked: the view is kept in the address (`?view=payable`, nothing for Receivable), as two `aria-pressed` buttons in the `.seg` look, as Profit and loss's period is. An invoice whose organization was deleted counts under **No organization** (Kuruluş yok), so the total still matches Receivable. Bills are grouped by supplier the way their numbers are kept unique: the name lower-cased with runs of spaces collapsed, shown as the newest bill's spelling.

## Left out

- Sending statements or reminders.
- Exporting or printing the report.
- A day after today, and comparing two days.
- Partial payments: there are none in Ordo, so a document is open for its whole amount or not at all.

## Constraints (from the issue)

- Amounts are aged by due date.
- The totals agree with the books: on the chosen day, what customers owe equals Receivable and what we owe equals Payable.
- The buckets' colours match the dashboard's, the bars use the same chart library, the brand's colours in both modes and the same tooltips.
- Every unit test, old and new, under a second.
- No new dependency unless the plan justifies it.

## Success criteria (from the issue)

1. `npm run check` passes.
2. Each organization's buckets add up to what it owes, and the totals match Receivable and Payable in the books on the chosen day.
3. Tests with fixed dates prove which bucket every invoice and bill falls into, the boundary days included.
4. On a fresh copy with sample data, both views have customers and suppliers in every bucket, and the page looks like part of the app.

## Area files this change touches

`accounting.md` (the route, the page, the decisions), `interface.md` (the empty and error states table), `languages.md` (the glossary row), `sample-data.md` (the open invoices and bills, and the figures that move with them), `testing.md` (the new tests), `architecture.md` (the new files in the layout), `visual-design.md` (the buckets' colours), `billing.md` if the sample counts are named there, and `docs/spec.md` (the Accounting summary, Not in Ordo yet, quality bar 14).
