# The open Minor findings: Accounting. Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the intent's nine Accounting findings: no entry shown twice, a search box that follows the address, a panel that says when there is more, a reversal link that always leads somewhere, `reports.py` under about 400 lines, and the small look and glossary items.

**Architecture:** Paging by a cursor (the last entry shown) instead of an offset, on the Journal and the ledger, with `offset` kept in the API. A new Journal filter, `entry`, for the reversal link. `reports.py` split by what it reads, before any of that lands, so the new code goes into the smaller files. Everything else is a small change in the file that has it.

**Tech Stack:** FastAPI and SQLAlchemy (SQLite and Postgres), pytest; React, TanStack Query (`useInfiniteQuery`), Vitest and Testing Library; Playwright.

**Spec:** [intent.md](intent.md). Area files: `accounting.md`, `languages.md`, `architecture.md`, `testing.md`, and `interface.md` if the count's font or the chart is written there.

## Global Constraints

- No test is skipped, removed or weakened, and no time limit is raised. `test_books_checks.py` stays as it is (`scripts/check-frozen.mjs`).
- Every new test is shown to fail before it passes: on the old code, or with its fix taken out by hand (then put back). Say which in the commit message.
- Every unit test under a second. No new dependency.
- Money and dates as the code has them: cents as integers, dates as `YYYY-MM-DD` text.
- Every accounting query is scoped to the signed-in company; a new filter gets a test that another company's id finds nothing.
- Every GET route reads in one `db.read()` (`test_reads_one_moment.py` counts 34 routes and stays at 34).
- New messages go in `frontend/src/locales/tr.json` and `shared/cases.json` as their neighbours do; `i18n.test.ts` fails on one left out.
- One commit per task, as AGENTS.md's hooks run them; `npm run check` once at the end, in one run, from a `C:\` path in PowerShell.
- A choice made while building that departs from this plan or the spec goes into the area file in the same commit.

## Review Focus

