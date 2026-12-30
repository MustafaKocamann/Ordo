# Balance sheet: the plan

From [intent.md](intent.md), with both of its decisions as the person made them (A and A). Each step writes its tests first, sees them fail, then the code, and is committed on its own with the spec it changes.

## 1. The route

`backend/ordo/accounting/balance_sheet.py`, a module of its own as `profit_loss.py` is (`reports.py` is past 400 lines), with its router added next to Profit and loss's.

`GET /api/accounting/balance-sheet?on=YYYY-MM-DD` takes `OnQuery` (today by default, "Choose a date", nothing before 1000-01-01) and answers:

```json
{ "on": "2026-12-30",
  "days": [{ "day": "2026-01-31", "cash_cents": -450000, "receivable_cents": 567000,
             "payable_cents": 453700, "tax_payable_cents": 0, "owners_equity_cents": 0,
             "profit_cents": -336700 }, …] }
```

- `days` is 12 items: the last day of each of the 11 months before `on`'s month, then `on` itself, oldest first.
- Each figure is the state of the books at the end of its day (entries dated on or before it). Cash and Receivable are debit balances. Payable, Tax payable and Owner's equity are credit balances, written positive. `profit_cents` is Revenue's credits less its debits, less every expense account's debits less its credits, over every entry up to the day. The two sides are equal when the books are, so the route sends the figures and the page adds them up and compares.
- One grouped query (`account`, month) over the company's lines dated up to `on`, in one `db.read()`, summed into the 12 days in Python, the months before the first day into one opening sum. The number of queries doesn't depend on the number of entries.
- In `QUERIES` of `test_reads_one_moment.py` and in `READS` of `test_company_isolation.py`.

Tests (`test_accounting_balance_sheet.py`, each under a second):

- On the sample data, each of the 12 days equals `/api/accounting/accounts?on=<day>` account by account, profit included, and owns equals owes on every day: the issue's second criterion.
- The days on a mid-month `on`, on a month's last day, in a leap February, and across a year; an entry dated after `on` and one dated on it.
- A reversal nets out, as the books do.
- A bad `on` and one before 1000-01-01 are 422 "Choose a date"; no `on` is today (`ORDO_TODAY`).
- An empty company answers 12 days of zeros.

## 2. The Journal's Revenue and expenses

The Journal's `account` filter also takes `revenue_and_expenses`: the entries with a line on Revenue or on any expense account (`_filters` in `reports.py`, `_entry_ids_on` given the eleven accounts). `/entries`, the ledger and the months still take only the chart's sixteen; for them `revenue_and_expenses` is a 404 as before.

- Backend tests: the filter keeps an invoice's issue entry and a bill's entry, leaves out both payments, keeps reversals of the kept ones, and works with `to` and with a search.
- The Journal page's Account select gets **Revenue and expenses** (Gelir ve giderler) after the sixteen accounts, kept in the address as any choice is. A test picks it and checks the request and the address.

## 3. The page's rules, in `balanceSheet.ts`

Pure functions with their own tests:

