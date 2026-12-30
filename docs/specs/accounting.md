# Accounting

The business's books: a double-entry journal that Ordo keeps in the background, under the invoices and bills, and an Accounting section with four report pages, each account's ledger, and an Accounting panel on every invoice and bill. Part of the [spec](../spec.md); the records the entries come from are in [billing.md](billing.md). Accounting is its own business area, next to the sales CRM and billing: `backend/ordo/accounting/` and `frontend/src/accounting/`. Billing's routes call the journal, so billing imports the journal; the journal reads billing's tables only to open the books, and the reports read them (and billing's date checks) for their sources and their dates. Aged balances also reads the organizations' names, and folds names as the CRM does (`crm/search.py`'s `fold`, `crm/organizations.py`'s `name_key`).

Nobody enters an entry by hand: each one is made by an action on an invoice or a bill, in the same transaction as that action. The Journal, the ledgers and the panels show the entries; Profit and loss shows each month's figures, the Balance sheet what the business owns and owes on a day, and Aged balances what each customer and supplier owes on a day, by how long it's past due. Every page here only reads: nothing on them changes an entry.

## Chart of accounts

Fixed in code (`ACCOUNTS` in `journal.py`, and the same list in `frontend/src/accounting/words.ts`, which `words.test.ts` keeps equal to the backend's by reading `journal.py`), in this order. An account's key is what the API and the entries use; the English name is the key of its translation. `accountName(key)` gives the name in the chosen language: the six named ones from the catalog, and an expense account as its bill category's own name, so no name is translated twice.

| Key | Name | Turkish |
| --- | --- | --- |
| `cash` | Cash | Kasa |
| `receivable` | Receivable | Alacaklar |
| `payable` | Payable | Borçlar |
| `tax_payable` | Tax payable | Ödenecek vergi |
| `owners_equity` | Owner's equity | Özkaynak |
| `revenue` | Revenue | Gelir |
| `expense_<category>` | the bill category's name, such as Rent | the category's Turkish name, such as Kira |

There are ten expense accounts, one for each [bill category](billing.md#bills), with the category's key after `expense_`: `expense_inventory`, `expense_raw_materials`, `expense_shipping`, `expense_utilities`, `expense_rent`, `expense_software`, `expense_equipment`, `expense_professional_services`, `expense_office_supplies` and `expense_other`. A bill has its account without a lookup. `tax_payable` and `owners_equity` stay at zero: there are no taxes and no opening balance yet.

## Data model

### journal_entries

One row for each entry. Written and never changed.

| Column | Type | Rules |
| --- | --- | --- |
| id | INTEGER | primary key |
| company_id | INTEGER NOT NULL → companies, indexed | the company whose books it's in: its source's company |
| entry_date | TEXT NOT NULL, indexed | YYYY-MM-DD: the date the money moved, not the day the entry was written |
| event | TEXT NOT NULL | what happened, from the table below; a reversing entry's is the reversed one's with `_reversed` after it |
| source_kind | TEXT NOT NULL | `invoice` or `bill` |
| source_id | INTEGER NOT NULL | the invoice's or bill's id. No foreign key: the source may be deleted, and its entries stay |
| source_label | TEXT NOT NULL | how the source was named when the entry was written: `INV-0007` for an invoice, `{supplier} {number}` for a bill |
| reverses_id | INTEGER → journal_entries, UNIQUE | set on a reversing entry: the entry it cancels. Unique, so an entry is reversed at most once |
| created_at | TEXT NOT NULL | when the entry was written |
| created_by | TEXT → users, ON DELETE SET NULL | who made the change, or empty for the sample data and for the opening of an old record that has no author |

An index on (`source_kind`, `source_id`) finds a record's entries.

Each company keeps its own books. A line has no company of its own: every balance, report and check joins lines to their entry and keeps to the entry's company.

### journal_lines

| Column | Type | Rules |
| --- | --- | --- |
| id | INTEGER | primary key |
| entry_id | INTEGER NOT NULL → journal_entries, ON DELETE CASCADE, indexed | |
| account | TEXT NOT NULL, indexed | a key from the chart |
| debit_cents | BIGINT NOT NULL | whole cents |
| credit_cents | BIGINT NOT NULL | whole cents; one of the two is zero |

On Postgres, both tables have row level security on, with no policies, like every table (see [architecture.md](architecture.md#decisions)).

### The rules of an entry

`post` writes an entry, and nothing else does. It refuses, with a `ValueError` and nothing written:

- an account outside the chart,
- a negative amount,
- a line with both a debit and a credit,
- debits that don't equal credits.

An entry whose amount is zero isn't written at all (a $0.00 bill makes none). Amounts are whole cents, never floats.

A **live** entry is one that no entry reverses. `reverse` finds the source's live entry for an event and writes its mirror: the same date, the same account lines with debit and credit swapped, `reverses_id` pointing at it. With no live entry it does nothing. A reversal's `created_by` is whoever made the change that caused it, and its `source_label` is the record's label at that moment.

No entry or line is updated or deleted, except by `db._write_all`, which a reset and the first start use to replace everything.

## The entries each action makes

Each is written on the connection of the action's own transaction, with the record as it stands after the change (before it, for a delete). A failure in the journal undoes the change, and a failed change writes no entry: there is never a record without its entry or an entry without its record.

| Action | Event | Date | Debit | Credit |
| --- | --- | --- | --- | --- |
| Mark as sent (invoice) | `invoice_issued` | `issue_date` | Receivable, the total | Revenue, the total |
| Mark as paid (invoice) | `invoice_paid` | `paid_on` | Cash, the total | Receivable, the total |
| Mark as unpaid (invoice) | reverses `invoice_paid` | the reversed entry's | | |
| Delete a sent or paid invoice | reverses `invoice_paid` if it's live, then `invoice_issued` | the reversed entries' | | |
| Add a bill | `bill_added` | `bill_date` | `expense_<category>`, the amount | Payable, the amount |
| Change a bill's amount, category or bill date | reverses `bill_added`, then a new `bill_added` | the old one's, then the new `bill_date` | | |
| Change a paid bill's amount | also reverses `bill_paid`, then a new `bill_paid` | the old one's, then `paid_on` | | |
| Mark as paid (bill) | `bill_paid` | `paid_on` | Payable, the amount | Cash, the amount |
| Mark as unpaid (bill) | reverses `bill_paid` | the reversed entry's | | |
| Delete a bill | reverses `bill_paid` if it's live, then `bill_added` | the reversed entries' | | |

Nothing else makes an entry: a draft invoice, a quote, Copy to new draft, Create invoice, and a change to a bill's number, supplier, due date or notes make none. Only a draft invoice can be changed, so an invoice's total can't change after its issue entry is written.

A paid bill's payment moves with its amount, or Payable would keep the old payment and stop matching the unpaid bills.

## Opening the books

A company whose records came from before the journal has invoices and bills and no entries. `journal.open_books(conn, company_id)` writes, for that company, what each record's actions would have written, in order of id, invoices first and then bills:

- a sent or paid invoice, its `invoice_issued` on its `issue_date`, and a paid one its `invoice_paid` on its `paid_on`;
- each bill, its `bill_added` on its `bill_date`, and a paid one its `bill_paid` on its `paid_on`.

Each entry carries its record's own `created_by` (empty when the record has none). It ends by setting the company's `books_opened_at`.

- The sample company's records end with `open_books`, so the first start, `npm run seed`, `npm run seed:local` and the tests all get the sample data's books. A company set up on screen has its `books_opened_at` set as it's made (see [Companies](companies.md#data-model)).
- `open_books_if_new(conn)` runs at every start, in one `db.write()` transaction after the first-start check, and opens each company whose `books_opened_at` is empty: only the company the migration to companies made from the team's data can be, once. It does nothing when every company has one, so the books are opened once. A start that stops partway writes nothing, and the next one does it again. Every start now opens that one write transaction, even when there's nothing to do.

## API

JSON under `/api/accounting`, behind sign-in like every route.

| Method and path | Purpose |
| --- | --- |
| `GET /api/accounting/accounts?on=YYYY-MM-DD` | Every account in the chart's order, each `{account, balance_cents}`. `on` defaults to today |
| `GET /api/accounting/accounts/{account}/months?from=YYYY-MM&to=YYYY-MM` | The account's debits and credits in each month from `from` to `to`, both inclusive: `{month, debit_cents, credit_cents}`, with zeros for a month that has no entries. At most 120 months |
| `GET /api/accounting/entries?account=&from=&to=` | The entries with a line on the account, dated `from` to `to` (YYYY-MM-DD, both inclusive), newest first (by date, then by id) |
| `GET /api/accounting/journal?account=&from=&to=&q=&events=&kind=&id=&limit=&offset=` | `{total, entries}`: the entries that match, whatever their date, newest first (by date, then by id), `limit` of them (1 to 100, 50 by default) from `offset` (0 or more), and `total`, how many match. Every filter is optional. `account` keeps the entries with a line on it (and gives each all of its lines), and `revenue_and_expenses` the entries with a line on Revenue or on any expense account (only this route takes it: elsewhere it's an unknown account); `from` and `to` are YYYY-MM-DD, both inclusive; `kind` (`invoice` or `bill`) and `id` come together and keep one document's entries, for its panel. `q` keeps the entries whose source label holds it, folded as the tables fold (`crm/search.py`'s `fold`: case, letter marks and the Turkish I ignored), and also those whose `event` is in `events`, a comma-separated list the page works out from its own words; without `q`, `events` keeps nothing apart |
| `GET /api/accounting/accounts/{account}/ledger?on=&limit=&offset=` | `{account, on, balance_cents, months, total, lines}`. `on` defaults to today. `lines` are the account's lines dated on or before `on`, newest first (by date, entry and line), `limit` (1 to 100, 50 by default) from `offset`; each has its entry's `id`, `entry_date`, `event`, `reverses_id` and `source` (as an entry's), its `debit_cents` and `credit_cents`, and `balance_cents`, the account's balance after that line. `balance_cents` is the account's balance on `on`, the newest line's running balance. `months` is 12 items, `{month, balance_cents}`: the balance at the end of each of the 12 months ending with `on`'s month, the last one at `on` |
| `GET /api/accounting/profit-and-loss?from=YYYY-MM&to=YYYY-MM` | Each month from `from` to `to`, both inclusive, with zeros for an empty one: `{month, revenue_cents, expenses}`, where `revenue_cents` is the Revenue account's credits less its debits in the month, and `expenses` has all ten bill categories, in the chart's order, each its expense account's debits less its credits. It takes the same `from` and `to` as the months route, with the same messages and the same limit of 120 months |
| `GET /api/accounting/aged-balances?on=YYYY-MM-DD` | `{on, receivable, payable}`, at the end of `on` (today by default, checked as the ledger's is): what each customer owes us and what we owe each supplier, by how long each document is past its due date. Each view is `{rows, totals}`. A row is `{key, name, organization_id, buckets, total_cents, documents}`: for Receivable an organization (`key` its id as text, or `none` with `name` and `organization_id` null for the invoices whose organization was deleted), for Payable a supplier (`key` its name lower-cased with runs of spaces collapsed, as a bill's number is kept unique; `name` as its newest bill spells it; `organization_id` null). `buckets` has `not_due`, `days_1_30`, `days_31_60`, `days_61_90` and `days_over_90`, each in cents, and `total_cents` their sum; `totals` the same over every row. A document is `{kind, id, label, issue_date, due_date, days_overdue, bucket, amount_cents}`: `label` `INV-0007` or the bill's number, `issue_date` a bill's `bill_date`, `days_overdue` `on` less the due date (zero or less is `not_due`; 30 is in 1-30, 31 in 31-60, 90 in 61-90, 91 in More than 90). Rows come oldest unpaid debt first (the earliest due date among their documents), then the larger total, then the name folded; a row's documents oldest due date first |
| `GET /api/accounting/balance-sheet?on=YYYY-MM-DD` | `{on, days}`: 12 days, oldest first, the last day of each of the 11 months before `on`'s month and then `on` (today by default), each `{day, cash_cents, receivable_cents, payable_cents, tax_payable_cents, owners_equity_cents, profit_cents}` at the end of that day. Cash and Receivable are debit balances; Payable, Tax payable and Owner's equity are credit balances written positive; `profit_cents` is Revenue's credits less its debits, less every expense account's debits less its credits, over every entry up to the day, as the books are never closed. So `cash + receivable` equals the other four whenever the books balance. `on` is checked as the ledger's is |

- Each route reads in one read transaction (`db.read()`), and is in `QUERIES` of `test_reads_one_moment.py`, so a response is one moment of the books: the sixteen balances of the first route always add up to zero, even when a payment is saved while it runs.
- A **balance** is the account's debits minus its credits over the entries dated on or before `on`, in cents. A negative one is a credit balance (Payable and Revenue, as bills and sales add to them).
- An **entry** in the list has `id`, `entry_date`, `event`, `reverses_id`, `created_at`, `created_by`, all of its `lines` (`account`, `debit_cents`, `credit_cents`; not only the one on the account asked for) and its `source`: `kind`, `id`, `label` and `exists`. `exists` is false once the invoice or bill is deleted: the entry keeps its label, and the page has nothing to link to. The lines and the sources are read in one query each, so the number of queries doesn't depend on the number of entries; the journal's and the ledger's tests count them with 60 more entries.
- A ledger's **running balance** is a window sum on the server over every line of the account up to `on`, in date, entry and line order, so a second page carries on from the real balance, not from zero.
- The journal's **search** reads only each candidate's id, label and event, keeps the matches in Python (so it folds the same way on SQLite and Postgres), counts them, and then reads and shapes only the page it returns: a match on a later page is found, and `total` counts every match.
- An unknown account is a 404 "This account doesn't exist." A bad `on`, `from` or `to` is a 422 with the field's message; a missing `from` or `to` of the months or the entries says "This value isn't valid", as any missing field does, and so does a `limit`, `offset`, `kind` or `id` that isn't valid, or a `kind` without an `id` (or the other way round).

| Message | Turkish | Where |
| --- | --- | --- |
| This account doesn't exist. | Bu hesap yok. | an account not in the chart (404) |
| Choose a month | Bir ay seçin | `from` or `to` of the months isn't YYYY-MM |
| Choose a month on or after the start month | Başlangıç ayında veya sonrasında bir ay seçin | `to` before `from` |
| Choose at most 120 months | En fazla 120 ay seçin | more than 120 months from `from` to `to` |
| Choose a date on or after the start date | Başlangıç tarihinde veya sonrasında bir tarih seçin | the entries' or the journal's `to` before `from` (the Journal page never sends one, see [The Journal](#the-journal)) |

A bad `on`, or a bad date for the entries, says "Choose a date", as billing's dates do; so does a ledger's `on` before 1000-01-01, where Profit and loss's earliest period starts too (before 29 Dec 2026 `?on=0999-05-01` was a 500). A ledger's months write the year in four digits, so `on=1000-03-01`'s run from `0999-04`. All five are in `shared/cases.json` and `tr.json`.

## Pages

One sidebar item, **Accounting** (Muhasebe), with the Landmark icon, after Invoices. It opens `/accounting`, which redirects to `/accounting/profit-and-loss`. The item is the current one on all four pages.

| Route | Page (English) | Page (Turkish) |
| --- | --- | --- |
| `/accounting/profit-and-loss` | Profit and loss | Kâr ve zarar |
| `/accounting/balance-sheet` | Balance sheet | Bilanço |
| `/accounting/journal` | Journal | Yevmiye defteri |
| `/accounting/aged-balances` | Aged balances | Yaşlandırılmış bakiyeler |

Each page is its name as the heading, a row of four links to the pages (a `nav` labelled "Accounting", or "Muhasebe", in the `.seg` look, with the current page's link marked `aria-current="page"` and drawn like a chosen option of a segmented control), and under it the report. `AccountingShell` in `pages.tsx` draws the heading and the row for all four. Each report is below: [Profit and loss](#profit-and-loss), [Balance sheet](#balance-sheet), [Aged balances](#aged-balances) and [The Journal](#the-journal).

### Profit and loss

`/accounting/profit-and-loss` (`ProfitLossPage.tsx`, the chart in `ProfitLossChart.tsx`, the period and figure rules in `profitLoss.ts`) shows the business's profit, month by month, from the books.

- **Under the heading**, one line: "Revenue counts when an invoice is sent, and an expense on its bill's date, so profit isn't the cash in the bank." (Gelir fatura gönderildiğinde, gider ise gider faturasının tarihinde sayılır. Bu yüzden kâr, kasadaki para değildir.)
- **The period**, kept in the address as `?period=month|quarter|year&at=2026-11|2026-Q4|2026`. A group labelled "Period" (Dönem) of three buttons, Month, Quarter and Year (Ay, Çeyrek, Yıl), in the `.seg` look with `aria-pressed`; then **Earlier** and **Later** (Önceki dönem, Sonraki dönem), icon buttons with those names, around the period's name ("November 2026", "Q4 2026", "2026"; in Turkish "Kasım 2026", "2026 4. çeyrek", "2026"), which a screen reader hears when it changes. The current period's name says "so far" ("November 2026 so far", "Kasım 2026 (şimdiye kadar)"). A period holds every entry dated in its months, one dated after today included (an invoice issued for later this month), as the Journal's links on its dates do; only the balances stop at today. It opens on the current month; a missing, bad or later `at`, one before the year 1000, or an unknown `period`, gives the current period (an unknown `period` is a month). Switching kind keeps the period around the shown period's last month, never after today's. The earliest period is the one that starts in January 1000 (January 1000, Q1 1000, 1000): there Earlier is `aria-disabled` and a press does nothing, as Later's does at the current period, and the period before counts as nothing, so the table asks for no month before `1000-01`; its column is named as any other ("December 999", "Aralık 999"), since a period's key and months always write the year in four digits (`0999-12`). At the current period Later is `aria-disabled` and a press does nothing; it's never `disabled`, so it keeps its focus. Only its arrow is dimmed (`.icon-btn[aria-disabled]`), so its focus ring stays at full strength. Every change goes through `useAddressParams`, and each press, a month clicked in the chart's too, starts from the period last asked for, not the one drawn: two presses before the page redraws are two steps, and a Later past the current period stays on it.
- **The chart**, "Last 12 months" (Son 12 ay): the 12 months ending with the current one, from one request. Each month has Revenue (Sea Green) and Expenses (Raspberry) columns side by side and Profit as a line in the ink, on one money axis with short, round ticks, with `$0` among them and a line at zero, so a loss goes below it. The page works the ticks out (`moneyTicks` in `ui/chartParts.tsx`): a step of 1, 2 or 5 times a power of ten dollars, the smallest that needs at most six ticks with every tick whole in its own unit (`$500`, `$10k`, `$1M`, never `$10.5k`, `$1.5M` or, in Turkish, `$1,5 Mr`); the sample year's axis runs from `-$10k` to `$30k`. A legend above it names the three. The tooltip gives the month, Revenue, each category with an amount, Expenses and Profit, in the tooltip's ink with the numbers in mono. Clicking a month's columns shows that month (`period=month&at=<month>`); the keyboard reaches any month through the period control. The chart is `aria-hidden`, with a `TextAlternative`: a summary ("Revenue, expenses and profit by month from December 2025 to November 2026.") and a table of the 12 months' Revenue, Expenses and Profit.
- **The table**, captioned with the period's name: columns for the period, the period before and **Change** (Değişim), or **Change so far** (Şimdiye kadarki değişim) for the current period, which compares a period so far with a whole one. Its rows are Revenue (Gelir); an Expenses (Giderler) heading, each bill category with an amount in either period in the chart's order, and Total expenses (Toplam gider); Profit (Kâr) and Profit margin (Kâr marjı). Its figures come from a second request, from the period before's first month to the period's last, so at most 24 months however far back the page goes. Numbers are right-aligned in mono, money in whole dollars (`$12,500`), a loss with its minus sign in the ink. Revenue, Total expenses and Profit are bold, Revenue's linked amount too (a link's own weight is 500); a category and the margin are in the regular weight.
- **The change**: Revenue, a category and Total expenses show a whole percentage with its sign ("+25%", "-13%"), "New" (Yeni) when the period before had nothing, and a dash when both had nothing. Profit shows the difference in dollars with its sign ("+$3,000"), since its sign can flip. The margin is profit as a share of revenue to one decimal, a dash without revenue, and its change is in points ("+12 pts", "+1 pt", "+12 puan"), a count form, so one point is singular, a dash when either period has no revenue. Nothing divides by zero.
- **The entries behind a figure**: Revenue's and each category's amount in the period's column link to the Journal on that account and the period's first and last day (`/accounting/journal?account=revenue&from=2026-11-01&to=2026-11-30`). Totals, profit and the margin come from several accounts and aren't links.
- **Empty**: when the 12 months and the table's months have nothing, a panel says "Each month's revenue, expenses and profit will appear here once you send an invoice or add a bill." (Bir fatura gönderdiğinizde ya da bir gider faturası eklediğinizde her ayın geliri, giderleri ve kârı burada görünür.), with no chart and no table. A period whose table has figures while the last 12 months have none shows the table without a chart.
- **Loading and errors** are as on every screen: a figure that never loaded shows its error, and what's drawn stays when loading again fails.

### Balance sheet

`/accounting/balance-sheet` (`BalanceSheetPage.tsx`, the bars in `BalanceSheetChart.tsx`, the rules in `balanceSheet.ts`) shows what the business owns and owes at the end of a day, from the books, and that the two sides are equal.

- **Under the heading**, one line: "What the business owns and owes at the end of a day, from the books." (İşletmenin bir günün sonunda sahip olduğu ve borçlu olduğu her şey, defterlere göre.)
- **The day**: a slider labelled "Day" (Gün) with 12 stops, the end of each of the 11 months before this one and today, from one request (`/balance-sheet`, so moving it asks for nothing). Above it the day's name, "End of October 2026" or "Today, 18 Nov 2026" (Ekim 2026 sonu, Bugün, 18 Kas 2026), which a screen reader hears when it changes and as the slider's `aria-valuetext`; under the track each month's short name and "Today". It's a native `<input type="range">` with Ordo's own track and thumb (`.range` in `styles.css`): Sea Green up to a round Sea Green thumb, then Sea Mist in light mode and the grid colour in dark, since Chrome's own track is near black on a white panel. The month names sit under the thumb's positions. The arrow keys move it one stop, Page Up and Page Down three, Home and End to the first and last, each from the stop last asked for through `useAddressParams`, so two presses before the page redraws are two stops; a pointer picks a stop as it is. The day is kept in the address as `?at=2026-10`, nothing for today; an `at` that isn't one of the 12 months opens on today.
- **The bars**: two stacked bars of the same height, one per side, under the columns' names, on the dashboard's grid with a money axis from `moneyTicks`. Each part is an account above zero in its colour, in the brand's chart order: Cash Sea Green, Receivable Marigold, Payable Coral, Profit to date Cerulean, with a line of the panel's colour between parts. A figure below zero moves to the other side, as an accountant moves an overdraft: Cash below zero is **Overdrawn cash** (Kasa açığı) on the owes side and Profit to date below zero is **Loss to date** (Dönem zararı) on the owns side, both in Raspberry, the brand's alert colour, so both bars stay the same height and every part is positive. Tax payable and Owner's equity stay at zero, so they draw no part (their colours, the ink and the muted ink, are placeholders until a change gives them amounts). A legend above names the parts drawn, its row keeping its height on a day with none so the columns don't move; the tooltip gives a bar's parts and its total. A day with nothing in the books keeps its axis ($0 to $100k, `axisTicks`, with one empty bar, as recharts draws no axis without one) and says "Nothing in the books at the end of this day" (Bu günün sonunda defterlerde bir şey yok) over it, with no tooltip. The chart is `aria-hidden`, with a `TextAlternative`: "What the business owns and owes: End of February 2026." and a table of each part, its side and its amount.
- **The columns**, two panels side by side: **What the business owns** (Varlıklar), Cash and Receivable, and **What it owes, and the owner's share** (Borçlar ve özkaynak), Payable, Tax payable, Owner's equity and **Profit to date** (Dönem kârı), all revenue less all expenses up to the day, as the books are never closed. Each figure keeps its account's place and its minus sign, in the ink, and links to the Journal on that account up to the day (`/accounting/journal?account=cash&to=2026-10-31`); Profit to date's to `account=revenue_and_expenses`. Each column's total, at the bottom, isn't a link.
- **Balanced or not**, under the columns: "Both sides are equal." (İki taraf eşit.) with a check in Sea Green, or "The two sides differ by $120.00. The books don't balance." (İki taraf arasında $120,00 fark var. Defterler denk değil.) in Raspberry's strong text, the amount to the cent, so a few cents don't read as $0, in the figures' mono face.
- **Empty**: when no stop has a figure, a panel says "What the business owns and owes will appear here once you send an invoice or add a bill." (Bir fatura gönderdiğinizde ya da bir gider faturası eklediğinizde işletmenin sahip olduğu ve borçlu olduğu her şey burada görünür.), with no slider, bars or columns.
- **Loading and errors** are as on every screen.

### Aged balances

`/accounting/aged-balances` (`AgedBalancesPage.tsx`, the bars in `AgedBalancesBar.tsx`, the rules in `agedBalances.ts`) shows what customers owe us and what we owe suppliers at the end of a day, and for how long each invoice or bill has been past due.

- **Under the heading**, one line: "What customers owe us and what we owe suppliers, by how long each invoice or bill has been past due." (Müşterilerin bize ve bizim tedarikçilere olan borcu, her faturanın ve gider faturasının vadesinden bu yana geçen süreye göre.)
- **The view and the day**, in one panel, each under its label and aligned at the top, so the day's message under it moves nothing. A group labelled "View" (Görünüm), by its visible label, of two `aria-pressed` buttons in the `.seg` look on its panel (`.seg.on-panel`, so its track shows against the panel), **What customers owe us** (Müşterilerin borcu) and **What we owe suppliers** (Tedarikçilere borcumuz), kept in the address as `?view=payable`, nothing for the first. A native date input labelled "Day" (Gün), with `max` today, and a **Today** (Bugün) button, `aria-disabled` when the page is on today and the field shows it (`.btn-secondary[aria-disabled]`: its fill goes, keeping its outline, and its words dim on the panel, as `ink-muted` on `secondary` is under 4.5:1 in dark mode; its focus ring stays at full strength). Today also clears what's typed, so on today it takes away a later day typed and its message. The day is kept in the address as `?on=2026-10-03`, nothing for today. An `on` that isn't a real day, one after today or one before the year 1000 opens on today. What's typed stays in the field until it's a day the page shows (a year typed digit by digit reads 0002, then 0020), so the field isn't reset under the typing. A field emptied, as Chrome reports one with a part of the day cleared (or its calendar's Clear), asks for nothing and keeps the day shown, and Today brings it back. A day after today, typed, says "Choose a day up to today" (Bugün veya daha önceki bir günü seçin) under it and asks for nothing. Every change goes through `useAddressParams`, so a view chosen and a day typed before the page redraws are both kept. One request answers both views, so switching asks for nothing; a new day asks again, and the last answer stays drawn (`aria-busy`) until the new one comes.
- **The table**, captioned "What customers owe us at the end of 18 Nov 2026" or "What we owe suppliers at the end of 18 Nov 2026" ({{date}} günü sonunda müşterilerin borcu, {{date}} günü sonunda tedarikçilere borcumuz). Its columns are **Organization** (Kuruluş) or **Supplier** (Tedarikçi), the five buckets, **Not yet due**, **1–30 days**, **31–60 days**, **61–90 days** and **More than 90 days** (Vadesi gelmemiş, 1–30 gün, 31–60 gün, 61–90 gün, 90 günden fazla), each heading with its colour's dot, and **Total**. A row per organization or supplier, in the route's order, oldest unpaid debt first; the invoices whose organization was deleted are a row named **No organization** (Kuruluş yok), in italics. The amounts are to the cent, in mono, right-aligned, so a row's buckets visibly add up to its total; a zero is in the muted ink. At the bottom a **Total** row, which equals Receivable or Payable in the books on the day. A document paid before its own date (an invoice issued for later in the month and paid today, or a bill dated after its payment) is **paid ahead**: the books hold its payment and not yet the document, so it's below zero, with its minus sign, in the bucket of its due date (always Not yet due, as a due date is never before the document's), and counts in its row's and the view's totals. The table is at least 52rem wide; in a narrower panel (1024 wide, or beside Copilot) it scrolls sideways inside its panel, and the page doesn't.
- **The bars**: under each name, a horizontal stacked bar of its buckets above zero, in recharts as the dashboard's charts are, each drawn against the longest row's bar so their lengths compare. A bucket below zero (paid ahead) draws nothing, so a bar can be longer than its row's total. The buckets go from calm to alarm in brand colours that are the same in both modes: Sea Green, Marigold, Coral, Raspberry and `raspberry-deep`, with a line of the panel's colour between parts, and no part narrower than 6px (recharts' `minPointSize`), so an $87.65 bill beside $12,600 still shows. The tooltip, in the dashboard's look (`tooltip` / `tooltip-ink`), gives the row's name, each of its buckets and its total; it's drawn in the page's body at the pointer, turning towards the middle of the window near an edge, as the table's sideways scroll would cut off one drawn inside the chart. A bar sits in a `ChartArea`, hidden from screen readers and never a Tab stop; the table gives every figure in words, so a bar has no text alternative of its own.
- **A row's documents**: the name is a disclosure button (`aria-expanded`, `aria-controls`) that opens the row's invoices or bills on the day under it, in a small table with fixed columns, so two open rows line up ("Open invoices: Alder & Finch", "Açık faturalar: …"; "Open bills: …", "Açık gider faturaları: …"): **Invoice** or **Bill**, linked to its page by its number, **Date**, **Due date**, **Days overdue** (Gecikme (gün)), or "Not yet due" in the muted ink, or "Paid ahead" (Peşin ödendi) for one below zero, and **Amount**, oldest due date first. Several rows can be open at once; switching the view closes them.
- **Empty**: a view with nothing owed on the day says "No customer owed us anything at the end of this day." (Bu günün sonunda hiçbir müşterinin bize borcu yoktu.) or "We owed no supplier anything at the end of this day." (Bu günün sonunda hiçbir tedarikçiye borcumuz yoktu.), with the view and the day still there to change.
- **Loading and errors** are as on every screen: what's drawn stays when loading again fails.

### The Journal

`/accounting/journal` lists every entry in the books, whatever its date, newest first (by date, then by id), 50 at a time. Above the list, in one panel: a search box ("Search the journal"), an **Account** select ("All accounts", the sixteen accounts in the chart's order, and last **Revenue and expenses** (Gelir ve giderler), the entries with a line on Revenue or on any expense account, which the Balance sheet's Profit to date links to), and **From** and **To** dates, both inclusive. Each filter is kept in the address (`?account=&from=&to=&q=`), as the other lists keep theirs, so a refresh or a link keeps them. The From date can't be picked after the To, nor the To before the From (`max` and `min`). A To before the From all the same (typed, or from a link) marks the To field invalid with "Choose a date on or after the From date" (Başlangıç tarihinde veya sonrasında bir tarih seçin) under it, shows "No entries match these filters." and asks the server for nothing, which would refuse it.

- The search waits for typing to pause (150 ms, as the top bar's does) and goes to the server, since the list is paged and a search must see every entry. It finds an entry whose source label (a document number, or a bill's supplier and number) holds the words, folded as the tables fold, and an entry whose sentence holds them: the page works out which events' sentences match in its own language and sends them as `events`.
- Each entry is a panel with its sentence, as in [How an entry reads](#how-an-entry-reads).
- Under the list, "Showing 50 of 214" ({{total}} kaydın {{shown}} tanesi gösteriliyor) and a **Show more** button (Daha fazla göster) that adds the next 50; the first new entry then takes focus, so the keyboard carries on from it. The button is gone once every entry is shown. If the next 50 don't come, a toast says so and the entries shown stay, with the button there to try again; the ledger's Show more does the same.
- The Journal, a ledger and the Accounting panel keep what they show when loading again fails (coming back to the tab, or after a change elsewhere), as every screen does ([interface.md](interface.md#error-states)). Only one whose data never loaded shows its error.
- With no entries: "No entries yet." (Henüz kayıt yok.); with filters that leave none: "No entries match these filters." (Bu filtrelere uyan kayıt yok.).

### An account's ledger

`/accounting/accounts/:account` (an account's key, such as `cash` or `expense_rent`) is the account's ledger. Every account's name on an entry links to it. A key that isn't in the chart shows "Page not found" without asking the server.

- The heading is the account's name, with "Back to the journal" (Yevmiye defterine dön) under it.
- A panel with **Balance today** (Bugünkü bakiye), the account's balance on today, and a chart of **Last 12 months** (Son 12 ay): the balance at the end of each month, the last one today, as an area in Sea Green with the dashboard's grid, axes and tooltip (`ui/chartParts.tsx`). Its money axis has round ticks with `$0` among them, as the dashboard's revenue chart has (`axisTicks`): a credit account's balances below zero end it below `$0`, and a year of zero balances, as an account with no lines yet has, runs it from `$0` to `$100k`. The chart is hidden from screen readers and paired with a hidden summary ("{{account}} at the end of each month from {{from}} to {{to}}.") and a table of the 12 months named "Last 12 months".
- A table named **Ledger** (Defter-i kebir) of the lines dated up to today, newest first: Date, Entry (the entry's sentence, linked to its invoice or bill while it exists), Debit, Credit and **Running balance** (Yürüyen bakiye), the account's balance after that line. Its first row's running balance is the balance today. "Showing 50 of 214" and **Show more** work as on the Journal, and the first new row takes focus.
- With no lines yet: "No entries yet."

### The Accounting panel

Every saved invoice and every bill has a panel titled **Accounting** (Muhasebe) under the page's last panel ([billing.md](billing.md#quote-and-invoice-pages)), with the entries that document made, newest first, read from `/api/accounting/journal?kind=&id=`. There are no payment records (Mark as paid is the payment), so the panel has two sections: the document's own, headed **Invoice** (Fatura) or **Bill** (Gider faturası), with its `invoice_issued` or `bill_added` entries and their reversals, and **Payment** (Ödeme), with its `invoice_paid` or `bill_paid` entries and their reversals. A section with no entries is left out; with none at all, "No entries yet."

### How an entry reads

Each entry is shown as one whole sentence for its event (`describe(entry)` in `words.ts`), with the source's label in it, so Turkish can word each one its own way. A reversing entry's sentence is the reversed one's after "Reversed:", so a search for "paid" finds a payment and its reversal alike.

| Event | English | Turkish |
| --- | --- | --- |
| `invoice_issued` | Invoice {{label}} issued | {{label}} nolu fatura kesildi |
| `invoice_paid` | Invoice {{label}} paid | {{label}} nolu fatura ödendi |
| `bill_added` | Bill {{label}} added | {{label}} gider faturası eklendi |
| `bill_paid` | Bill {{label}} paid | {{label}} gider faturası ödendi |
| `<event>_reversed` | Reversed: invoice {{label}} issued, and so on | Geri alındı: {{label}} nolu fatura kesildi, and so on |

Under the sentence: the date, "Entry {{id}}" (Kayıt {{id}}), the source as a link (its label in muted text once it's deleted), and on a reversing entry a "Reversing" mark (Ters kayıt) and "Reverses entry {{id}}" ({{id}} nolu kaydı geri alır), a link to that entry on the same page. The lines are a table with Account (Hesap), Debit (Borç) and Credit (Alacak) columns, each account's name linked to its ledger, and a Total (Toplam) row whose two sums are equal.

## The checks the books must pass

`backend/tests/test_books_checks.py` holds seven checks over one company's entries and records, and a test for each situation that runs all seven: the sample data, a database opened by `open_books` (with a draft, a sent, a paid and a future-dated invoice, and an unpaid and a paid bill), and the database after each action in [the table above](#the-entries-each-action-makes), through the API.

1. Every entry's debits equal its credits.
2. All debits equal all credits.
3. Receivable equals the totals of the sent invoices, overdue ones included (an overdue invoice is stored as sent).
4. Payable, as a credit, equals the amounts of the bills not paid.
5. Cash equals the totals of the paid invoices minus the amounts of the paid bills.
6. Revenue, as a credit, equals the totals of the sent and paid invoices.
7. Each expense account equals the amounts of its category's bills, paid or not; one with no bills is zero.

Each check is over every entry, whatever its date, so an invoice dated in the future counts in all of them while a balance "on today" leaves its entry out: the reports choose their day, the checks don't. The file is frozen: `scripts/check-frozen.mjs` keeps its hash, and no change may edit it (see [testing.md](testing.md)). When a check fails, the code is wrong. `npm run books:check` runs the same seven checks on every company in the shared database, reading only, so the person can see after a deploy that the real books hold (`npm run books:check:local` on the local file; see [testing.md](testing.md#the-frozen-books-checks)).

On the sample data, Cash today equals the paid invoices' totals minus the paid bills' amounts (`test_cash_today_equals_paid_invoices_minus_paid_bills`).

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **The chart is fixed, in code.** Nobody adds an account in this change, and a fixed list means a bill's account is its category with a prefix, with no lookup and no table to keep right. A test keeps the ten expense keys equal to billing's categories: `journal.py` can't import them, since billing imports the journal.
- **Entries are never changed.** An undone, deleted or changed action is cancelled by a reversing entry, so the books keep their history and a month's figures never move after the month is over. A reversal carries the **date of the entry it reverses**, not today's: the month that took the amount is the month that gives it back, so each month's figures keep matching the records as they were, and a change made today can't alter last month's total twice.
- **A reversal takes the record's label at the time.** A bill whose supplier or number changed along with its amount gets a reversal under the new label. The label is for finding the source in a list; the source's id is what identifies it, and the old entries keep the label they were written with.
- **An entry has no foreign key to its source.** An invoice or a bill can be deleted, and its entries (and the reversals that cancel them) must stay, so the books can still be read. The source's label and id are kept in the entry, and the entries endpoint says whether the source still exists, so a page never links to one that would show "not found".
- **One sidebar item, four linked pages.** The sidebar already holds nine sections; four more would crowd it, and the four reports belong together. A row of links on each page reaches the others.
- **The books are opened once, at start.** The team's Supabase database holds invoices and bills from before the journal, and the books have to cover them from the start. `open_books_if_new` runs in one transaction and is marked by the company's `books_opened_at` (a row in `ordo_meta` before companies, which the migration moved to company 1), so it can't run twice and a start that stops partway leaves nothing. The sample data's books are written by the seed itself, which is why the checks hold on the sample data.
- **Each entry carries its record's author and dates.** The opening writes an old record's entries as its actions would have, dated by the record (`issue_date`, `paid_on`, `bill_date`) and by its `created_by`, so the books don't show an opening day and a person who did nothing.
- **No tax lines yet.** Revenue is credited with an invoice's whole total, and a bill's whole amount is its expense. `tax_payable` stays in the chart at zero for the change that brings taxes.
- **Cash starts at zero.** There's no opening balance and no cash flow chart yet, so the books' Cash is the paid invoices minus the paid bills. The opening balance comes with Settings.
- **Payments and voids are the actions Ordo already has.** There are no payment records: Mark as paid is the payment (on `paid_on`), Mark as unpaid reverses it, and deleting a sent or paid invoice voids it.
- **Seven frozen checks.** An accountant's tests of the books are written once and can't be loosened by the change they'd catch out: a check a change could edit would prove nothing. The three added after the first four (Cash, Revenue and each expense) were approved with one new hash on 21 Dec 2026, and the file now depends on the API's bodies, the status strings, a record in each status in the seed and the fixture names, so a change to any of those needs the person to approve a new hash. Companies needed one: the checks now read one company's books, the fixture makes a company and `open_books` takes it, with no check loosened (approved by the person on 23 Dec 2026, for the change `feat/companies`).
- **The reports read in one read transaction.** The balances are sixteen queries; on Postgres, each on its own would see its own moment, and a payment saved between the Cash and the Receivable queries would show debits that don't equal credits. Like the dashboard's figures (architecture.md, "Reads from one moment"), all three routes use `db.read()`, and a test checks it for each.
- **On SQLite a deleted record's id can come back.** Local mode and the tests use SQLite, which can give a deleted invoice's or bill's id to a new record, so an old entry's `exists` can turn true for a different record. Postgres sequences never reuse an id, so the team's data can't do this. It's recorded, not changed.
- **A reversal reads "Reversed:" before the sentence it reverses.** The plan had "Invoice {{label}} issue reversed" and "Payment on {{label}} reversed"; those hide the reversed event's own word, so a search for "paid" wouldn't find the reversal of a payment. A bill is "gider faturası" in Turkish, as in the glossary, where the plan had "faturası".
- **A ledger lists the lines up to a day, today by default.** Like every balance in the books, so its newest running balance equals the account's balance that day in `/accounts`. The Journal lists every entry whatever its date, an invoice dated in the future included.
- **"Show more", not loading as you scroll.** The Journal and a ledger add 50 at a time with a button, which says "Showing 50 of 214". A button is a Tab stop and works with the keyboard; a list that loads by itself as you scroll would need more care to stay reachable. After it, focus goes to the first new item.
- **The search is done on the server, folded.** The Journal is paged, so a search must see every entry, not the page already loaded. It matches labels the way the tables do, and the page names the events whose sentences match in its own language, since the server doesn't know the words.
- **A payment's entries show in its document's panel.** There are no payment records and no payment page, so an invoice's or a bill's Accounting panel has a Payment section of its own beside the document's own entries. A real payment record with its own page is left out.
- **A To before the From is said on the page, not sent to the server.** The server refuses it with a 422, which the page showed as its crash panel, and typing a year digit by digit into To (0002, 0020, 0202, 2026) sent one for each step (the review, 22 Dec 2026). The page checks the two dates itself, says what's wrong under To and asks for nothing; the server's check stays for any other caller.
- **The Journal's filters are kept in the address**, as the other lists keep their search and filter, so a refresh or a shared link shows the same entries. Each change starts from what was last asked for, not from the address the page last drew, through the hook every list uses (see [interface.md](interface.md#decisions), "One hook changes the address"): on a busy machine a To picked before the page had drawn the From dropped the From (the full end-to-end run, 22 Dec 2026). A test makes both changes with no render between them.
- **Account names are shown now.** The six named ones joined the catalog with this change; an expense account is named as its bill category, whose Turkish was already there.
- **Profit and loss is one route, not eleven calls to the months route.** The page needs Revenue and the ten expense accounts for the same months. Eleven requests would each read their own moment, so a bill saved between them could show in one figure and not in the total. The route reads all eleven in one grouped query, in one `db.read()`, and is in `READS` of `test_company_isolation.py` and `QUERIES` of `test_reads_one_moment.py`. It lives in `profit_loss.py`, as `reports.py` was already past 400 lines (28 Dec 2026).
- **Profit and loss shows Revenue against Expenses, not each category in colour.** Issue #8 asked for expenses stacked by category in the dashboard's spending colours; the dashboard has no spending chart, and ten categories don't fit the brand's five series colours. Each category is in the tooltip and the table (28 Dec 2026).
- **Revenue's columns stay Sea Green in light mode.** On the white panel Sea Green is about 1.8:1, short of 3:1 for a chart's marks; Raspberry and the ink reach 3:1 in both modes. The legend, the tooltip, the table and the `TextAlternative` give every figure in words, so none relies on the colour, and the dashboard's revenue chart uses the same Sea Green. The person chose to keep it over the darker `seaGreenText` (28 Dec 2026).
- **The page asks twice: 12 months for the chart, two periods for the table.** The table never asks for more than 24 months, however far back the page goes, and a quarter or a year is summed on the page from its months, so the endpoint stays one shape (28 Dec 2026).
- **The period buttons are `aria-pressed` buttons, not a radio group.** Each press changes the address at once, as the plan has it; `.seg` draws a pressed button as it draws a chosen option. Later is `aria-disabled` at the current period, never `disabled`, which would drop its focus (interface.md, Keyboard and focus) (28 Dec 2026).
- **The money axis's ticks are worked out on the page, on every chart.** Recharts' own steps can be 3.5k or 4.5k, so on a small range a tick read `$10.5k` (Profit and loss's U3, found by `ui-check` on a local database), and with only a domain it ends the axis at the data's top, which on the dashboard read `$314.4k` on the sample data (the chart follow-ups' U1). Steps of 1, 2 or 5 times a power of ten, each tick whole in its unit, read at a glance. One rule for all three charts (`moneyTicks` and `axisTicks` in `ui/chartParts.tsx`), so a new money axis starts from it rather than from recharts' (29 Dec 2026).
- **The earliest period starts in January 1000.** The address writes a year in four digits, and `?period=year&at=1000` asked the server for `999-01`, which it refused, so the table showed the error panel (Profit and loss's M4). A first period that Earlier stops at keeps every month asked for in four digits; nobody's books go back that far, so the period before it simply has nothing (29 Dec 2026).
- **A press moves from the address, not from the page drawn.** The end-to-end walk lost a Later on a busy machine: the page worked out the next period from the one it had drawn, which was a step behind the address, and wrote the same month again. Each press now gets the period the address last asked for, as the Journal's filters start from it (28 Dec 2026).
- **The balance sheet is one route for 12 days.** The page's slider moves through 12 days, and 12 calls to `/accounts` would each read their own moment and ask again at every move. The route sums every line up to `on` by month and account in one grouped query, in one `db.read()`, and works out the 12 days from it, so moving the slider asks for nothing. It lives in `balance_sheet.py`, as `profit_loss.py` does, and is in `READS` of `test_company_isolation.py` and `QUERIES` of `test_reads_one_moment.py`. Its test checks every day against `/accounts` on the sample data, and both sides equal (30 Dec 2026).
- **The Balance sheet's slider is a native range input.** The plan named `radix-ui`'s Slider, already a dependency. It measures itself with `ResizeObserver`, which the unit tests' jsdom doesn't have, and steps from the value it draws, so two key presses before the page redraws would be one step. A native `<input type="range">` is drawn and voiced by the browser, needs nothing in the tests, and its keys are handled by the page from the stop last asked for, as Profit and loss's buttons are (30 Dec 2026).
- **The Journal has one group of accounts, Revenue and expenses.** The Balance sheet's Profit to date comes from Revenue and the ten expense accounts, and every figure on it links to its entries; the Journal filtered by one account couldn't show them. One more choice in the Account select, `revenue_and_expenses`, keeps those entries and leaves out the payments. Only the Journal takes it, so a ledger or the months of a group that isn't an account can't be asked for (the person's choice, 30 Dec 2026).
- **Aged balances reads what each document owes from the journal.** An invoice's open amount on a day is its Receivable lines' debits less credits up to the day, a bill's its Payable lines' credits less debits, in one query grouped by source, so each view's total is Receivable or Payable in the books on that day by construction: a paid invoice is owed until its `paid_on`, a deleted one's entries net to zero, and a draft has none. A source whose net isn't zero is kept whichever its side, so one paid before its own date shows below zero, paid ahead, and the totals still equal the books: the review found the first version kept only amounts above zero, and left these out (its I1). Refusing a payment before a document's date was the other way; it would have changed billing's rules for a report, and an aged report showing a prepayment as a credit is what accountants expect (the person chose, 30 Dec 2026). Only who and when come from the records: the organization (or supplier), the number and the due date, in one query for the invoices and one for the bills, so three queries whatever the number of documents, in one `db.read()`, in `READS` and `QUERIES`. Its test checks the totals against `/accounts?on=` on each of the Balance sheet's 12 days of the sample data (30 Dec 2026).
- **The buckets' colours go from calm to alarm in brand tokens.** Issue #11 asked for the colours of "the overdue receivables and payables chart in the dashboard's Money section"; the dashboard has no such chart. Sea Green, Marigold and Coral are the brand's chart order, then Raspberry, its alert colour, and `raspberry-deep` for more than 90 days; all five are fixed fills, the same in both modes (the person's choice, 30 Dec 2026).
- **Every bucket has a document in the sample data.** Three older invoices (55, 75 and 135 days past due) and three older bills (33, 70 and 130) were left unpaid in place of adding records: revenue and expenses count on the issue and bill dates, so Profit and loss didn't change, and only Cash, Receivable, Payable and the counts did (the person's choice, 30 Dec 2026; see [sample-data.md](sample-data.md)).
- **A row's documents open in place.** A disclosure button under the row, not a dialog or a page of its own: several can be compared at once, and the keyboard stays in the table (the person's choice, 30 Dec 2026).
- **The day is a native date input, up to today.** Any day, not the Balance sheet's 12 stops, as the issue asks for a date picker; the browser draws its calendar in both themes, as it does the Journal's From and To. **Today** brings it back; nothing after today, as a balance after today would count invoices not yet due as if their dates had come (the person's choice, 30 Dec 2026).
- **Aged balances is to the cent.** The other reports show whole dollars; here a row's five buckets and its total sit side by side, and rounded dollars wouldn't always add up on screen.
- **A bar has no text alternative of its own.** Each figure a bar draws is in its row of the table, in words, so a second table for screen readers would say it twice. The bars are hidden from them and kept out of the Tab order (`ChartArea`), and the page is in `keyboard.spec.ts`'s `CHART_SCREENS`.
- **The reports' queries read the journal, not the records.** A balance is a sum of lines on or before a day, and a month's figures are two sums, so the same entries give both without looking at invoices and bills again.