1. **A page asked for after the last entry shown, while entries are added.** Two pages are on screen, a teammate adds an entry (newest, or backdated into the loaded range), then Show more: each entry appears once, none is skipped, and "Showing N of M" counts what is shown against every match.
2. **A cursor that lands on a tie.** Two entries on one date (the id breaks the tie), two lines of one entry on one account (a ledger's `line_id` breaks it), a cursor with a search or with filters, and a cursor with only half its fields.
3. **A search box clobbered by the address.** Typing "ab" with the address one step behind must keep "ab"; a link or Back to another `q` must change the box.
4. **A new filter that crosses companies.** `?entry=` with another company's entry id finds nothing, and `?entry=` with a filter that excludes it finds nothing and says so.
5. **The split changes something.** Every route, body, message and query count is as before; the 34 GET routes still pass the reads guard; no old test was edited to pass.

---

### Task 1: Split `reports.py` and tidy its reads (intent 5, 6)

**Files:**
- Modify: `backend/ordo/accounting/reports.py` (stays: `balance`, `months_between`, `monthly`, `OnQuery`, `MonthsQuery`, the chart's `known` check, the `/accounts` and `/months` routes, and what the other accounting modules import from it: `LINES`, `entry`, `line`, `NEWEST_FIRST`)
- Create: `backend/ordo/accounting/journal_page.py` (`_shape`, `_sources`, `entries`, `JournalFilters`, `_filters`, `journal`, `EntriesQuery`, `JournalQuery`, `GROUPS`, the `/entries` and `/journal` routes)
- Create: `backend/ordo/accounting/ledger.py` (`month_ends`, `ledger`, `LedgerQuery`, the ledger route)
- Modify: `backend/ordo/accounting/__init__.py` (include the two new routers after `reports.router`, same prefix)
- Modify: `docs/specs/architecture.md` (the backend layout names both modules)

**Interfaces:** Consumes nothing new. Produces `journal_page.journal(conn, company_id, filters, search, events, limit, offset) -> dict` and `ledger.ledger(conn, company_id, account, on, limit, offset) -> dict`, with the signatures they have today; Tasks 2, 3 and 6 add parameters to them.

- [ ] **Step 1: Run the books' tests as the baseline.** `npm run test:backend -- -k "accounting or journal or books or reads_one_moment"`. Expected: all pass. Note the count.
- [ ] **Step 2: Move the code** as above, a module at a time, with no edit to a body. Names that moved and are used across modules lose their leading underscore (`known`, `shape`). Every moved route keeps its path, its function name and its order within the app.
- [ ] **Step 3: Tidy while the lines are open.** `str(q.on)`, `str(q.start)` and `str(q.end)` in the routes are already text (the validators return text): pass them as they are. If `ty` refuses because the field is typed optional, leave that call and say so in the commit message. `.in_(lines_of)` takes `list(lines_of)`; the source sets in `_sources` take lists.
- [ ] **Step 4: Run Step 1's command again, then `npm run typecheck`.** Expected: the same tests, the same count, all pass; `ty` clean. No test file edited (`git diff --stat -- backend/tests` empty).
- [ ] **Step 5: Name the modules in `architecture.md`'s layout** and run `npm run test:frontend -- architecture` (the layout test fails on a module it doesn't name; it failed first if run before this step). Check `wc -l backend/ordo/accounting/*.py`: none past about 400.
- [ ] **Step 6: Commit** `refactor: split the books' read code into reports, journal_page and ledger`.

### Task 2: The Journal pages by cursor (intent 1)

**Files:**
- Modify: `backend/ordo/accounting/journal_page.py`, `frontend/src/accounting/api.ts`, `frontend/src/accounting/JournalPage.tsx`, `frontend/src/accounting/ShowMore.tsx`, `frontend/src/accounting/LedgerPage.tsx` (its `ShowMore` call only)
- Test: `backend/tests/test_accounting_journal.py`, `frontend/src/accounting/journal.test.tsx`

**Interfaces:** Produces the route's `before_date` and `before_id` (together, or a 422 `{"<missing one>": "This value isn't valid"}`): the entries strictly after that one in the list's order (date, then id, newest first); `offset` counts from there; `total` still counts every match. `ShowMore` gains `more: boolean` and loses the `shown < total` test: the button shows when `more`. `useJournal`'s next page is `{date, id}` of the last entry shown, and `hasNextPage` is true while the last page was full (`limit` entries).

- [ ] **Step 1: Write the backend tests**, each failing on today's code (the cursor is ignored, so the rows are wrong, or a half cursor isn't refused):
  - `test_a_page_after_a_cursor_follows_the_last_entry_whatever_was_added`: read 5, add an entry through the API (a new invoice sent), then read 5 with the last one's `before_date` and `before_id`; the rows equal the five that followed it before the add, and `total` is one more.
  - `test_a_backdated_entry_inside_the_loaded_range_never_repeats_an_entry`: the same with an entry dated inside the first five.
  - `test_entries_of_one_date_are_split_by_id_at_a_cursor`.
  - `test_a_cursor_pages_a_search_as_well` (a `q` that matches more than a page).
  - `test_a_cursor_needs_both_fields` (each alone, and a bad `before_date`, say "This value isn't valid" and "Choose a date").
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Add `before` to `JournalFilters`** (`before: tuple[str, int] | None`) and to `JournalQuery` (`before_date`, `before_id`, validated like `kind` and `id` come together). In `_filters` it is `entry_date < d OR (entry_date = d AND id < i)`; `total` is counted without it. The search path also reads each candidate's date and drops those at or before the cursor before it slices.
- [ ] **Step 4: Run Step 1's tests.** Expected: PASS.
- [ ] **Step 5: Write the frontend tests** in `journal.test.tsx`, using the file's `fakeServer`: `shows each entry once when one is added between two pages` (the second request carries the 50th entry's date and id and no `offset`; the list has no repeated `Entry N`; the first request's page isn't asked again); `the Show more button goes after a last page that came back short` (no stuck button when `shown < total` because an entry arrived); and `Show more still works after a refetch` (existing behaviour, kept).
- [ ] **Step 6: Run them.** Expected: FAIL.
- [ ] **Step 7: Change `useJournal`** to `initialPageParam: null`, `getNextPageParam: (last) => last.entries.length < 50 ? undefined : {date, id}` of its last entry (the page size is a named constant shared with the ledger), and the query string takes `before_date` and `before_id`; `Entries` passes `more={journal.hasNextPage}`. `ShowMore` and `LedgerPage` take `more` (the ledger passes `ledger.hasNextPage` for now).
- [ ] **Step 8: Run** `npm run test:backend -- accounting` and `npm run test:frontend -- accounting`. Expected: all pass, the old offset tests included.
- [ ] **Step 9: Commit** `fix: the Journal asks for the entries after the last one shown, not for an offset`.

