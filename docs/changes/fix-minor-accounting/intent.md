# The open Minor findings: Accounting

Branch `fix/minor-accounting`, from `main` at `fbb49d0`. The second of the four branches the person chose for the open Minor findings on 30 Dec 2026: tests and guards (done, PR #57), then Accounting, then Copilot, then the look.

## The problem

Ten Minor findings on the Journal, an account's ledger, the Accounting panel and the books' read code are still open in [REVIEW.md](../../REVIEW.md), most from the Journal's review (22 Dec 2026) and one from the books' (21 Dec 2026). Each is small, but together they mean a list can show an entry twice, a panel can drop entries without a word, a link can point at nothing, and the code that reads the books has grown past the size the review asks for. Checked against `main` at `fbb49d0` before writing this:

| # | Finding (review) | Where | What a person meets today |
| --- | --- | --- | --- |
| 1 | Offset paging shows an entry twice after a refetch (Journal M1) | `accounting/api.ts`, `JournalPage.tsx`, `LedgerPage.tsx` | With two pages shown on the Journal or a ledger, an entry added by a teammate shifts every offset by one, so after a refetch (coming back to the tab) the last entry of the first page shows again at the top of the second, with React's duplicate-key warning. `getNextPageParam` still counts the entries already loaded |
| 2 | The search box doesn't follow the address (Journal M2) | `JournalPage.tsx`, `useSettledSearch` | From `?q=allied`, a link to the Journal without `q`, or Back to an address with another `q`, changes the list but leaves the old words in the box |
| 3 | The Accounting panel stops at 100 entries with no note (Journal M4) | `accounting/api.ts`, `useSourceEntries` | An invoice paid and unpaid over 50 times shows its newest 100 entries and nothing says there are more |
| 4 | "Reverses entry N" can point at an entry not on screen (Journal M9) | `EntryTable.tsx` | The link is `#entry-N`; when entry N is on a later page, or filtered out, it does nothing |
| 5 | `reports.py` past the 400-line guide (Journal M8) | `backend/ordo/accounting/reports.py` | 482 lines today (430 at the review): balances, an account's months, the entries, the Journal's search and page, a ledger, and their routes in one file |
| 6 | `reports.py`'s `str()` dates and `.in_()` on a set built inline (the books' M8, the half left open by the tests-and-guards branch) | `reports.py` | The routes turn their dates into text with `str()` before the queries; one `.in_()` takes a set comprehension. Nothing a person sees: a tidy-up, done with 5 as it touches the same lines |
| 7 | The glossary lacks the books' words (Journal M6) | `docs/specs/languages.md` | Ledger, Balance, Running balance, Reversing, Payment and Entry are in `tr.json` and `accounting.md` but not in the glossary, which says it holds the Turkish words used everywhere |
| 8 | The count under a list isn't in JetBrains Mono (Journal U2) | `accounting/ShowMore.tsx` | "Showing 50 of 214" is in Instrument Sans; the brand sets numbers in JetBrains Mono, as the billing lists' numbers already are |
| 9 | The ledger chart's lowest money label nearly touches the first month (Journal U1) | Ledger chart, `ui/chartParts.tsx` | "-$12k" and the first month were 2 to 3 px apart at every width on 22 Dec. The axis has had round ticks since 29 Dec (`axisTicks`), so this is looked at again first: if the gap is gone, it's closed as Not so, with the screenshot |

## The outcome

- **1.** The Journal and a ledger never show an entry twice and never skip one, whatever is added while pages are shown, after a refetch or a Show more. The next page is asked for after the last entry shown (by date and id, as the list is ordered), not by how many are loaded. The Show more button shows while the last page came back full, so it is never left standing with nothing to add. `total` and "Showing N of M" still count every match. A test adds an entry between two pages and fails on today's code.
- **2.** The Journal's search box shows the address's `q` whenever the address changes from outside the box (a link, Back, Forward), and typing still waits 150 ms before it writes the address. A test fails on today's code.
- **3.** The Accounting panel shows every entry of its document: past the first 100 it has the same "Showing N of M" and **Show more** as the Journal, one under the panel's last section (entries load newest first across its two sections, so one count for the whole panel is the true one). A test with more than 100 entries fails on today's code.
- **4.** "Reverses entry N" always leads to entry N: to it on the same page when it's shown, and otherwise to the Journal showing that entry. How (an `entry` filter on the Journal, or the source's entries) is the plan's to settle, written into `accounting.md`.
- **5 and 6.** `reports.py` is split so no file of the books' read code passes about 400 lines, with no route, body, message or query count changed: the existing backend tests pass unchanged, `test_reads_one_moment.py` included, and `architecture.md`'s layout names the new module (`ui/architecture.test.ts` fails otherwise). The routes pass dates to the queries as dates, and the `.in_()` takes a named list.
- **7.** The glossary has Ledger (Defter-i kebir), Balance (Bakiye), Running balance (Yürüyen bakiye), Reversing (Ters kayıt), Payment (Ödeme) and Entry (Kayıt), each as `tr.json` already writes it.
- **8.** "Showing N of M" is in JetBrains Mono on the Journal, a ledger and the panel, in both languages. `journal.png` and `ledger.png` are remade on Windows and then on Linux (`npm run baselines:linux`, Docker Desktop running), and only the count's line differs.
- **9.** If the labels still nearly touch, the ledger chart leaves them clear of each other at 1280 and 1440, in both languages, checked in the browser; if that moves the chart, `ledger.png` is remade with 8.

Each fix comes with a test that fails first, or for 8 and 9 with the screens looked at before and after. Each closed row is marked in REVIEW.md with its commit, or with the reason it was closed another way.

## Left out

- **The ledger table's Entry column wrapping at 1024** (Journal U3): below the spec's 1280 floor, so not a fault.
- **A deleted record's id coming back on SQLite** (the books' M2): recorded in `accounting.md`'s Decisions; Postgres never reuses an id.
- **The PDF preview clipped on the right** (Journal U4): billing's preview, for the look branch.
- **Every other open Minor finding** goes to the Copilot or the look branch.
- No new page, filter or figure beyond what 4 needs, and no change to the books, their entries or the frozen checks (`test_books_checks.py` stays as it is).

## Constraints

- No test is skipped, removed or weakened, and no time limit is raised.
- A choice made while building that departs from this intent or the spec goes into the area file in the same commit.
- `npm run check` passes in one run, and CI passes on the branch's last commit, before the review.

## Area files this change touches

- `accounting.md`: the paging, the panel's Show more, the reversal's link, the API if a parameter changes (1, 3, 4), and their Decisions.
- `languages.md`: the glossary (7).
- `architecture.md`: the backend layout for the split (5).
- `testing.md`: the new tests and the remade baselines (1 to 4, 8).
- `interface.md`, only if the count's font or the chart's labels are written there (8, 9).
