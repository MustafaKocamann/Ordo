# Plan: the books

How the change in [intent.md](intent.md) gets built, with its [Rulings](intent.md#rulings-20-dec-2026) of 20 Dec 2026, which replace the intent's text where they differ. The other intents in this folder (profit and loss, balance sheet, journal, aged balances, quote to invoice) come after this one and aren't part of this plan.

> **For agentic workers:** use superpowers:subagent-driven-development or superpowers:executing-plans to carry this out task by task. Steps use checkboxes (`- [ ]`) for tracking. Read [docs/CODE_STANDARDS.md](../../CODE_STANDARDS.md) first.

**Goal:** Ordo keeps double-entry books in the background for every invoice and bill, and shows an Accounting section with four pages that say their reports are coming.

**Architecture:** a new business area, `backend/ordo/accounting/` and `frontend/src/accounting/`, as [architecture.md](../../specs/architecture.md) says a new area is. Billing's routes call the journal's posting functions on the connection they already hold, so an entry is written in the same transaction as its change. The chart of accounts is fixed in code; entries and their lines are two new tables, written and never changed. The books are opened once, from the records already there, by the seed and at start.

**Where this plan stops:** at Task 7, the spec and STATUS. `ui-check`, the review and [IMPROVE.md](../../IMPROVE.md) come after it.

## Global constraints

- Every entry balances to the cent: its debits equal its credits. Amounts are whole cents (`BIGINT`), never floats.
- Entries are never updated or deleted, except when a reset or the seed replaces all data (`db._write_all`). A change is undone by a reversing entry with the same date as the entry it reverses.
- An entry is written on the same connection, in the same `db.write()` transaction, as the change that causes it.
- Each entry records its source (`invoice` or `bill`, its id and its label), its event, and who made the change (`users.id`, or null for the sample data and the opening).
- `backend/tests/test_books_checks.py` holds the four checks, and no later change may edit it: a lint check guards its contents.
- Each unit test, old and new, runs in under a second (Rulings).
- No new dependency.
- Every word in English and Turkish, with the glossary's terms; light and dark mode; the brand skill.

## Chart of accounts

Fixed, in this order, each with a key and an English name (the name is the key of its translation):

| Key | Name | Turkish |
| --- | --- | --- |
| `cash` | Cash | Kasa |
| `receivable` | Receivable | Alacaklar |
| `payable` | Payable | Borçlar |
| `tax_payable` | Tax payable | Ödenecek vergi |
| `owners_equity` | Owner's equity | Özkaynak |
| `revenue` | Revenue | Gelir |
| `expense_<category>` | the category's name, such as Rent | the category's Turkish name |

There are ten expense accounts, one for each bill category in [billing.md](../../specs/billing.md#bills), with the same keys after `expense_`. `tax_payable` and `owners_equity` stay at zero in this change.

## The entries each action makes

| Action | Event | Date | Debit | Credit |
| --- | --- | --- | --- | --- |
| Mark as sent (invoice) | `invoice_issued` | `issue_date` | Receivable, total | Revenue, total |
| Mark as paid (invoice) | `invoice_paid` | `paid_on` | Cash, total | Receivable, total |
| Mark as unpaid (invoice) | reverses `invoice_paid` | the reversed entry's | | |
| Delete a sent or paid invoice | reverses `invoice_paid` if live, then `invoice_issued` | the reversed entries' | | |
| Add a bill | `bill_added` | `bill_date` | `expense_<category>`, amount | Payable, amount |
| Change a bill's amount, category or bill date | reverses `bill_added`, then a new `bill_added`; if it's paid and the amount changed, the same for `bill_paid`, on its `paid_on` | | | |
| Mark as paid (bill) | `bill_paid` | `paid_on` | Payable, amount | Cash, amount |
| Mark as unpaid (bill) | reverses `bill_paid` | the reversed entry's | | |
| Delete a bill | reverses `bill_paid` if live, then `bill_added` | the reversed entries' | | |

A reversing entry's event is the reversed one's with `_reversed` after it, and its lines swap debit and credit. A *live* entry is one no entry reverses. A change to a bill's number, supplier, due date or notes makes no entry; neither does anything done to a draft invoice, a quote, Copy to new draft or Create invoice. An entry whose amount is zero isn't written.

## Files to change

**Backend**

| File | Change |
| --- | --- |
| `backend/ordo/accounting/__init__.py` | New. `router = APIRouter(prefix="/api")` including `reports.router`, as `billing/__init__.py` does. |
| `backend/ordo/accounting/tables.py` | New. `journal_entries`: `id`, `entry_date` (String, not null, index), `event` (String, not null), `source_kind` (String, not null), `source_id` (Integer, not null, no foreign key: the source may be deleted), `source_label` (String, not null: `INV-0007`, or a bill's supplier and number), `reverses_id` (Integer → `journal_entries.id`, unique, nullable), `created_at` (String, not null), `created_by` (String → `users.id`, ON DELETE SET NULL); an index on (`source_kind`, `source_id`). `journal_lines`: `id`, `entry_id` (Integer → `journal_entries.id`, ON DELETE CASCADE, not null, index), `account` (String, not null, index), `debit_cents` and `credit_cents` (BigInteger, not null, one of them zero). |
| `backend/ordo/accounting/journal.py` | New. `ACCOUNTS: tuple[str, ...]` in the chart's order, the ten expense keys written out (no import from `billing`: billing imports this module). `Source(NamedTuple)`: `kind: str`, `id: int`, `label: str`. `post(conn, *, entry_date: str, event: str, source: Source, lines: list[tuple[str, int, int]], user_id: str \| None) -> int \| None`, which raises `ValueError` for an unbalanced entry or an account not in `ACCOUNTS`, and writes nothing for a zero amount. `reverse(conn, *, source: Source, event: str, user_id: str \| None) -> None`, a no-op with no live entry. One function per action, each `(conn, record: dict, user_id: str \| None) -> None` with the record as `_get` returns it: `invoice_issued`, `invoice_paid`, `invoice_unpaid`, `invoice_deleted`, `bill_added`, `bill_paid`, `bill_unpaid`, `bill_deleted`; and `bill_changed(conn, old: dict, new: dict, user_id: str \| None) -> None`. The routes pass `user.id`. `open_books(conn) -> None`: the entries for every record already there, then the `ordo_meta` row `books_opened_at`; `open_books_if_new(conn) -> bool`, which runs it only without that row. |
| `backend/ordo/accounting/reports.py` | New. `balance(conn, account, on) -> int` (debits minus credits on or before `on`); `monthly(conn, account, start, end) -> list[dict]` (`month`, `debit_cents`, `credit_cents` for every month from `start` to `end`, `YYYY-MM`, zero months included, at most 120); `entries(conn, account, start, end) -> list[dict]` (each with its lines and its `source`: `kind`, `id`, `label` and `exists`). Routes, under `/accounting`: `GET /accounts?on=` (every account in order with `balance_cents`, `on` defaulting to today), `GET /accounts/{account}/months?from=&to=`, `GET /entries?account=&from=&to=`. An unknown account is a 404 "This account doesn't exist."; a bad date or month, or more than 120 months, a 422 with the field's message. |
| `backend/ordo/migrations/versions/0004_accounting.py` | New. The two tables and their indexes as in `tables.py`, row-level security on each on Postgres, as 0003 does. |
| `backend/ordo/db.py` | `upgrade()` also imports `ordo.accounting.tables`, so `create_all` makes them on SQLite. |
| `backend/ordo/main.py` | The accounting router behind `current_user`, as billing's. In `lifespan`, after `ensure_initialized`, `open_books_if_new` in a `db.write()`: a database from before this change gets its entries once. |
| `backend/ordo/seed.py` | `build()` ends with `journal.open_books(conn)`, so the first start, `npm run seed` and the tests get the sample books. |
| `backend/ordo/billing/invoices.py` | `send_invoice`, `pay_invoice`, `unpay_invoice` and `delete_invoice` call their journal function on the same `conn` with the record after the change (before it, for a delete). `delete_invoice` takes `user: CurrentUser`. |
| `backend/ordo/billing/bills.py` | Likewise for `create_bill`, `update_bill` (`bill_changed` with the old and new record), `_set_paid` and `delete_bill`, which takes `user: CurrentUser`. |

**Tests and the guard**

| File | Change |
| --- | --- |
| `backend/tests/test_books_checks.py` | New, then frozen. The four checks as functions over a connection (every entry balances; all debits equal all credits; Receivable over all entries equals the totals of sent and overdue invoices; Payable equals the amounts of unpaid bills), and one test per situation that runs all four: the sample data; a database opened by `open_books`; and after each action in the table above, through the API. |
| `backend/tests/test_journal.py` | New. Each action's exact entries, the reversals, the zero amount, the unbalanced and unknown-account refusals, the opening, the rollback. |
| `backend/tests/test_accounting_reports.py` | New. The three endpoints, their refusals, and the Cash criterion. |
| `backend/tests/test_migrations.py` | 0004 on a database with billing records loses none; the schema still equals `metadata`. |
| `scripts/check-frozen.mjs` | New, run by `npm run lint`. The SHA-256 of `backend/tests/test_books_checks.py`, with `\r` taken out first (Windows checks out CRLF, CI LF), must equal the one written in the script; otherwise it fails with "test_books_checks.py is frozen: no change may edit it (docs/specs/testing.md)." The hash is written once, in Task 2. |

**Frontend**

| File | Change |
| --- | --- |
| `frontend/src/accounting/pages.tsx` | New. `AccountingPage({ report })` for `"profit-and-loss" \| "balance-sheet" \| "journal" \| "aged-balances"`: its name as the `h1`, a row of four links (`nav` labelled "Accounting", the current one with `aria-current="page"`), and an `EmptyState` with its coming-soon line. |
| `frontend/src/routes.tsx` | `accounting` redirects to `accounting/profit-and-loss`; the four paths render `AccountingPage`. |
| `frontend/src/ui/AppLayout.tsx` | One sidebar item, "Accounting", `to: "/accounting"`, icon `Landmark`, after Invoices. One item, not four, so the sidebar stays short; the four pages are reached from the row of links. |
| `frontend/src/locales/en.json`, `tr.json` | The words below. |

The coming-soon lines, exactly:

| Page | English | Turkish |
| --- | --- | --- |
| Accounting | Accounting | Muhasebe |
| Profit and loss | Coming soon: what the business earned and spent each month, and the profit or loss that leaves. | Yakında: işletmenin her ay kazandığı ve harcadığı, ve geriye kalan kâr ya da zarar. |
| Balance sheet | Coming soon: what the business owns and owes on any day you choose. | Yakında: işletmenin seçtiğiniz bir günde sahip olduğu ve borçlu olduğu her şey. |
| Journal | Coming soon: every entry in the books, newest first, each linked to its invoice or bill. | Yakında: defterdeki her kayıt, en yenisi önce, her biri kendi faturasına bağlı. |
| Aged balances | Coming soon: what customers owe us and what we owe suppliers, by how long it has been due. | Yakında: müşterilerin bize ve bizim tedarikçilere olan borcu, vadesinden bu yana geçen süreye göre. |

The page names in Turkish: Kâr ve zarar, Bilanço, Yevmiye defteri, Yaşlandırılmış bakiyeler.

**End to end:** `e2e/accounting.spec.ts` (new), and the four routes added wherever `console.spec.ts`, `keyboard.spec.ts`, `turkish.spec.ts`, `states.spec.ts` and the dark-mode walk list the screens. The sidebar changes every screen, so the light-mode baselines are remade on Windows and then on Linux with `npm run baselines:linux`, plus a new `accounting.png`.

## Order of work

Each task ends with its tests passing and a commit. A choice that departs from this plan or the spec goes into the area file in the same commit (AGENTS.md, Changes).

### Task 1: the tables and posting

**Files:** `accounting/__init__.py`, `tables.py`, `journal.py` (`ACCOUNTS`, `Source`, `post`, `reverse`), `0004_accounting.py`, `db.py`; `test_journal.py`, `test_migrations.py`.

- [ ] Write failing tests in `test_journal.py`: `test_post_writes_a_balanced_entry_with_its_source_and_author`; `test_post_refuses_an_unbalanced_entry` (`ValueError`, nothing written); `test_post_refuses_an_account_outside_the_chart`; `test_post_writes_nothing_for_a_zero_amount` (returns `None`); `test_reverse_swaps_debit_and_credit_on_the_same_date` (event `invoice_paid_reversed`, `reverses_id` set); `test_reverse_without_a_live_entry_does_nothing`; `test_the_expense_accounts_match_the_bill_categories` (`ACCOUNTS[6:]` equals `"expense_" +` each of `bills.CATEGORIES`, in order).
- [ ] Write failing tests in `test_migrations.py`: `test_the_accounting_migration_keeps_the_billing_records` (upgrade to 0003, insert a bill, upgrade to head: the bill is there, `journal_entries` is empty, the schema equals `metadata`).
- [ ] Run `uv run pytest backend/tests/test_journal.py backend/tests/test_migrations.py`: they fail on the missing module.
- [ ] Build the tables, the migration, `post` and `reverse`, and import the tables in `db.upgrade`.
- [ ] Run the same command: they pass. Commit.

### Task 2: the actions write their entries, and the frozen checks

**Files:** `journal.py` (the nine action functions), `billing/invoices.py`, `billing/bills.py`; `test_journal.py`, `test_books_checks.py`, `scripts/check-frozen.mjs`, `package.json` (lint).

- [ ] Write failing tests in `test_journal.py`, through the API with the `client` fixture, one per row of [the entries each action makes](#the-entries-each-action-makes), each asserting the exact lines, dates, events and `created_by`: for example `test_sending_an_invoice_debits_receivable_and_credits_revenue_on_its_date`, `test_deleting_a_paid_invoice_reverses_its_payment_then_its_issue`, `test_changing_a_paid_bills_amount_moves_both_its_entries`, `test_changing_a_bills_notes_makes_no_entry`, `test_editing_a_draft_invoice_makes_no_entry`, `test_paying_unpaying_and_paying_again_leaves_one_live_payment` (for an invoice and for a bill).
- [ ] Write failing `test_a_failed_entry_leaves_the_change_undone`: with `journal.post` made to raise, `POST /api/invoices/{id}/send` fails and the invoice is still a draft.
- [ ] Write `test_books_checks.py` with the four checks and its situations. Run it: the situations after an action fail.
- [ ] Add the journal calls to the billing routes. Run `uv run pytest backend/tests`: all pass.
- [ ] Write `scripts/check-frozen.mjs` with the file's hash, add it to the `lint` script, and run `npm run lint`: it passes; change one character in the checks file and it fails; put it back. Commit.

### Task 3: opening the books

**Files:** `journal.py` (`open_books`, `open_books_if_new`), `seed.py`, `main.py`; `test_journal.py`.

- [ ] Write failing tests: `test_open_books_writes_the_entries_of_the_records_already_there` (a sent, a paid and a draft invoice, an unpaid and a paid bill, written straight to the tables: exactly the five entries, dated as the table says, `created_by` from the record); `test_open_books_if_new_runs_once` (a second call writes nothing); `test_the_sample_data_has_its_books` (after `seed.build`, `books_opened_at` is set and the four checks pass, through `test_books_checks.py`'s situation); `test_a_start_on_a_database_from_before_opens_its_books` (the lifespan on a database with invoices and no `books_opened_at`).
- [ ] Run them: they fail. Build `open_books`, call it from `seed.build` and `open_books_if_new` from `lifespan`. Run `uv run pytest backend/tests`: all pass. Commit.

### Task 4: what the reports will read

**Files:** `reports.py`, `accounting/__init__.py`, `main.py`; `test_accounting_reports.py`.

- [ ] Write failing tests: `test_every_account_is_listed_in_order_with_its_balance`; `test_a_balance_counts_entries_on_or_before_the_day`; `test_months_include_the_empty_ones`; `test_more_than_120_months_is_refused`; `test_an_unknown_account_is_a_404`; `test_a_bad_date_is_a_422`; `test_entries_link_to_their_source_and_say_when_it_is_gone` (a deleted bill's entries keep its label, `exists` false); `test_signed_out_every_accounting_route_refuses` (with `anon_client`); and the success criterion `test_cash_today_equals_paid_invoices_minus_paid_bills` on the sample data.
- [ ] Run them: they fail. Build the queries and routes. Run them: they pass. Commit.

### Task 5: the Accounting pages

**Files:** `accounting/pages.tsx`, `pages.test.tsx`, `routes.tsx`, `AppLayout.tsx`, `en.json`, `tr.json`.

- [ ] Write failing tests in `pages.test.tsx`: each of the four paths shows its name as the heading and its coming-soon line, in English and in Turkish; `/accounting` lands on Profit and loss; the current link has `aria-current="page"`; the sidebar's Accounting item is current on every accounting page. Update `AppLayout.test.tsx` for the new item.
- [ ] Run `npm run test:frontend`: they fail. Build the pages, routes, item and words. Run it again: all pass, the catalogs' parity test included. Commit.

### Task 6: end to end and the baselines

**Files:** `e2e/accounting.spec.ts`, the walks named above, the baselines.

- [ ] Write `accounting.spec.ts`: from the dashboard, Accounting in the sidebar opens Profit and loss; Tab reaches each of the four links and Enter opens it, with the focus on its heading; in Turkish and in dark mode each page shows its Turkish words; no console errors. Add the four routes to the walks.
- [ ] Run `npm run test:e2e -- accounting.spec.ts` and the walks: they pass.
- [ ] Remake the Windows light-mode baselines, look at each changed one (only the sidebar should differ), commit, then run `npm run baselines:linux` with Docker Desktop started and commit its set. Run `npm test`: everything passes.

### Task 7: the spec and STATUS

- [ ] Write `docs/specs/accounting.md` from this plan's chart, entries table, endpoints, pages and the Rulings, with its Decisions (a fixed chart in code; entries never changed, reversals dated as what they reverse; one sidebar item with four linked pages; no foreign key from an entry to its source; the books opened once at start). Add its row to the index in `spec.md`, and Accounting to its sections.
- [ ] Update [billing.md](../../specs/billing.md) (each action's entries, by link to accounting.md), [interface.md](../../specs/interface.md) (the sidebar item, the five routes), [architecture.md](../../specs/architecture.md) (the area's folders, `open_books_if_new` at start), [languages.md](../../specs/languages.md) (the glossary rows above), [sample-data.md](../../specs/sample-data.md) and [testing.md](../../specs/testing.md) (the frozen file and `check-frozen.mjs`).
- [ ] Run `uv run pytest backend/tests --durations=10` and list any test over a second in STATUS (Rulings: reported, not changed).
- [ ] Run `npm run check`: it passes. Record the work, the counts and the durations in `docs/STATUS.md`. Commit.

## Risks

- **A paid bill whose amount changes.** If only `bill_added` moved, Payable would keep the old payment and stop matching the unpaid bills. Both entries move; `test_books_checks.py` has the situation.
- **An invoice dated in the future.** Its issue entry is dated ahead of today, so a balance "on today" leaves it out while the Receivable check counts all entries. The check compares over all entries on purpose; the reports choose their day.
- **The frozen file and line endings.** A hash of the raw bytes would differ between Windows and CI; the guard takes `\r` out first.
- **A database from before this change.** Supabase holds the team's records. `open_books_if_new` runs once at start in one transaction; a start that stops partway writes nothing and the next start does it again.

## Review Focus

What the tests above cover but a reviewer should look at hardest, most likely to bite first:

1. **A bill changed after it was paid,** amount and category at once: Payable still equals the unpaid bills, and the expense moves between the two accounts on the original dates. Test: `test_books_checks.py`, the situation for a paid bill's change, and `test_journal.py`, `test_changing_a_paid_bills_amount_moves_both_its_entries`.
2. **Mark as paid, unpaid and paid again,** on an invoice and on a bill: only the last payment is live, each reversal points at its own entry (`reverses_id` is unique), and a second reversal of the same entry can't happen. Test: `test_journal.py`, `test_paying_unpaying_and_paying_again_leaves_one_live_payment`.
3. **A failure partway through a change:** no record without its entry and no entry without its record. Test: `test_a_failed_entry_leaves_the_change_undone`; and nothing outside `db._write_all` updates or deletes `journal_entries` or `journal_lines` (a search of the diff).
4. **The opening on the team's Supabase data:** it runs once, its entries carry each record's own `created_by` and dates, and a second start writes nothing. Test: `test_open_books_if_new_runs_once`, `test_a_start_on_a_database_from_before_opens_its_books`.
5. **A deleted invoice or bill in the entries endpoint:** its entries still show its label, with `exists` false, and no link to a page that 404s. Test: `test_entries_link_to_their_source_and_say_when_it_is_gone`.