### Task 3: A ledger pages by cursor (intent 1)

**Files:**
- Modify: `backend/ordo/accounting/ledger.py`, `frontend/src/accounting/api.ts`, `frontend/src/accounting/LedgerPage.tsx`
- Test: `backend/tests/test_accounting_ledger.py`, `frontend/src/accounting/ledger.test.tsx`

**Interfaces:** Consumes Task 2's `ShowMore` `more` and shared page size. Produces: each ledger line gains `line_id` (its journal line's id, the last tiebreaker of the order); the route takes `before_date`, `before_id` and `before_line`, all or none; `balance_cents` of a line stays the running balance over every line up to `on`, whatever the cursor.

- [ ] **Step 1: Write the backend tests:** `test_a_ledger_page_after_a_cursor_carries_the_real_running_balance` (every `balance_cents` equals the offset version's for the same lines, and the first of the page is the balance of the line before it plus its own amount); `test_a_cursor_splits_two_lines_of_one_entry_on_one_account` (a journal entry posted with two lines on Cash, paged one line at a time: both appear, once); the same-date tie; the all-or-none 422; and `line_id` present and unique.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Select `line.c.id.label("line_id")`; compute the running balance in a subquery over every line up to `on`, then filter the cursor and take `limit`/`offset` outside it (a `WHERE` inside the window's query would restart the sum).
- [ ] **Step 4: Run Step 1.** Expected: PASS.
- [ ] **Step 5: Frontend:** `LedgerLine` gains `line_id`; `useLedger` pages by `{date, id, line}` as `useJournal` does; keep each row's React key by `line_id`. A test in `ledger.test.tsx` like Task 2's: an entry added between two pages leaves each line once. Run it first (FAIL), then after the change (PASS).
- [ ] **Step 6: Run** `npm run test:backend -- accounting` and `npm run test:frontend -- accounting`. Expected: pass.
- [ ] **Step 7: Commit** `fix: a ledger asks for the lines after the last one shown`.

### Task 4: The search box follows the address (intent 2)

**Files:**
- Modify: `frontend/src/accounting/JournalPage.tsx` (`useSettledSearch`)
- Test: `frontend/src/accounting/journal.test.tsx`

**Interfaces:** `useSettledSearch(q, settle)` keeps its signature. It remembers the last value it wrote to the address; when `q` changes to something else, the box takes it.

- [ ] **Step 1: Write the tests:** `the box shows the address's search after a link or Back changes it` (start at `?q=allied`, navigate to the Journal without `q`: the box is empty; Back: "allied" again); `typing while the address is a step behind keeps what was typed` (type "a", let 150 ms pass, type "b" before the address redraws: the box reads "ab", and one request carries `q=ab`).
- [ ] **Step 2: Run them.** Expected: the first FAILS (the old box keeps "allied"); the second passes today and stays as the guard.
- [ ] **Step 3: Implement** with a ref for the last settled value and an effect on `q`: a `q` that isn't that value is an outside change, and sets the text.
- [ ] **Step 4: Run** `npm run test:frontend -- journal`. Expected: pass. Take the ref out by hand once: the second test fails; put it back.
- [ ] **Step 5: Commit** `fix: the Journal's search box follows the address`.

### Task 5: The Accounting panel says when there is more (intent 3)

**Files:**
- Modify: `frontend/src/accounting/api.ts` (`useSourceEntries`), `frontend/src/accounting/AccountingPanel.tsx`, `frontend/src/accounting/ShowMore.tsx`
- Test: `frontend/src/accounting/panel.test.tsx`

