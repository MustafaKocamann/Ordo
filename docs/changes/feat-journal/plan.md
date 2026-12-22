# Plan: journal, ledgers and Accounting panels

How the change in [intent.md](intent.md) gets built, with its [Rulings](intent.md#rulings-21-dec-2026), which replace the intent's text where they differ. The three reports that come after it (profit and loss, balance sheet, aged balances) are not part of this plan; they reuse the pieces built here.

> **For agentic workers:** use superpowers:subagent-driven-development or superpowers:executing-plans to carry this out task by task. Steps use checkboxes (`- [ ]`) for tracking. Read [docs/CODE_STANDARDS.md](../../CODE_STANDARDS.md) first.

**Goal:** the books can be read. Each invoice and bill has an Accounting panel with its entries, the Journal page lists every entry with filters, search and a link to its source, and every account has a ledger with a 12-month balance chart and a running balance.

**Architecture:** all inside `accounting/` (backend and frontend). Two new read-only routes in `reports.py`, `GET /api/accounting/journal` and `GET /api/accounting/accounts/{account}/ledger`, each in one `db.read()`. The existing three routes stay as they are. On the frontend, three shared pieces (`EntryTable`, the account and event words, and the chart parts the dashboard already has) serve the panel, the Journal and the ledger, so the reports that follow can reuse them.

**Where this plan stops:** at Task 8, the spec and STATUS. `ui-check`, the review and [IMPROVE.md](../../IMPROVE.md) come after it.

## Global constraints

- Everything is read only: no route here writes, and nothing outside `db._write_all` changes an entry (the append-only test must still pass).
- `backend/tests/test_books_checks.py` stays as it is; its hash must not change.
- Each unit test, old and new, runs in under a second.
- Debits and credits show in two columns, and each entry shows its totals, which are equal.
- Every route reads in one `db.read()`, and each is in `QUERIES` of `test_reads_one_moment.py`.
- The number of queries a route runs doesn't depend on the number of entries (a test counts them).
- The charts use `recharts`, the brand's colours in both modes and the dashboard's tooltips; a chart is hidden from screen readers and paired with a hidden summary and table.
- No new dependency.
- Every word in English and Turkish, with the glossary's terms; light and dark mode; the brand skill. The Turkish catalog gets the account names in this change.

## The new routes

| Route | Answers |
| --- | --- |
| `GET /api/accounting/journal?account=&from=&to=&q=&events=&kind=&id=&limit=&offset=` | `{total, entries}`: the entries that match, newest first (date, then id), `limit` at a time (1 to 100, default 50) from `offset`. Every filter is optional. `account` keeps entries with a line on it; `from` and `to` are YYYY-MM-DD, both inclusive; `kind` and `id` together keep one invoice's or bill's entries (a panel's); `q` keeps entries whose source label contains it, folded as the tables fold (see `crm/search.py`'s `fold`), plus those whose `event` is in `events` (a comma-separated list the page works out from the words of each event in its own language). Each entry is shaped as `/entries` shapes it (all of its lines, and its source with `exists`). |
| `GET /api/accounting/accounts/{account}/ledger?on=&limit=&offset=` | `{account, on, balance_cents, months, total, lines}`. `months` is 12 items, `{month, balance_cents}`, the balance at the end of each of the 12 months ending with `on`'s month (the last one at `on`). `lines` are the account's lines dated on or before `on`, newest first, `limit` at a time from `offset`, each with its entry's `id`, `entry_date`, `event`, `reverses_id`, `source`, its `debit_cents` and `credit_cents` and `balance_cents`, the account's balance after that line (a window sum in date, entry and line order, so it doesn't depend on the page). `balance_cents` equals the last line's running balance and the account's balance on `on` in `/accounts`. |

An unknown account is the same 404 as the others. A bad date, `limit` or `offset` is a 422 with the field's message ("Choose a date", or "This value isn't valid"); no new message is needed.

## Files to change

**Backend**

| File | Change |
| --- | --- |
| `backend/ordo/accounting/reports.py` | `entries()` keeps its output but its shaping (the lines of each entry in one query, the sources in one query each) moves into `_shape(conn, rows)`, which `journal()` reuses. New `journal(conn, ...) -> dict`, `ledger(conn, account, on, limit, offset) -> dict`, `JournalQuery` and `LedgerQuery` (Pydantic, like `EntriesQuery`), and the two routes. A search reads only each candidate's `id`, `source_label` and `event`, filters them with `fold`, and shapes just the page it returns. |
| `backend/tests/test_accounting_journal.py` | New. The journal route. |
| `backend/tests/test_accounting_ledger.py` | New. The ledger route. |
| `backend/tests/test_reads_one_moment.py` | `QUERIES` gets the two routes (`/api/accounting/journal`, `/api/accounting/accounts/{account}/ledger`), each with a query that makes it run a query. |

**Frontend**

| File | Change |
| --- | --- |
| `frontend/src/ui/chartParts.tsx` | New. `TextAlternative` and the axis style move here from `crm/dashboard/charts.tsx`, which imports them (its second use is the ledger's chart). Nothing else about the dashboard changes. |
| `frontend/src/accounting/api.ts` | New. Types (`Entry`, `Line`, `LedgerLine`, `Ledger`), `useJournal(filters)` (an infinite query: each "Show more" adds a page), `useLedger(account)`, `useSourceEntries(kind, id)`. |
| `frontend/src/accounting/words.ts` | New. `accountName(key)` (the six named ones with `t()`, and `expense_<category>` as the bill category's own name, so no word is added twice), and `describe(entry)`: the entry's sentence, one whole sentence for each of the 8 events, such as "Invoice {{label}} issued", "Bill {{label}} paid", "Payment on {{label}} reversed". `eventsMatching(q)` gives the events whose sentence contains `q` (folded). |
| `frontend/src/accounting/EntryTable.tsx` | New. One entry: its description and date, its source as a link (`/invoices/:id` or `/bills/:id`; the plain label in muted text when `exists` is false), a `reversing` mark on a reversing entry (and the entry it reverses, linked by its id), and a small table of its lines in two columns, Debit and Credit, with the account's name linked to its ledger and the entry's totals under them. |
| `frontend/src/accounting/AccountingPanel.tsx` | New. `AccountingPanel({ kind, id })`: a panel titled "Accounting" with the source's entries as `EntryTable`s in two sections: the document's own (`invoice_issued`, `bill_added` and their reversals) and **Payment** (`invoice_paid`, `bill_paid` and their reversals), a section left out when it has no entries; or an empty state ("No entries yet.") for a draft. |
| `frontend/src/accounting/JournalPage.tsx` | New. The Journal: filters (an account select with the sixteen names, From and To dates, a search box), the list of `EntryTable`s, the count and "Show more". |
| `frontend/src/accounting/LedgerPage.tsx` | New. The ledger at `/accounting/accounts/:account`: the account's name as the heading, its balance today, a back link to the Journal, the 12-month balance chart (an area or line chart, the dashboard's look), and a table of the lines with a running balance and "Show more". |
| `frontend/src/accounting/pages.tsx` | `AccountingPage` for the Journal renders `JournalPage` instead of the coming-soon panel; the other three keep theirs. |
| `frontend/src/routes.tsx` | `/accounting/accounts/:account` renders `LedgerPage`. |
| `frontend/src/billing/invoices/pages.tsx`, `frontend/src/billing/bills/BillPage.tsx` | Add `<AccountingPanel kind="invoice" id={...} />` and `kind="bill"` under the page's last panel. A new unsaved invoice (`/invoices/new`) has none. After Mark as sent, paid, unpaid or a bill's change, the panel's query is invalidated so it shows the new entries. |
| `frontend/src/locales/en.json`, `tr.json` | The words below. |

The words (Turkish in the second column):

| English | Turkish |
| --- | --- |
| Accounting | Muhasebe (already there) |
| Cash, Receivable, Payable, Tax payable, Owner's equity, Revenue | Kasa, Alacaklar, Borçlar, Ödenecek vergi, Özkaynak, Gelir |
| Debit, Credit, Balance, Running balance | Borç, Alacak, Bakiye, Yürüyen bakiye |
| Invoice {{label}} issued | {{label}} nolu fatura kesildi |
| Invoice {{label}} paid | {{label}} nolu fatura ödendi |
| Bill {{label}} added | {{label}} faturası eklendi |
| Bill {{label}} paid | {{label}} faturası ödendi |
| Each of the four above reversed, as "Invoice {{label}} issue reversed" and so on | their Turkish with "geri alındı" |
| Reverses entry {{id}} | {{id}} nolu kaydı geri alır |
| Payment | Ödeme |
| No entries yet. | Henüz kayıt yok. |
| No entries match these filters. | Bu filtrelere uyan kayıt yok. |
| Search the journal | Yevmiye defterinde ara |
| Showing {{shown}} of {{total}} | {{total}} kaydın {{shown}} tanesi gösteriliyor |
| Show more | Daha fazla göster |
| All accounts, From, To | Tüm hesaplar, Başlangıç, Bitiş |
| Balance today, Last 12 months, Ledger | Bugünkü bakiye, Son 12 ay, Defter-i kebir |
| Back to the journal | Yevmiye defterine dön |

The Turkish wording is checked against [languages.md](../../specs/languages.md)'s glossary when it is written, and the glossary is brought in line (the glossary wins where they differ). The bill category names already have their Turkish.

**End to end and baselines**

| File | Change |
| --- | --- |
| `e2e/journal.spec.ts` | New. See Task 7. |
| `e2e/auth.setup.ts` | `SCREENS` gets the ledger route (`/accounting/accounts/cash`), or its first compile makes a test pay for it (a Known trap in REVIEW.md). |
| `e2e/*.spec.ts` (console, keyboard, states, turkish, the dark-mode walk) | The ledger route is added wherever the four Accounting routes are listed. |
| `e2e/__screenshots__` | The invoice, bill and Journal baselines change (a new panel): remade on Windows and on Linux, each changed image looked at. A new `ledger.png`. |

## Order of work

Each task ends with its tests passing and a commit. A choice that departs from this plan or the spec goes into `accounting.md` in the same commit (AGENTS.md, Changes).

### Task 1: the journal route

**Files:** `reports.py`, `test_accounting_journal.py`, `test_reads_one_moment.py`.

- [ ] Write failing tests in `test_accounting_journal.py`: `test_the_journal_lists_every_entry_newest_first` (the sample data's 27, by date then id, with `total` 27); `test_an_account_filter_keeps_entries_with_a_line_on_it_and_all_their_lines`; `test_dates_are_inclusive_and_either_may_be_left_out`; `test_a_source_filter_gives_one_documents_entries` (an invoice with a payment: issue and payment; a deleted bill: its entries, `exists` false); `test_search_finds_a_label_ignoring_case_and_turkish_letters` ("celik" finds a supplier "Çelik …"; "inv-0001" finds `INV-0001`); `test_search_also_finds_the_events_the_page_names` (`events=invoice_paid` with a `q` that matches no label); `test_a_page_is_limit_entries_and_total_counts_them_all` (limit 5, offset 5, offset past the end gives an empty list and the same total); `test_the_queries_dont_grow_with_the_entries` (60 more entries written through `journal.post`: the same number of SELECTs for page one as with 27); `test_a_bad_limit_date_or_account_is_refused` (0, 101, `from=x`, an unknown account); `test_signed_out_the_journal_refuses` (`anon_client`).
- [ ] Add the route to `QUERIES` with `{"q": "a"}`, so the guard checks that a search runs a query.
- [ ] Run `uv run pytest backend/tests/test_accounting_journal.py backend/tests/test_reads_one_moment.py`: they fail on the missing route.
- [ ] Build `_shape`, `journal`, `JournalQuery` and the route. Run the same command: they pass, and `entries()`'s old tests still pass. Commit.

### Task 2: the ledger route

**Files:** `reports.py`, `test_accounting_ledger.py`, `test_reads_one_moment.py`.

- [ ] Write failing tests: `test_every_ledger_ends_at_its_accounts_balance` (the success criterion: for each of the sixteen accounts on the sample data, `ledger.balance_cents`, the first line's `balance_cents` (newest first) and `/accounts` agree); `test_running_balances_are_cumulative_in_date_order` (Receivable after an issue and its payment: the totals and 0); `test_lines_after_the_day_are_left_out` (`on` before the paid date leaves the payment out and the balance matches `/accounts?on=` that day); `test_the_months_are_twelve_month_ends_ending_at_on` (the last equals `balance_cents`, a month with no entries repeats the one before); `test_a_second_page_keeps_the_running_balance` (offset 5's first line's balance is the first page's last line's balance minus that line's debit plus credit); `test_an_unknown_account_is_a_404`; `test_signed_out_the_ledger_refuses`.
- [ ] Add the route to `QUERIES` (`{"on": "2026-11-30"}`, `account` is already filled with `cash`).
- [ ] Run them: they fail. Build `ledger` (one query for the window sum and the page, one for the month-end balances: the balance before the first month plus each month's net, from `monthly()`) and the route. Run them: they pass. Commit.

### Task 3: shared words and the entry table

**Files:** `ui/chartParts.tsx`, `crm/dashboard/charts.tsx`, `accounting/api.ts`, `words.ts`, `EntryTable.tsx`, the locales and their tests.

- [ ] Move `TextAlternative` and `axis` to `ui/chartParts.tsx`; run `npm run test:frontend -- charts`: the dashboard's chart tests still pass unchanged.
- [ ] Write failing tests: `words.test.ts` (`accountName` for all sixteen keys in both languages, the expense ones equal to the bill category's name; `describe` for all 8 events in both languages; `eventsMatching("paid")` gives the paid and paid-reversed events, and Turkish "ödendi" works with İ, ı); `EntryTable.test.tsx` (a source link when it exists and plain muted text when it doesn't; a reversing entry is marked and names what it reverses; debit and credit columns with totals that are equal; the account name links to `/accounting/accounts/<key>`).
- [ ] Run them: they fail. Build `api.ts`, `words.ts` and `EntryTable.tsx`, add the words to both catalogs. Run `npm run test:frontend`: all pass, the catalogs' parity test too. Commit.

### Task 4: the Journal page

**Files:** `JournalPage.tsx`, `pages.tsx`, `journal.test.tsx`.

- [ ] Write failing tests: it lists the entries newest first with "Showing 50 of N" and "Show more" adds the next page; the account select, the dates and the search each send their filter and show "No entries match these filters." when nothing is left; typing in the search waits a moment (as the other searches do) and sends the matching `events`; Turkish shows the Turkish sentences; the page's heading takes focus after a route change.
- [ ] Run them: they fail. Build the page and swap it in `AccountingPage` for the Journal. Run them: they pass. Commit.

### Task 5: the ledger page

**Files:** `LedgerPage.tsx`, `routes.tsx`, `ledger.test.tsx`.

- [ ] Write failing tests: the heading is the account's name; the balance today; the chart has a hidden summary and a table of its 12 months; the table has the running balance and ends (its first row) at the balance; a line links to its source and its account links stay on the ledger; "Show more" adds the next page; an unknown account shows "Page not found"; loads in Turkish.
- [ ] Run them: they fail. Build the page and the route; the chart is `ComposedChart`/`Area` as the dashboard's are, with its tooltip and the brand's colours from `useColors`. Run them: they pass. Commit.

### Task 6: the Accounting panel

**Files:** `AccountingPanel.tsx`, the invoice and bill pages, `panel.test.tsx`, their own tests.

- [ ] Write failing tests: a sent invoice's panel lists its issue entry and has no Payment section; a paid one's lists its issue entry and, under Payment, its payment; after Mark as unpaid the Payment section shows the payment and its reversing entry; a draft shows "No entries yet."; `/invoices/new` has no panel; a bill's changes show the reversal and the new entry; the panel sits under the page's last panel and doesn't change the page's other tests.
- [ ] Run them: they fail. Build the panel, add it to both pages and invalidate its query where the page's actions already invalidate the record. Run `npm run test:frontend`: all pass. Commit.

### Task 7: end to end and the baselines

**Files:** `e2e/journal.spec.ts`, `auth.setup.ts`, the walks, the baselines.

- [ ] Write `journal.spec.ts`: Accounting, Journal shows the sample data's entries newest first; choosing the Cash account narrows them; From and To narrow by date; a search for a supplier finds its bill's entries and a link opens that bill; "Show more" is reached with Tab and adds entries; an account's name opens its ledger, whose last balance equals the balance shown, with the chart visible; an invoice's page shows its Accounting panel with its entries and Mark as unpaid adds the reversal; Turkish and dark mode show their words; no console errors.
- [ ] Add the ledger route to `auth.setup.ts` and to the walks; run `npm run test:e2e -- journal.spec.ts` and the walks: they pass.
- [ ] Remake the Windows light-mode baselines, look at each changed image (only the new panel and the Journal should differ), commit; then run `npm run baselines:linux` with Docker Desktop started, commit its set, and stop Docker Desktop afterwards (STATUS records why). Run `npm test`: everything passes.

### Task 8: the spec and STATUS

- [ ] Write the new routes, the Journal and ledger pages, the panel and the filters into `accounting.md` (Pages, API, Decisions: the ledger up to a day; "Show more"; search done on the server, folded; a payment's entries in its document's panel; the account names now shown), and bring `interface.md`, `billing.md`, `languages.md` (the glossary), `sample-data.md`, `architecture.md` and `spec.md` in line: the Journal is no longer "coming soon", the "not in it yet" list loses the screen that shows the entries.
- [ ] Run `uv run pytest backend/tests --durations=10` and list any test over a second in STATUS.
- [ ] Run `npm run check`: it passes. Push the branch and ask the person for CI's result on its last commit. Record the work, the counts and the durations in `docs/STATUS.md`. Commit.

## Risks

- **The ledger's running balance across pages.** If it were summed in the browser, a second page would start from zero. It is a window sum on the server over the whole account, so it doesn't depend on the page; `test_a_second_page_keeps_the_running_balance` covers it.
- **Search and paging together.** A search that filtered the page already fetched would miss entries on later pages. The server filters first, counts, then slices.
- **A deleted source.** Its entries stay in the books and the Journal; they show its label without a link. On SQLite an old id can come back for a new record (recorded in accounting.md), so `exists` can be true for a different record in local mode only.
- **Queries that grow with the entries.** The lines and the sources are read once each however many entries; a test counts the queries with 87 entries.
- **The dashboard's charts.** Moving two helpers out of `charts.tsx` must change nothing there; its tests and the dashboard baselines stay as they are.
- **A new route's first compile.** Vite compiles the ledger's chart code on first use; it goes in `auth.setup.ts` before any test needs it.

## Review Focus

What the tests above cover but a reviewer should look at hardest, most likely to bite first:

1. **The running balance of a ledger page after the first:** it starts from the account's real balance at that line, not zero, and the newest line's balance equals `/accounts` for that day. Test: `test_every_ledger_ends_at_its_accounts_balance`, `test_a_second_page_keeps_the_running_balance`.
2. **The Journal's search with paging:** a match on page two is found, `total` counts every match, and Turkish letters fold the way the tables do. Test: `test_search_finds_a_label_ignoring_case_and_turkish_letters`, `test_a_page_is_limit_entries_and_total_counts_them_all`.
3. **A deleted invoice's or bill's entries in the Journal and in a ledger:** they show the label with no link, never a link to a page that says "not found". Test: `test_a_source_filter_gives_one_documents_entries`, `EntryTable.test.tsx`.
4. **Reading from one moment:** both routes run all their queries on one `db.read()` connection, including the search's, and a new route that forgets it fails the guard. Test: `test_reads_one_moment.py`.
5. **Nothing writes:** no route or page here changes an entry, the append-only test and the frozen checks still pass, and `test_books_checks.py` is untouched.
6. **The panel after an action:** Mark as unpaid, a bill's change and a delete update the panel without a reload, and a draft shows the empty state. Test: `panel.test.tsx` and `journal.spec.ts`.
7. **Words:** every new English word has its Turkish, and the account names match the glossary. Test: the catalogs' parity test; read `tr.json`'s new entries against `languages.md`.