- `stopFor(days, at, today)`: the address's `at` (`YYYY-MM`) picks the day at that month's end; no `at`, or one that isn't among the 11 months, picks today, the last.
- `atFor(index, days)`: the `at` written for a stop, nothing for today.
- `columns(day)`: the left column (Cash, Receivable) and the right (Payable, Tax payable, Owner's equity, Profit to date), each with its figure signed as the books hold it, and each total.
- `difference(day)`: owns less owes, zero when they balance.
- `parts(day)`: the bars' parts, each positive. A Cash below zero becomes **Overdrawn cash** on the owes side, a Profit to date below zero **Loss to date** on the owns side, a zero leaves no part. Both bars then add up to the same height. The tests take the sample data's February (Cash -$2,737, profit -$7,178) and a month where both are above zero.
- `dayName(day, today)`: "End of November 2026" (Kasım 2026 sonu), and today's as "Today, 30 December 2026" (Bugün, 30 Aralık 2026).

## 4. The page

`BalanceSheetPage.tsx`, the bars in `BalanceSheetChart.tsx`; `AccountingPage` no longer shows a coming-soon panel for it, and `REPORTS` keeps only Aged balances.

- **Under the heading**, one line: "What the business owns and owes at the end of a day, from the books." (with its Turkish).
- **The slider**, a native `<input type="range">` (built: `radix-ui`'s Slider needs `ResizeObserver`, which jsdom lacks, and steps from its drawn value; see accounting.md's Decisions): 12 steps, labelled "Day" (Gün), its `aria-valuetext` the day's name, so a screen reader hears "End of November 2026". Arrows, Home, End and Page keys move it, handled by the page. The chosen day's name is shown beside it, `aria-live="polite"`. Under the track, each month's short name. Each move writes `at` through `useAddressParams`, from the address last asked for, as Profit and loss's buttons do.
- **The bars**, recharts `BarChart`, two stacked bars, "Owns" and "Owes" under their columns' headings, the dashboard's grid, axis and tooltip, ticks from `moneyTicks`. The parts' colours, in the brand's chart order: Cash Sea Green, Receivable Marigold, Payable Coral, Profit to date Cerulean; Overdrawn cash and Loss to date Raspberry, the brand's alert colour, as both say something is below zero. Tax payable and Owner's equity stay at zero, so they draw no part. They take the ink and the muted ink, chosen with the change that gives them amounts. A legend above names the parts drawn. The tooltip shows a bar's parts and its total. `ChartArea` and a `TextAlternative` (a summary and a table of each side's parts).
- **The columns**, two panels side by side: "What the business owns" (Varlıklar) and "What it owes, and the owner's share" (Borçlar ve özkaynak). Each row's figure is a link to the Journal, `?account=cash&to=<day>`, Profit to date's to `?account=revenue_and_expenses&to=<day>`. Each total at the bottom, not a link. A negative figure keeps its minus sign, in the ink.
- **Balanced or not**, under the columns: "Both sides are equal." (İki taraf eşit.) with a check, or "The two sides differ by $120. The books don't balance." (İki taraf arasında 120 $ fark var. Defterler denk değil.) in Raspberry's strong text, with the difference.
- **Empty**: with no entries up to today, a panel says "What the business owns and owes will appear here once you send an invoice or add a bill.", with no slider, bars or columns.
- **Loading and errors** as on every screen; what's drawn stays when loading again fails.
- The page asks once, for today, and moving the slider asks for nothing.

Tests (`BalanceSheetPage.test.tsx`, each under a second): the columns and totals for the last day; a keyboard move (Home, then ArrowRight) writes `at` and redraws the figures; an `at` in the address opens on that day; the links' addresses, Profit to date's included; the balanced sign, and the difference on figures that don't add up; Overdrawn cash and Loss to date in the text alternative on February's figures; the empty panel; the error panel; Turkish words.

## 5. End to end

- `accounting.spec.ts`: the Balance sheet leaves the coming-soon list. A walk on the sample data: the page opens on today with both sides equal; End, Home and ArrowRight move the slider and the day's name; each stop's figures equal the route's; Cash opens the Journal with `account=cash` and the day; Profit to date opens it on Revenue and expenses.
- `states.spec.ts`: the coming-soon line goes; the empty company's panel is checked instead.
- The four walks already visit `/accounting/balance-sheet` (`check-walks.mjs`): the Tab walk reaches the slider with a focus ring, the console walk stays clean, and the Turkish walk finds no English.
- No screenshot baseline shows the page, so none changes.

## 6. The spec and the records

- `accounting.md`: the route in the API table, the page under Pages, the Journal's choice, the coming-soon table without the Balance sheet, decisions (the route's shape, negative parts moving across, the Journal's group, the slider's 12 stops).
- `spec.md`: the Accounting section, "Not in Ordo yet" and Quality bar item 14.
- `testing.md`, `sample-data.md` (a fresh copy's balance sheet, below zero from January to May), `languages.md` (the new words in the glossary).
- `docs/STATUS.md` and the Review log after the review.
- `ui-check` on the page in both themes and both languages, and the check by eye that Quality bar item 9 asks for, recorded in STATUS with the date.

## Review Focus

- The route's figures against `/accounts` on every one of the 12 days, and owns equal to owes on each; profit's sign; a day's entries up to its end, not its start.
- One read transaction and one grouped query; the company kept to its own lines (isolation and one-moment tests).
- `parts()`: every part positive, both bars the same height, a zero leaving no part, and Overdrawn cash and Loss to date named in the tooltip and the text alternative.
- The slider with the keyboard alone, its value heard by a screen reader, and `at` kept in the address from the last asked-for value.
- The Journal's `revenue_and_expenses` taken only by the Journal, a 404 elsewhere.
- Every unit test under a second; the spec saying what the code does.