**Interfaces:** Consumes Task 2's cursor and `more`. `useSourceEntries(kind, id)` becomes an infinite query of 100 entries a page. `ShowMore` gains an optional `focusTarget?: (index: number) => HTMLElement | null | undefined`, used instead of its `items` selector when given: the panel's entries are grouped (the document's own, then its payment's), so the page's DOM order isn't the order they load in, and it finds the first new entry by id (`entry-<id>`) from the list it has loaded.

- [ ] **Step 1: Write the tests:** `an invoice with more than 100 entries shows 100, "Showing 100 of 130" and Show more` (fails: no note today); `Show more adds the rest in the right section and puts focus on the first new entry` (the first new one, not the first article after the old ones); `a failed Show more keeps the entries and toasts`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** One `ShowMore` under the panel's last group, with `shown` the entries loaded and `total` the first page's.
- [ ] **Step 4: Run** `npm run test:frontend -- panel`. Expected: pass; the old panel tests unchanged.
- [ ] **Step 5: Commit** `fix: the Accounting panel pages past 100 entries`.

### Task 6: "Reverses entry N" always leads to it (intent 4)

**Files:**
- Modify: `backend/ordo/accounting/journal_page.py`, `frontend/src/accounting/api.ts` (`JournalFilters`), `JournalPage.tsx`, `EntryTable.tsx`, `frontend/src/locales/tr.json`, `shared/cases.json` (or wherever the catalog test reads new messages from)
- Test: `backend/tests/test_accounting_journal.py`, `frontend/src/accounting/journal.test.tsx`, `frontend/src/accounting/EntryTable.test.tsx`, `e2e/journal.spec.ts`

**Interfaces:** The Journal route takes `entry` (an entry's id, 1 or more); it keeps that one entry, with the other filters still applied. The Journal page keeps it in the address (`?entry=N`) and, while it is set, shows "Showing only entry {{id}}" (Yalnızca {{id}} nolu kayıt gösteriliyor) with a link "Show every entry" (Tüm kayıtları göster) to `/accounting/journal`. In `EntryTable`, "Reverses entry N" is a link to `/accounting/journal?entry=N`; when `entry-N` is already on the page, a click focuses and scrolls to it instead of leaving.

- [ ] **Step 1: Write the backend tests:** `test_the_entry_filter_keeps_one_entry`; `test_the_entry_filter_finds_nothing_of_another_company` (an entry id of company B, read as company A: total 0); `test_the_entry_filter_still_applies_the_other_filters` (the entry with an account it has no line on: total 0); a bad `entry` (0, `x`) says "This value isn't valid".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the filter** in `JournalFilters` and `_filters`.
- [ ] **Step 4: Write the frontend tests:** in `EntryTable.test.tsx`, `a reversal's link goes to the Journal filtered to the entry it reverses`, and `with that entry on the page, a click moves focus to it and doesn't navigate`; in `journal.test.tsx`, `?entry=7 asks for it and says only entry 7 is shown, with a way back`, and `filters that leave the entry out say no entries match and still show the way back`. Run them: FAIL.
- [ ] **Step 5: Implement the page and the link,** with both messages in Turkish.
- [ ] **Step 6: End to end** in `journal.spec.ts`: mark an invoice paid then unpaid, open the Journal's page where the reversal is, click "Reverses entry N" (focus on the entry), then filter the Journal to another account so the entry is off the page, click it again from the invoice's panel (the Journal shows only it, and "Show every entry" brings the list back). `npm run test:e2e -- journal.spec.ts`. Expected: pass; it failed first on the old anchor.
- [ ] **Step 7: Run** `npm run test:backend -- accounting`, `npm run test:frontend -- accounting i18n`. Expected: pass.
- [ ] **Step 8: Commit** `fix: a reversal's link opens the entry it reverses, wherever it is`.

### Task 7: The count in JetBrains Mono (intent 8)

**Files:**
- Modify: `frontend/src/accounting/ShowMore.tsx`
- Test: `frontend/src/accounting/pages.test.tsx` (or `journal.test.tsx`), `e2e/__screenshots__/` (`journal.png`, `ledger.png`, Windows then Linux)

- [ ] **Step 1: Write the test:** the "Showing {{shown}} of {{total}}" line has the `num` class, in English and Turkish, on the Journal, a ledger and the panel. Run: FAIL.
- [ ] **Step 2: Add `num` to the line's class.** Run it: PASS.
- [ ] **Step 3: Run** `npm run test:e2e -- light-unchanged.spec.ts`. If `journal.png` or `ledger.png` differ, look at both images (only the count's line may differ), then remake the Windows ones (`--update-snapshots` for those two) and commit.
- [ ] **Step 4: Start Docker Desktop, then `npm run baselines:linux`** (it makes the set from the last commit). Look at the two Linux images. Commit them. `npm run lint` must pass: it refuses commits after a Windows remake until the Linux set is in.
- [ ] **Step 5: Commit** `fix: the count under a list is in JetBrains Mono`, and `test: the Linux baselines for the count's font` if the Linux set is a second commit.

### Task 8: The ledger chart's lowest label (intent 9)

**Files:**
- Modify (only if the labels still touch): `frontend/src/ui/chartParts.tsx` or `frontend/src/accounting/LedgerPage.tsx`'s `BalanceChart`

- [ ] **Step 1: Look first.** `npm run dev:local`, then Cash's ledger at 1280 and 1440, English and Turkish, light and dark: measure the gap between the lowest money label and the first month's label in the browser (a script in the scratchpad, outside the repo, over the SVG text boxes) and save the screenshots to `.playwright-mcp/`. Stop the server with `npm run dev:stop`.
- [ ] **Step 2: If the gap is 8 px or more everywhere,** close the finding as **Not so** with the measure, and change no code. If it's less anywhere, give the chart's x axis the room it needs (the axis's `dy` or the chart's bottom margin), write a test or an end-to-end check on the boxes' gap that fails first, and remake `ledger.png` with Task 7's two steps.
- [ ] **Step 3: Commit** (only if code changed) `fix: the ledger chart's lowest label clear of its months`.

### Task 9: The glossary, the spec, REVIEW.md and STATUS (intent 7)

**Files:**
- Modify: `docs/specs/languages.md` (the glossary: Ledger / Defter-i kebir, Balance / Bakiye, Running balance / Yürüyen bakiye, Reversing / Ters kayıt, Payment / Ödeme, Entry / Kayıt, as `tr.json` has them), `docs/specs/accounting.md` (the API table and text for the cursor, `line_id` and `entry`; the Journal, ledger and panel sections; the search box; the Decisions: paging by cursor, `offset` kept, the reversal's link, the panel's one Show more), `docs/specs/testing.md`, `docs/specs/interface.md` if it names the count's font, `docs/REVIEW.md` (each of the 9 rows marked with its commit, or **Not so**, and the new entry), `docs/STATUS.md` (a section at the top)

- [ ] **Step 1: Write the documents** from the code as it ended up, not from this plan: the figures and the route's parameters are read from a run (`npm run dev:local` or the tests), and every row of REVIEW.md that this branch closes says how.
- [ ] **Step 2: Search `docs/` for the old words** ("offset" for the Journal and ledger, "stops at 100", "#entry-"), and fix what's left.
- [ ] **Step 3: Run `npm run check`** in one run (PowerShell, `C:\` path). Expected: lint, types, gitleaks, scripts, backend, frontend (80% or more) and end to end all pass. A failure caused by this change is fixed before the commit; say what an older one is.
- [ ] **Step 4: Commit** `docs: Accounting's Minor findings, the spec and the review log`.
- [ ] **Step 5: Hand over:** the push command, `git push -u origin fix/minor-accounting`, for the person; then `gh run list --branch fix/minor-accounting --limit 1` for CI, and its result into REVIEW.md and STATUS in one commit. Then `reviewer` on the range, and the IMPROVE pass ([IMPROVE.md](../../IMPROVE.md)).
