31.12.2026

The MVP is built: phases 0 to 8 of `docs/changes/mvp/plan.md`, including the manual walk-through (item 9 of the spec's Quality bar), which was finished on 18 Nov 2026.

Ordo also speaks Turkish (19 Nov 2026): every screen, message, date and amount. See [Turkish interface](#turkish-interface-19-nov-2026).

## The older findings of the `ui-check` walk (2 Jan 2027)

Branch `fix/older-ui-findings`, from `main` at `e3b2341` (PR #62 merged; CI had passed on its last commit, run 52989955394). Intent and plan in [changes/fix-older-ui-findings/](changes/fix-older-ui-findings/). The person asked for both findings to be fixed.

- **The Journal's From and To can be typed into:** each part Chrome reports was written to the address at once and the field, put back to what the address last drew, started its parts over (12 in the month gave 02). `JournalPage.tsx`'s `useSettledSearch` is now `useSettledText` and holds the dates too (written once typing pauses, a link or Back still changes them). A second cause turned up only in a real Chrome: the other field's `min` or `max`, taken from the address, changed a pause after the typing and restarted the parts of the field the person had moved to; both now come from the typed text. Tests: `journal.test.tsx` (two), and `journal.spec.ts` types into a real date field with the keys; it failed first without the fix (the field stayed empty), and a version that left `min` and `max` on the address failed on the To field (`2026-02-21` for `12122026`), which is how the second cause was found.
- **The first press of Save shows every message:** the form's footer moved when the focused field's message appeared on its blur (mouse down), so the mouse came up over nothing. Reproduced first in Chrome (`forms.spec.ts`: only Name's message, 1 field to fix). `FormDialog.tsx` cancels the mouse down on Save, Cancel and the close button; the click still works, and focus stays where it was until Save moves it to the first invalid field. `FormDialog.test.tsx` checks the press is cancelled (fails without it, tried).
- **Not changed:** how a field's message is laid out (reserving room is a design change for every form).
- **Not covered:** a date typed in a locale whose parts run year first, and a touch screen's date picker; the walk's other unseen screens (dark and Turkish of the CRM, the Cash ledger, Import, Company settings).
- **Docs:** `accounting.md` (Journal filters), `interface.md` (Forms), `testing.md`.
- **Checks:** `npm test` from PowerShell at `C:\Users\...` (backend 1,390 at 99.4% coverage, frontend 971, end to end 323 of 323, exit 0) on the code; lint and types ran in `npm run check` before it and passed; lefthook runs them and gitleaks on each commit. The whole `npm run check` from Git Bash stops at the frontend suite (above), so the first was run from PowerShell for the tests only. **CI isn't read yet:** nothing is pushed.

## Big ids, and focus when only the query changes (31 Dec 2026)

Branch `fix/huge-ids-and-query-focus` (from `main`; the commits were cherry-picked from `docs/improve-minor-accounting`, whose later items are below). The person chose the first option of both **Decision Required** items below.

- **Big ids (404, one handler):** `errors.install` answers the database's `OverflowError` (recognised by sqlite3's words, "too large to convert to SQLite INTEGER") as the 404 "Not found." any missing record gets; another `OverflowError` is still a 500. `test_huge_ids.py` sends 10²⁰ to every integer in the OpenAPI schema's paths and query strings and to every id field of a body, each write with its valid body so it reaches the database, and wants a 404 or 422 in the error shape: it failed first on 62 cases (43 path and query numbers, the ledger's `offset` among them, and 19 links in bodies), and a route added later is tried without being listed. `test_errors.py` has two cases (the database's overflow is a 404, another stays a 500). A body's link past the limit is a 404, not the 422 a missing id gets; only a hand-made request can send it.
- **Focus:** `AppLayout`'s `useFocusHeading` also runs when only the query changes, if focus has fallen to the page (the control that held it went with the click); a control that's still there keeps focus, and an unchanged query moves nothing. Three tests in `AppLayout.test.tsx`; with the check forced off, that test and both of the Journal's keyboard tests fail (tried). The two per-page calls to `focusHeadingWhenShown` ("Show every entry" in `JournalPage.tsx`, the off-page "Reverses entry" link in `EntryTable.tsx`) are gone, and the second one's test moved from `EntryTable.test.tsx`, which has no layout, to `journal.test.tsx`, which goes through the whole app. The buttons' half (an empty page, a reload) still needs a test each.
- **Docs:** `architecture.md` (the 404 row, a Decision), `interface.md` (Keyboard and focus), `testing.md` (Huge ids), REVIEW.md's Keyboard item.
- **Review and walk (31 Dec 2026):** the `reviewer` subagent and `ui-check` ran on this branch (the entry is in REVIEW.md). Fixed after them: **Postgres** (the handler knew only SQLite's `OverflowError`; Postgres binds ids as `::INTEGER`, so a huge id there is a `DataError` and a 500, and the first Decision said Postgres needed no handler, unrun), a stray `OverflowError` no longer hidden from a test client, a huge `offset` a 422 instead of a 404, the test of an unchanged query that couldn't fail dropped, and the focus move without scrolling. The parameter test was also empty for the Journal's own numbers (a `kind` without an `id` is a 422 before they are read); fixed.
- **Checks:** after the review's fixes, lint, types and secrets passed, and each test suite passed on its own (`npm run test:scripts`, `test:backend` 1,390 at 99.4% coverage, `test:frontend` 968, `test:e2e` 321 of 321); lefthook runs lint, types and gitleaks on each commit. One whole `npm run check` ended with exit 1 right after the backend suite printed "1,390 passed": the frontend suite refuses to start from Git Bash's lowercase `c:\` path ("Run them from a C:\ path, in PowerShell or cmd"), and the filter on its log hid the message (explained on 2 Jan 2027; the socket error in that log is `test_copilot.py`'s fake server and harmless). Run the checks from PowerShell. **CI passed on `7cea6ee`** (run 52960900208, 31 Dec 2026) for the first two commits' code; the fixes after the review aren't pushed yet.
- **Not covered:** a real Postgres (the handler is tested with the error psycopg raises; run `test_huge_ids.py`'s requests against Render's database by hand: `GET /api/invoices/99999999999999999999` should be a 404), and Safari or Firefox on macOS, where a clicked button isn't focused, so a click that changes only the query now moves focus to the heading (without scrolling) and should be tried by hand.
- **Found by the walk, older than this branch, **fixed on `fix/older-ui-findings`** (2 Jan 2027, above):** the Journal's From and To date fields can't be typed into (each digit commits through the address and the field resets: typing 12 in the month gives 02; `JournalPage.tsx` sets `value={filters.from}` straight from the address, where Aged balances keeps a `typed` value). **Action Required** on its own branch. And once, on a first Save of an empty New deal form, only Name showed its message (a second press showed all four); not reproduced, to try by hand with a real mouse.

## The Accounting branch's IMPROVE pass (31 Dec 2026)

Branch `docs/improve-minor-accounting`, from `main` at `c62370e` (PR #59 merged before the review's Minors were fixed, as AGENTS.md allows). `df1ae37` and `718aa47` were cherry-picked as `b425db1` and `a38c2f4`; the trees are the same (`git rev-parse <old>^{tree} <new>^{tree}`), so CI on `718aa47` (run 52951940965) holds for them. **CI passed on `d8e50c9`**, the branch's last commit (run 52953330391, 31 Dec 2026).

- **What went wrong:** the keyboard rule in REVIEW.md (a control that goes hands the focus on) was missed a fourth time, by a Show more left with nothing to add and by links that change only the query; the review found both, no test did. A number past the database's integer was a 500 in the new filters (the reviewer guessed it, a test showed it). The `ui-check` walk wasn't run on this branch (the review's "Not checked"); the chart's label gap was found by a measurement in a throwaway end-to-end spec instead, and the screens' look rests on the baselines.
- **Not new, found by probing:** the same 500 on a huge id is on about 40 older routes: `GET /api/invoices/99999999999999999999` (and deals, organizations, bills, contacts, `activities?deal_id=`, and the deletes) answers 500 on SQLite (`OverflowError`). Outside this branch's scope, so not changed here. **Decision Required** (option (a) chosen and done, above), options:
  - (a) one handler for the database's `OverflowError` that answers 404 "not found", plus a test that sends a huge id to every route with an id in the OpenAPI schema and wants a 404 or 422 (recommended: one place, and the test fails on a new route that forgets). It changes how errors are mapped everywhere.
  - (b) a `le=` on every id parameter (about 40 routes, a 422), with the same test.
  - (c) leave it: a person can't send it from the pages, only a hand-made request can.
- **Decision Required, the focus class** (done as recommended, above): the rule has missed four times and lint can't see it. One place could catch the links' half: `AppLayout`'s `useFocusHeading` runs on a path change only; if it also ran on a query change when the focused element is gone (focus on `body`), every link like "Show every entry" would hand the focus on with no per-page code (recommended). The cost: every page's query changes get that check, and a test per page type. The buttons' half (an empty page, a reload) still needs a test each.
- **REVIEW.md, Keyboard:** the rule names the fourth miss and the question to ask: what else makes a control go, besides its own click.
- **Nothing stale found:** the file names and counts in the specs (`reports.py` now 154 lines, `journal_page.py`, `ledger.py` in `architecture.md`) hold; STATUS's date line is 31.12.2026.
- **IMPROVE.md:** step 2 says to look for a fix's class across the whole schema (`/openapi.json`) and to probe each member, as the huge-id 500 was on 40 routes the branch never touched.
- **Checks:** documents only on this branch beyond the cherry-picked fixes (`npm run check` passed on them as `df1ae37`: backend 1,309, frontend 966, end to end 321 of 321).

## The open Minor findings: Accounting (31 Dec 2026)

Branch `fix/minor-accounting`, from `main` at `fbb49d0`. Intent and plan in [changes/fix-minor-accounting/](changes/fix-minor-accounting/). The second of four branches the person chose for the open Minor findings.

- **Split** (`05049d0`): `reports.py` (482 lines) is 154, with `journal_page.py` and `ledger.py`; `.in_` takes lists, the `str()` dates stay (`ty`).
- **Paging by cursor** (`e9e21c5`, `6cda281`, `09c6233`): the Journal and a ledger ask for what follows the last entry or line shown, so an entry added between two pages can't show twice. `line_id` is on each ledger line; `offset` stays in the API. `NOT_LINKS` in the isolation guard names the cursors.
- **The search box** (`c7b2cb2`) follows the address; **the panel** (`6e4b724`) has a Show more past 100 entries; **a reversal's link** (`dbfa091`) opens the entry it reverses, on the Journal's new `?entry=` filter when it isn't on the page.
- **Look:** the count under a list is in JetBrains Mono (`f7dcf0a`); the ledger chart's lowest money label overlapped its first month by 2.4 px, now 8 px or more apart (`d9d0bbb`). Windows and Linux baselines of `journal.png` and `ledger.png` remade (`9e3bd50`, `a93c19a`, `20b815a`); only those two changed.
- **Documents:** the glossary's six words, `accounting.md` (API, pages, Decisions), `testing.md`, REVIEW.md's rows.
- **CI passed on `4fd2e21`** (run 52947917925, 31 Dec 2026), the last commit before the Minors' fixes, merged as PR #59 before them; the Minors' fixes are on `docs/improve-minor-accounting` (see below), where CI passed on their original commit `718aa47` (run 52951940965). **Review:** the `reviewer` subagent found no Critical and two Important, both fixed in `4fd2e21`: Show more with nothing to add and "Show every entry" / an off-page reversal link dropped the keyboard focus. Its six Minors are fixed in `df1ae37`, among them a number too large for the database, which was a 500 and is a 422 now (`MAX_ID`).
- **Left open:** Journal U3 and U4 and the books' M2 (outside this branch). A frontend test, `ProfitLossPage.test.tsx` "month before January 1000", failed once under load (1.97 s) and passed alone 23 of 23.
- **Next:** push, CI, the review and the IMPROVE pass; then Copilot and the look.

## The tests-and-guards branch's IMPROVE pass (30 Dec 2026)

Branch `docs/improve-minor-tests-guards`, from `main` at `47a4fe3` (PR #57, merged before this pass, as AGENTS.md allows).

- **CI:** passed on `fb9d98d` (run 52808522858) and on the merge (run 52809164737), recorded in the entry below and in REVIEW.md (`321eb9b`).
- **What went wrong:** a lint guard let through a spelling its probe hadn't tried, a third time: a `disabled` in a spread (busy controls' M1), then the PDF guard's `../pdf/render` from a page and the exemption of all of `billing/pdf/`, `PdfPreview.tsx` included (the review's I1 and I2). The open M3, a conditional spread, is a fourth spelling, still out of reach.
- **The check** (`321eb9b`): `scripts/eslint-guards.test.mjs` lints 19 snippets with the real `frontend/eslint.config.js`, each as a file in the folder that would write it: 13 that a guard refuses and 6 that it allows (the exempt files, an exemption's other guard, an `<option disabled>`). Shown on the old configs first: 4 failures on `65650bf`'s, exactly I1 and I2, and 8 on `c927204`'s; 19 of 19 on today's. In `testing.md`'s Scripts suite, and a Known traps row in REVIEW.md.
- **Nothing stale found:** the open findings' line numbers (`keyboard.spec.ts:183`) still hold.
- **IMPROVE.md:** step 2 now says to probe a guard with every way real code would write it, from the folder that would write it, and to lint the exempt files too.
- **Checks:** `npm run test:scripts` 36 of 36; the commit hook's lint and gitleaks passed. Only a test script and documents changed, so the other suites weren't run again.

## The open Minor findings: tests and guards (30 Dec 2026)

Branch `fix/minor-tests-guards`, from `main` at `c927204`. Intent and plan in [changes/fix-minor-tests-guards/](changes/fix-minor-tests-guards/). The first of four branches the person chose for the open Minor findings: tests and guards, then Accounting, then Copilot, then the look. Nothing a person sees changed. Each new test or guard failed first, on the old code or with its bug put back by hand.

- **Lint** (`65650bf`): a `disabled` in a spread of a written-out object, and a static import of `@react-pdf/renderer` or `billing/pdf/`'s render, document and fonts files outside that folder. `import * as R from "react-router"` was already refused, so address M4 was "Not so".
- **The chart of accounts** (`2de4096`): `words.test.ts` reads `journal.py`'s `ACCOUNTS`.
- **Backend** (`4666388`): a bill with the same supplier and number in two companies; writes to the other company's records a 404 both ways; the reads guard counts its 34 GET routes exactly and reads each record's route for the seed's last record too; exactly $100 billion saves and a cent more is refused, as cases in `shared/cases.json` for quotes and invoices.
- **Copilot** (`5c0abaf`): the running card by Enter and Space, with focus on its heading; Stop while a change saves; the card's text on `cerulean-tint`, which passes in both modes, so no colour moves to the look branch.
- **The PDF's Turkish letters and the first-paint theme** (`be6e409`): `fonts.test.ts`, and `theme.test.ts` running `index.html`'s script against `theme.ts`.
- **End to end** (`b622069`): a 403, and Copilot's 429, 502 and 503, count only in a test that lists them in `expectedApiErrors`; the full run found one, Copilot's limit test (429), and none with a 403. The Tab walk goes to the end of each page, at most 200 stops.
- **Helpers** (`d7d8159`): `test_journal.py` takes `first` and `another_category` from the frozen `test_books_checks.py`; `pages.test.tsx` queries by role. No e2e regex is in three or more specs, and the "21 Dec 2026" in `light-unchanged.spec.ts` is right (`fcaaf65`), so Journal M7 was "Not so".
- **F4, the frontend suite under load: not reproduced.** 953 of 953 alone (slowest test 1.14 s) and twice beside the backend suite, which slowed from 98 s to 138 s and 128 s (slowest test 1.25 s). Nothing changed in those files or the Vitest config since 29 Dec. No code changed.
- **Skipped, the person's choice:** the pipeline's late-move guard in a unit test (multi-user M3) and the address's two queued changes (address M3).
- **Spec:** `testing.md`, `interface.md`, `billing.md`, `accounting.md`. REVIEW.md marks the 23 rows. Left for later branches: `reports.py`'s `str()` dates and `.in_(dict)` (books M8), and a Copilot question left running after sign-out (Copilot M7).
- **Checks:** `npm run check` passed in one run on `d7d8159` plus these documents (30 Dec 2026): lint and types, gitleaks, scripts 17 of 17, backend 1,293 (99.38%), frontend 953 (97.42% of statements), end to end 318 of 318 in 13.5 min. **CI passed on `fb9d98d`** (run 52808522858), merged as PR #57 (`47a4fe3`); CI passed on the merge (run 52809164737). The IMPROVE pass is on `docs/improve-minor-tests-guards`, from `47a4fe3` (above).
- **The review** (the `reviewer` subagent; [REVIEW.md](REVIEW.md#30-dec-2026-the-open-minor-findings-tests-and-guards)): ready to merge with fixes, no Critical, two Important. I1 and I2, the PDF guard missing `../pdf/render` and exempting `PdfPreview.tsx`, fixed in `16329b9`, each shown by a probe that linted clean before. M6 and M7 fixed in the documents. Open: M1 to M5, Minor. After the fix, lint and types passed (the hook, and `npm run check:quick`); the tests weren't run again, as only `eslint.config.js` and documents changed since the full check.

## The person's tasks on Supabase and Render (30 Dec 2026)

Branch `docs/person-tasks-done`, documents only. The person reports that [Yapılacaklar](#yapılacaklar) 2 to 4 are done (Supabase's settings, the image and its by-hand checks, the service on Render) and the books' first deploy to Render with `npm run books:check` on the real data. Recorded as they report it: nothing here touches Supabase or Render, so none of it was checked by the agent. REVIEW.md's I3 (26 Nov 2026) is marked settled. Still open: item 1, the person's own by-hand pass in both themes and both languages, with the native date picker. **CI passed on `f10196a`** (run 52790277868), merged as PR #56 (`c927204`); CI passed on the merge (run 52790674650).

## First-look contrast's review and the IMPROVE pass (30 Dec 2026)

Branch `fix/first-look-contrast-review`, from `main` at `9979eff` (PR #53). The entry is in [REVIEW.md](REVIEW.md#30-dec-2026-first-look-contrast).

- **The review:** no Critical or Important, four Minor, all fixed. M4, the tooltip's counts in Instrument Sans, got a test that failed first, and `tooltip-won-lost.png` was remade once more on Windows and Linux (`8a5aead`, `45ea344`).
- **IMPROVE, what went wrong:**
  - **Recharts' defaults** gave three findings on one tooltip and two charts (the outline, the rows' colour and order, the counts' font), found one at a time, each needing the shots remade. Added to REVIEW.md's Known traps, and to IMPROVE.md's step 1: look at all of a part's defaults together.
  - **Why the tests missed them:** `contrast.test.ts` reads `styles.css`, not a library's inline styles, and the light-mode screenshots had taken the faint rows as their baseline. `theme.spec.ts` now reads the highlights and rows in the browser.
  - **Numbers not in JetBrains Mono** is a third time, so REVIEW.md's line now says to hover each chart.
  - **Recorded items not marked fixed** (M1): REVIEW.md's log intro now says to search for them before asking for a review.
  - **The full check caught** an `#ccc` written in a JSX comment (`tokens.test.ts`); once, no rule.
- **Checks:** `npm run check` passed on this branch at `45ea344` plus these documents (30 Dec 2026): scripts 17 of 17, backend 1,248 (99.38%), frontend 939 (97.23%), end to end 318 of 318. **CI passed on `36732df`** (run 52785089886), merged as PR #54 (`b3bc7f6`), and CI passed on the merge (run 52785390627).

## First-look contrast (30 Dec 2026)

Branch `fix/first-look-contrast`, from `main` at `8426f06`. Intent and plan in [changes/fix-first-look-contrast/](changes/fix-first-look-contrast/). The person pushed it; **CI passed on `a70291a`** (run 52778276518), and it was merged as PR #53 (`9979eff`) before the review, with CI passing on the merge (run 52778953073). The review, its fixes and the IMPROVE pass are on `fix/first-look-contrast-review`, from `9979eff` (below).

- **Lost on a fill** (`d78a265`): `STAGE_STYLE.lost` was Midnight on Raspberry, ≈3.3:1, the one exception `contrast.test.ts` carried (`KNOWN_EXCEPTIONS`). It now takes `raspberry-deep` with white, ≈5.7:1, as Qualified takes `cerulean-deep`. The funnel test, with the exception taken out, failed first. **Found on the way:** the pair is never drawn. The funnel runs from New to Won (`FUNNEL_STAGES`), and the board and the stage badge use only Lost's dot and chip. So nothing on screen changed, light mode included.
- **The charts' hover highlight** (`44de48e`, `8fb33f0`): the light frame in dark mode was Recharts' own `#ccc` stroke, which it adds to a cursor given only a fill. It wasn't on the tooltip boxes: their edge, measured, goes from the panel straight to `tooltip`. It framed the Balance sheet's and the won-and-lost chart's band, and drew Profit and loss's cursor line, a composed chart's. The bands now have `stroke: "none"`, and Profit and loss's line uses `grid`, like the revenue chart and a ledger. The dashboard's won-and-lost chart had the same cause, so it's fixed too. A new test in `theme.spec.ts` hovers the five charts in each mode and reads the cursor's fill and stroke. It failed first on those three, with `#ccc`. The first full check then failed `tokens.test.ts`'s "no component writes a colour of its own" on the `#ccc` in two JSX comments, so `8fb33f0` rewords them.
- **Light mode:** only `tooltip-won-lost.png` differed, by the band's outline: 198 pixels on Windows, 1,012 on Linux, all inside the band's box. It was remade on Windows (`44de48e`) and by `npm run baselines:linux` from that commit (`80837b9`). The other 30 shots still matched.
- **Spec:** `visual-design.md` (the token table, the paragraph on fills that carry text, the charts' highlight, and a new decision for Lost), and `testing.md` (the Theme suite and the baselines' history).
- **`ui-check`** on `dev:local`, at 1440, in both themes and both languages (about 168k tokens, 172 steps, 3.5 min):
  - It hovered the dashboard's revenue and won-and-lost charts, Profit and loss, both of the Balance sheet's bars and the Cash ledger. Each highlight was in the mode's tokens with no outline, the tooltips had no border, the funnel was unchanged, and there were no console errors.
  - **Found, older than this change:** in the light won-and-lost tooltip the Won row was Sea Green text on white (≈1.9:1) and Lost Raspberry (≈3.6:1), with Lost first and a space before the colon (dark mode's U3). The person asked for it in this change.
  - Not seen: 1280, System, and keyboard-driven tooltips.
- **The won-and-lost tooltip's rows** (`234f060`): in ink in both modes, Won first as in the legend, "Won: 2". A test in `theme.spec.ts` reads the rows in light, dark and Turkish, and failed first on all three. `tooltip-won-lost.png` was remade once more, on Windows (`234f060`) and on Linux (`e094723`), and looked at; the other 30 shots still matched on Windows. `ui-check` wasn't run again for it: the new shots and the test are what was seen.
- **Checks:** `npm run check` passed on `e094723` (30 Dec 2026): lint and types, gitleaks, scripts 17 of 17, backend 1,248 (99.38%), frontend 939 (97.22%), end to end 318 of 318.

## Aged balances' review and the IMPROVE pass (30 Dec 2026)

Branch `fix/aged-balances-review`, from `main` at `ecee007` (PR #50, which merged Aged balances before its review). The review's range is `0eadaf3..f5fa47c`. Its entry is in [REVIEW.md](REVIEW.md#30-dec-2026-aged-balances).

- **The review** (the `reviewer` subagent, about 246k tokens, 52 steps, 2.6 min): no Critical, two Important, four Minor, each checked before it was fixed. All six were fixed in `841b74f`.
  - **I1:** a document paid before its own date was left out, so the totals differed from the books. The person chose to keep it below zero, as paid ahead, over refusing such payments or making an exception in the spec.
  - **I2:** the dimmed Today button was ≈3.4:1 in dark mode. Now a secondary button that does nothing has no fill and an outline. The same style also changed ConfirmDelete's Cancel while it deletes, which the review didn't see.
  - **M1:** Today now clears a later day typed on today.
  - **M2:** an emptied date field asks for nothing. Chrome reports `""` while a part is cleared; this was tried on a bare input first.
  - **M3:** the View buttons are `on-panel`.
  - **M4:** each stated behaviour now has a test that fails with its line broken. That was tried for eight lines, and the e2e bar scale was off by 140px without it.
  - All of it was looked at in both modes on `dev:local`, with a paid-ahead invoice made and then deleted. That left a reversal in the local books.
- **IMPROVE:**
  - **What went wrong:**
    - A new colour pair wasn't added to `contrast.test.ts`, for the third time: Copilot's M5, dark mode's D6, now I2. The rule in REVIEW.md didn't hold, so `ee5cbac` makes it a check. The test reads `styles.css` and checks each class's text on the background it ends up with: its own, or the one of the rule its state builds on. On `f5fa47c`'s styles it finds I2; a text colour it can't place fails.
    - Its first draft crossed every colour of a class with every background and raised false alarms, so each rule is now paired with the rule it builds on.
    - It doesn't read Tailwind classes in components, so REVIEW.md's line now points the review there.
    - Unguarded stated behaviours were found by three reviews running (the Balance sheet's M2 and M6, now M4). REVIEW.md's "Before asking for a review" now asks the author to break each Review Focus item once and see a test fail.
    - I1 is a first: an invariant tested only on the sample data, which had no paid-ahead document. The nearest earlier finding, Profit and loss's M6, was a gap in the spec, so no rule was added.
    - IMPROVE.md's step 2 now says to reproduce a fixed bug with the file from before the fix, and not to loosen a check that raises false alarms but to model what pairs with what.
  - **Left for the person:** a mutation-testing tool (Stryker for the frontend, mutmut for the backend) would turn "break each Review Focus item once" into a check. It would mean a new dependency and minutes per run, so the hand step comes first. If a fourth review finds an unguarded behaviour, I recommend trying Stryker on the changed files only. The person agreed (30 Dec 2026): the hand step for now, Stryker if a fourth review finds one.
- **Checks:** `npm run check` passed on `ee5cbac` (30 Dec 2026, PowerShell):
  - lint and types, and gitleaks;
  - scripts 17 of 17;
  - backend 1,248 tests at 99.38%;
  - frontend 939 tests in 62 files at 97.22% of statements;
  - end to end 313 of 313 in 14.5 min.
- **CI:** passed on `cfc6a87`, the branch's last commit (run 52756193788), merged as PR #51 (`83b7972`); CI passed on the merge (run 52756369074). This line is on `docs/aged-balances-review-ci`, from `83b7972`.
- Issue #11 is still open, as PR #50 doesn't name it.

## Aged balances (issue #11, 30 Dec 2026)

Branch `feat/aged-balances`, from `main` after PR #49 (`0eadaf3`). Folder [changes/feat-aged-balances/](changes/feat-aged-balances/). The person chose the recommended option for all four of the intent's decisions: the buckets from Sea Green to `raspberry-deep` (the dashboard has no Money section chart to match), six older paid sample records left unpaid rather than new ones added, a row's documents opening in place, and a native date input up to today.

- **The sample data** (`9c341aa`, `44f36d0`): INV-0028, INV-0026 and INV-0022 (55, 75 and 135 days overdue) and LS-77105, PR-11688 and BEH-7310 (33, 70 and 130) unpaid, so both views have every bucket. Profit and loss is unchanged; the books hold 141 entries; the Balance sheet paragraph still holds on the tests' date (its check passed). Five light-mode baselines remade on Windows and then on Linux (Docker Desktop started for it).
- **The route** (`d5a6061`): `GET /api/accounting/aged-balances?on=`, both views from the journal's Receivable and Payable by source, three queries in one `db.read()`; in `READS` and `QUERIES`. Its test proves every boundary day (0, 1, 30, 31, 60, 61, 90, 91) and the totals against `/accounts?on=` on the Balance sheet's 12 days.
- **The page** (`1567e5e`, `8605f6f`, `f6a39c0`): the rules in `agedBalances.ts`, the page and its bars, `?view=` and `?on=` through `useAddressParams` (two changes in one `act` with `fireEvent`, failing when a change starts from the drawn address, tried), the coming-soon panel gone (searched in the whole of `docs/`: only history mentions it).
- **End to end** (`090ccbc`, `f6a39c0`): `aged-balances.spec.ts`, the empty and error states in `states.spec.ts`, the page in `CHART_SCREENS`.
- **By eye** (`ui-check`, both themes, both languages, 1024 to 1440, on a fresh `seed:local`, its backup kept): one Important, the table spilling out of its panel at 1024 and beside Copilot, and three Minor (tiny bar parts hidden by the separator, open rows' columns not lining up, the View buttons moving under the day's message). All four fixed in `f6a39c0`: the table scrolls in its panel and the tooltip is drawn in the page's body, parts are at least 6px, the documents' columns are fixed, the View has its own label; the end-to-end check at 1024 fails without the scroll and without the minimum (tried). A second `ui-check` found nothing. Left as it is: in a narrow panel the sideways scrollbar is under the table, so the cue above the fold is a heading cut mid-word; the date field shows the browser's own date format, as the Journal's do.
- **Checks:** `npm run check` on `f6a39c0` passed (30 Dec 2026, Git Bash): lint and types, gitleaks, scripts 17 of 17, backend 1,247 tests at 99.38%, frontend 933 tests in 62 files at 97.22% of statements, end to end 313 of 313 in 12.2 min.
- **CI:** passed on `f5fa47c`, the branch's last commit (run 52748149879). The person merged it as PR #50 (`ecee007`) before the review; CI passed on the merge (run 52748352462). The review and the IMPROVE pass are in the section above.

## The Balance sheet's review and the IMPROVE pass (30 Dec 2026)

Branch `fix/balance-sheet-review`, from `main` at `045dfc7` (PR #47, its tree `f58bb26`'s), as the person merged the change before its review; no commit was left behind to move. No folder: the change's own is [changes/feat-balance-sheet/](changes/feat-balance-sheet/). The branch's range on `main` is `51ee2f8..045dfc7`.

- **Review** ([REVIEW.md](REVIEW.md#30-dec-2026-the-balance-sheet)): the `reviewer` subagent (about 221k tokens, 52 steps, 3.7 min), each finding checked against the code. Ready to merge, with fixes. Fixed in `57aeaf8`: I1 (presses in one `act`, failing with the step from the drawn stop), M1 (the sample figures from the tests' date), M2 (`states.spec.ts` keeps an empty day's axis, failing without the empty bar), M4 (the difference to the cent, in mono), M5 (the layout), M6 (the figures kept when a reload fails). M3 wasn't so: Chrome's own range input moves on Alt+Left too.
- **What went wrong** (IMPROVE step 1): the merge before the review is the way here. While building, two guards from earlier changes caught their mistake before a commit: `i18n.test.ts` the coming-soon line left in `interface.md` (Profit and loss's I2), and `ui/architecture.test.ts` `NoData` missing from the `ui/` line; an end-to-end selector matched three elements (once). `ui-check`'s three findings, all fixed in `19b347c`: no test drew the empty day's chart (jsdom draws none, and no end-to-end test opened a day of zeros: now M2's test), and the slider's track colour and its month names under the stops are the look, which no screenshot baseline shows for this page. The review found two rules held only in words slipping again (M1, M5) and a test that couldn't fail (I1). CI passed on `f58bb26`; nothing passed here and failed there. Vite served the old CSS for `.range` until the dev server restarted, once.
- **The rules made checks** (`527c53c`, IMPROVE steps 2 and 3): `ui/architecture.test.ts` now fails on a backend module `architecture.md` doesn't name and on a file of a frontend folder whose line lists its files (`accounting/`); run over the whole code first, it found only this change's and Profit and loss's files (migrations' versions are named as a folder). A backend test checks `sample-data.md`'s balance sheet paragraph against the route on the tests' date. Both failed first on `main`'s documents. The address trap in REVIEW.md now asks for presses in one `act` with `fireEvent`; the pattern was searched: of the nine pages on `useAddressParams`, only Profit and loss and the Balance sheet step from the address, and both have that test.
- **The chart screens' list** (IMPROVE step 3): `keyboard.spec.ts`'s check that Tab never stops inside a chart walked a fixed list of three screens, without the Balance sheet (found looking at the review's "Not checked" Tab walk). The list is `CHART_SCREENS` now, and each screen's focus-ring walk fails when a screen not in it draws a chart: it failed on the Balance sheet only, which then passed the chart walk (both modes, 56 tests).
- **IMPROVE.md** (step 7): a test-gap finding on code that's right is shown failing on a mutation of the line it guards; a finding resting on what the browser does is tried on a bare element first (M3); the review's "Not checked" list is read for guards to look at.
- **Checks:** `npm run check` on `527c53c` passed (30 Dec 2026, Git Bash, `C:\` path): lint and types, gitleaks, scripts 17 of 17, backend 1,229 tests at 99.40%, frontend 908 tests in 60 files at 97.38% of statements, end to end 305 of 305 in 12.3 min. After it only `keyboard.spec.ts` changed, and its 56 tests passed alone, with the documents.
- **CI:** pushed by the person; **CI passed on `c0f945f`**, the branch's last commit (`gh run list`, run 52731496853, 30 Dec 2026), and the person merged it as PR #48 (`f249b13`); CI passed on the merge (run 52731644308). That record went on `docs/balance-sheet-review-ci`, from `f249b13`: pushed by the person, **CI passed on `8774474`** (run 52732202543), merged as PR #49 (`0eadaf3`); CI passed on the merge (run 52732391105). This line is on `feat/aged-balances`, from `0eadaf3`.

## Balance sheet (issue #9, 30 Dec 2026)

Branch `feat/balance-sheet`, from `main` after PR #46 (`51ee2f8`). Folder [changes/feat-balance-sheet/](changes/feat-balance-sheet/). The person chose A for both of the intent's decisions: a figure below zero moves to the other bar (Overdrawn cash, Loss to date), and the Journal gets a Revenue and expenses choice for Profit to date's link.

- **The route** (`3b5322e`): `GET /api/accounting/balance-sheet?on=`, the 12 days (the end of each of the last 11 months and today) from one grouped query in one `db.read()`; in `READS` and `QUERIES`. Its test checks every day against `/accounts?on=` on the sample data, both sides equal.
- **The Journal's Revenue and expenses** (`53021e3`): `account=revenue_and_expenses`, Revenue and the ten expense accounts, the Journal's only; a 404 on the ledger, the months and the entries.
- **The page** (`b0ae837`, `1ed1b0a`, `19b347c`): the rules in `balanceSheet.ts`; a native range slider (not Radix's, see accounting.md's Decisions) with `?at=`, two stacked bars, two columns with links and totals, the balanced sign or the difference, the empty, loading and error states, in both languages. `NoData` moved to `chartParts.tsx`.
- **End to end** (`584106b`): `accounting.spec.ts` walks all 12 stops with the keyboard against the route, and Cash's and Profit to date's links; `states.spec.ts` the empty panel. No screenshot baseline shows the page.
- **By eye** (`ui-check`, both themes, both languages, 1440 and 1024): its first pass found a blank chart on a day with nothing in the books, Chrome's near-black track in light mode and the month names drifting from their stops; all three fixed in `19b347c` and checked again. Left as it was: the chart's hover box has a light outline in dark mode, as Profit and loss's does (older than this change). The local database showed no figures before October, which the sample data's fresh copy does have (the e2e walk and the backend test check it), so it's likely an older seed there.
- **Checks:** `npm run check` on `19b347c` passed: lint and types, gitleaks, scripts 17 of 17, backend 1,228 tests at 99.40%, frontend 902 tests in 60 files at 97.38% of statements, end to end 304 of 304.
- **CI:** pushed by the person; **CI passed on `f58bb26`**, the branch's last commit (`gh run list`, run 52721355109, 30 Dec 2026), and the person merged it as PR #47 (`045dfc7`). The review and the IMPROVE pass: [below](#the-balance-sheets-review-and-the-improve-pass-30-dec-2026).

## `dev:stop` stops only this checkout's server, after an OpenCodeReview pass (29 Dec 2026)

Branch `fix/dev-stop`, from `fix/open-findings` (`64404ef`), before any of the stack was pushed. Folder [changes/fix-dev-stop/](changes/fix-dev-stop/). The person had the stack reviewed with Alibaba's OpenCodeReview (`ocr` 1.15.5, installed for this checkout only in the git-excluded `.tools/ocr/`, with its Claude Code plugin in local scope), then asked for the best of its risks and advice as the next work, done, with Codex as the next reviewer.

- **M1** (`865c009`): a process is this checkout's only when its command line names the folder as a whole folder and no other worktree names it more closely; tried with stand-ins on port 8000: one under `Ordo-yedek` was left alone, one under this checkout stopped.
- **M2** (`865c009`): a stop `taskkill` or `kill` refuses is printed with its reason, not counted, and `dev:stop` exits with 1.
- **Scripts get tests:** `scripts/dev-stop.test.mjs` with `node --test`, `npm run test:scripts`, the first suite of `npm test` (AGENTS.md, `testing.md`, `architecture.md`).
- **F1** (`c45b0d3`): the full check skipped `organizations.test.tsx`, then `quotes.test.tsx`, when the warm-up outlasted 900 ms; the 15 warm-ups wait with `WARM_UP` (5 s).
- **F2**: the bill's page showed its Accounting panel after the delete; fixed in the app by `3372cb0` on `fix/open-findings` (Loading through `useLeaveDeleted`, merged as PR #44), and `billing.spec.ts` also waits for the list first (`2104a0c`). `main` was merged into this branch for it, and `leaveDeleted`'s tests go through `useLeaveDeleted`.
- **Checks:** `npm run check` on `865c009`: lint and types (`check:quick`) and gitleaks passed; scripts 12 of 12; backend 1,213 tests at 99.39%; the frontend suite failed on `organizations.test.tsx`'s warm-up (F1), and a second run on `quotes.test.tsx`'s (F1). On `c45b0d3`: frontend 877 tests in 58 files at 97.43% of statements; end to end 301 of 302, `billing.spec.ts:89` failing, alone too (F2). On `2104a0c`: `billing.spec.ts` 4 of 4 alone. **`npm run check` passed in one run on `d67c90a`** (29 Dec 2026, PowerShell, `C:\` path), after Codex's fixes: lint and types, gitleaks, scripts 17 of 17, backend 1,213 tests at 99.39%, frontend 881 tests in 58 files at 97.43% of statements, end to end 302 of 302. After `main` was merged in (`b475cc8`, PR #44): on `b475cc8` lint and types, gitleaks, scripts 17 of 17 and backend 1,213 at 99.39% passed, and the frontend failed on `i18n.test.ts` (F3) and once on `Timeline.test.tsx` (F4); on `eb4f174`, which changed only that test, the frontend's 881 at 97.43% and end to end 302 of 302 passed, after one more frontend run that lost 46 tests in `CopilotPanel` and `ImportPage` to the 5 s limit under load, both files passing alone in 14 s (F4).
- **Codex's review** (`d67c90a`, [the log](REVIEW.md#29-dec-2026-opencodereview-on-the-unpushed-stack-and-devstops-fixes)): four findings. A dirty draft's delete being stopped by LeaveGuard wasn't so (`open` sets `leaving`), now kept by a test; `leaveDeleted`'s reload is tested in `api.test.ts` and from a cached list; `dev:stop`'s exit status is tested through `stopPort` and `exitCode`; an 8.3 short path is left alone, tested.
- **Merged `main`** (`b475cc8`): PR #44 brought `fix/open-findings`' `3372cb0` and `572ebc5`; STATUS took `main`'s line, `leaveDeleted`'s tests go through `useLeaveDeleted`. **F3** (`eb4f174`): `i18n.test.ts` reads `interface.md` with LF line ends, as a CRLF checkout found none of its tables. **F4, open:** the frontend suite loses tests to load in a full run (warm-ups, `Timeline`, `CopilotPanel`, `ImportPage`), each passing alone.
- **CI:** pushed by the person; **CI passed on `3c596c9`**, the branch's last commit (`gh run list`, run 52582102795, 29 Dec 2026), and the person merged it as PR #45 (`d8ef5b9`); CI passed on the merge (run 52582545397).

## The review log's open findings worth fixing (29 Dec 2026)

Branch `fix/open-findings`, from `docs/improve-dashboard-ticks` (`296570a`). Folder [changes/fix-open-findings/](changes/fix-open-findings/). The person asked for the best way forward on the review log's open Minor findings; the intent picks the one Important among them, four small faults a person or a request can meet, and the log's own stale rows, and says why the rest stay open.

- **No request for a record after its delete** (`27e449c`, the 27 Dec review's U2, Important): `leaveDeleted` in `api.ts` goes to the list, reloads everything but the record's own queries (its page, its timeline, its Accounting panel) and drops those once nothing watches them. Dropping them right after the reload still refetched, as the page leaves the screen only once the navigation is drawn. All six record pages use it, through `useLeaveDeleted`; each page's delete test now counts the requests after the `DELETE`. The first full run caught what that left: the old page, no longer reset by a refetch, showed the deleted bill for seconds after the navigation, and the bill end-to-end test found two links to it in its Accounting panel. The page shows Loading from the navigation on, as it did before. On the old pages the deal test saw `GET /deals/101` and `GET /activities?deal_id=101` twice, and the contact, organization, product and bill tests failed too; the quote page's test passed before as well.
- **A ledger before the year 1000** (`51400fa`, the Journal's M3): `?on=0999-05-01` was a 500 (`'999-04-01'` isn't an ISO date); it's a 422 "Choose a date" now, as anything before 1000-01-01 is, and the months write four digits.
- **The notifications region in Turkish** (`e9d4eb1`, dark mode's U4): "Bildirimler", through sonner's `containerAriaLabel`.
- **No Try again on a conversation too long** (`bd7ee8a`, Copilot's M2): the same conversation would be refused again; New conversation is the way on.
- **The log:** the four above marked fixed; billing's M1, dark mode's two D1 and D7 marked settled, with why. The address hook's U1, the books' M6 and billing's U3 already said so in their rows.
- **Left open, with why (intent):** the won-and-lost tooltip's order and colon (dark mode's U3) changes a light-mode shot whose Linux set needs Docker Desktop, so it goes with the next change that remakes the shots; Discard's Turkish, "Sil ve kapat" (companies' U7), was a wording choice for the person, who kept it (now in `languages.md`'s glossary and Decisions, and settled in the log); the by-hand dark-mode pass (D2) is the person's; the rest are tidy-ups, thin tests for code that works, cosmetic offsets and 400-line files.
- **Checks:** every check on `3372cb0`, run in a worktree of its own, as another session was working in the main folder: lint and types pass, the secrets scan finds nothing, the backend's 1,213 tests pass at 99.39%, the frontend's 877 in 58 files at 97.43%, and the 302 end-to-end tests in 13.8 min. The first full run (on `64404ef`) failed on the bill end-to-end test, which `3372cb0` fixed. Two runs failed for the machine, not the code: one while the other session's end-to-end tests ran beside it (quotes and three other files ran out of time, and pass alone), and one on the worktree's CRLF checkout, which Git's `core.autocrlf=true` makes on Windows. `i18n.test.ts` splits `interface.md` on `\n`, so on a fresh Windows clone that test fails the same way. That test was fixed on `fix/dev-stop` (`eb4f174`, its F3).
- **CI:** pushed by the person; **CI passed on `572ebc5`** (`gh run list`, run 52564710455), and the person merged it as PR #44 (`14add52`); CI passed on the merge (run 52564970784). The Discard decision (`a00293d`) was committed after the push, so it moved to `docs/open-findings-ci` from `main` by `git cherry-pick` (`243d364`), with these CI lines. Then `docs/open-findings-ci` (`243d364`, `ec9b6fa`): pushed by the person, **CI passed on `ec9b6fa`** (run 52710213216), merged as PR #46 (`51ee2f8`); CI passed on the merge (run 52710577977).

## The IMPROVE pass after the dashboard ticks, faster checks, and two tools (29 Dec 2026)

On `docs/improve-dashboard-ticks`, from `main` after PR #43 (`4f55ad5`), after the review, following [IMPROVE.md](IMPROVE.md). The change was merged before its review, which is the way here; nothing was left unpushed on its branch. The person asked for the review and the IMPROVE pass, for the two speed-ups the last pass left for them, and to choose the best way forward on the first deploy's M4 and the review log's open Minor findings.

- **What went wrong:** the review found two Minor, both in documents (REVIEW.md). M1 was `architecture.md`'s `chartParts.tsx` line left behind a second time (ChartArea in the chart follow-ups' M5, now `moneyTicks` and `axisTicks`); M2 was STATUS waiting for the push, as it does until CI is recorded. CI passed on `e2c0702` and on `4f55ad5`; nothing passed here and failed there. While building the change, a `dev:local` stopped from outside its terminal again left its backend on port 8000, the fourth time.
- **The line left behind, now a test** (`650424d`): `ui/architecture.test.ts` fails when a file that `architecture.md`'s `ui/` line lists with brackets has an export they don't name in backticks. It failed first on `axis`, `MoneyTooltip` and `TextAlternative`, named only in words, and with `axisTicks` taken out of the line it named `axisTicks`. The trap "The spec left behind" in REVIEW.md says so.
- **Lint and types side by side** (`bf3969d`): `check:quick` runs its five parts at once with `concurrently --group` (already a dependency), each part's output whole and prefixed with its name; `lint` and `typecheck` still run them one after another. Measured on this machine: warm 11.6 to 14.0 s before, 7.3 to 7.8 s after; after an edit 12.6 to 13.7 s, 8.7 s; cold 27.2 s, 19.3 s. Only lint beside types gave 11.4 s, so the five parts it is. A `debugger` and a type error in one file still failed it, each under its own part, the other parts running to the end. The last pass had held back because the output would mix; `--group` keeps it apart.
- **The commit hook skips what nothing staged touches** (`bf3969d`): `lefthook.yml` formats, then runs the checks side by side, the frontend's ESLint and `tsc` only when `frontend/`, `shared/` (whose JSON `tsc` reads) or the root `package.json` or lock file is staged, and ruff and ty only for `backend/`, `pyproject.toml`, `uv.lock` or `.python-version`. Tried with the change staged: a document's commit 16.0 s before, 3.9 s after; a frontend and a backend file 18.8 s and 10.5 s; a staged `debugger`, a type error in each half and an unused import each failed the commit.
- **The first deploy's M4, one command** (`953a3a2`): the deploy and the shared data are the person's, so `npm run books:check` runs the books' seven frozen checks on every company in the shared database, through the frozen file's own `check_the_books`, in one `db.read()` (read-only on Postgres). It prints `ok` or `FAIL` per company, with the check's name. `npm run books:check:local` passed on the local sample company. `test_check_books.py` failed first, with no module. Not run on Supabase: that's for the person, after a deploy.
- **A leftover dev server, now a script** (`c91dbe8`): reproduced first (`dev.mjs` killed alone left uvicorn on 8000 and Vite on 5173, their shells gone, so `taskkill /T` from the top can't reach them). `npm run dev:stop` starts from each port's listener, checks it runs from this checkout, climbs to the server's highest live ancestor, never a terminal window, and stops that tree. It freed both ports with nothing left, stopped a live `dev:local`, left a `cmd /k` window open and a stand-in on port 8000 alone. AGENTS.md says to stop a dev server you started with it, and `dev.mjs`'s taken-port message points to it.
- **Checks** (29 Dec 2026, PowerShell, `C:\` path): `npm run check` on `650424d` passed in one run in 16.9 min: lint, types and gitleaks; backend 1,212 tests at 99.39%; frontend 875 tests in 58 files at 97.42% of statements; end to end 302 of 302 in 12.6 min. Pushed by the person; **CI passed on `296570a`** (`gh run list`, run 52564678718); it reached `main` in PR #44, under `fix/open-findings`.
- **The review log's open Minor findings:** about 70 across eleven entries. Fixing the ones worth fixing goes on a change of its own, `fix/open-findings`, from this branch: its intent says which and why.

## Round money ticks on the dashboard and a ledger (29 Dec 2026)

Branch `fix/dashboard-ticks`, from `docs/improve-chart-follow-ups` (`2a30118`; `main` after PR #41 with the commit recording CI on `89019aa`). Pushed by the person; **CI passed on `e2c0702`** (run 52507265088), and the person merged it as PR #43 (`4f55ad5`) after PR #42, before the review; CI passed on the merge too (run 52507457491). Folder [changes/fix-dashboard-ticks/](changes/fix-dashboard-ticks/). The person asked for U1 from [the chart follow-ups' review](REVIEW.md#29-dec-2026-chart-follow-ups-and-the-linux-baseline-check), and ruled that a ledger's chart, with the same axis, comes too.

- **One rule for every money axis** (`c173641`, `09ab4f3`): `moneyTicks` moved from `profitLoss.ts` to `ui/chartParts.tsx`, with its tests, unchanged. `axisTicks` there is `moneyTicks` over a chart's values, or `$0` to `$100k` when every one is zero, since the dashboard's revenue chart and a ledger's are drawn even with nothing in them. Its tests: positive values, all below zero, all zero.
- **The dashboard's revenue chart** (`db1bbd6`): `revenueTicks` gives it `axisTicks` over revenue won and expected revenue. The sample data itself read `$314.4k`, so the end-to-end check failed on it first; a second one changes the answer to one month of $12,350, which gave `$3.5k` steps to `$12.4k` and now gives `$0`, `$5k`, `$10k`, `$15k`. The empty dashboard's axis is checked as `$0` to `$100k` in `$20k` steps; it had `$25k` steps.
- **A ledger's chart** (`09ab4f3`): `axisTicks` over the 12 balances. The sample Cash ledger was round already; the same changed answer gave `$3.5k` steps to `$14k` and failed first.
- **The baselines** (`32b83a0`, `9805855`): `dashboard.png`, `tooltip-revenue.png`, `ledger.png`, and `copilot-empty.png` and `user-menu.png`, which show the dashboard behind them, remade on Windows and then on Linux (Docker Desktop started for it). On both, the changed pixels lie inside the chart's box and nothing else moved; the dashboard's axis now runs `$0` to `$400k`, the Cash ledger's `-$20k` to `$60k`. The other 30 shots still matched, and the Linux run passed at its first try.
- **`ui-check`** on the dashboard (its three periods) and the Cash, Revenue, Receivable and Tax payable ledgers in local mode, both themes and languages at 1440: every tick round, `$0` among them, at most six, tooltips as before, no console errors; no finding. Not seen: the empty dashboard (the end-to-end check covers it), 1280.
- **Checks** (29 Dec 2026, PowerShell, `C:\` path): `npm run check` on `9805855` passed in one run: lint (the Linux check included), types and gitleaks; backend 1,208 tests at 99.39%; frontend 873 tests in 57 files at 97.42% of statements; end to end 302 of 302 in 12.7 min.
- **Review** ([REVIEW.md](REVIEW.md#29-dec-2026-round-money-ticks-on-the-dashboard-and-a-ledger)): `reviewer`. Ready to merge; no Critical or Important; two Minor in the documents, both fixed on `docs/improve-dashboard-ticks` (below).

## The IMPROVE pass after the chart follow-ups, and cheaper checks (29 Dec 2026)

On `docs/improve-chart-follow-ups`, from `main` after PR #40 (`06e7f3b`), after the review's fixes, following [IMPROVE.md](IMPROVE.md). Pushed by the person; **CI passed on `89019aa`** (run 52496537156). The person also asked for ways to make the work cheaper and faster; each change below was measured before and after on this machine.

- **What went wrong:** the person merged the change before its review, which is the way here. Both Important findings were in the change's own work: I1, the earliest period's page tests used only the year, so the month's name of the period before went untested; I2, the new Linux check was tried on committed states only, never at the moment the commit hook runs it, with a new shot staged. `ui-check` found the dashboard topping out at `$314.4k` after `accounting.md` had said it showed no half, written without looking. CI passed on `f117577` and on `06e7f3b`; no test passed here and failed there. Twice today, stopping `dev:local` from outside its terminal left its backend holding port 8000; the second start then failed, and `ui-check`'s first minutes had no app.
- **The turn-end check skips a turn that changed nothing** (`.claude/hooks/stop-check.mjs`): a fingerprint of HEAD, every change against it and every untracked file's content, written only after a pass. Measured: 25.7 s for the first run, 0.3 s with nothing changed, the checks again after an edit, and a lint error blocked twice in a row, so a failure is never remembered.
- **Lint and types keep caches on a developer's computer** (`frontend/package.json`): Prettier and ESLint by content, `tsc --incremental`, in `frontend/node_modules/.cache/ordo/`. Prettier 4.5 to 1.8 s, ESLint 12.2 to 4.5 s, `tsc` 9.4 to 3.9 s; `check:quick` 27.5 s before, about 16 s after an edit. With a warm cache a `debugger` still failed ESLint and a signature that broke another file still failed `tsc`. ESLint here has no type-aware rules, so a file's cached result can't go stale the way ruff's did; CI has no cache. The commit hook runs the same scripts, so each commit's checks get the same saving.
- **A taken port stops `dev:local` before anything starts, naming the process** (`scripts/dev.mjs`): seen three times (19 Dec, twice on 29 Dec). Tried with a stand-in holding port 8000: nothing started and the message gave its PID and command line; with both ports free, it started as before. AGENTS.md says so, and that an agent stops only a leftover it started.
- **Rules made stronger** (REVIEW.md): "The spec left behind" now says a sentence about a screen the change doesn't touch is written only after looking at it. "How a review runs" now says how to brief `ui-check` so it costs less: its walk took about 300k tokens, 375 browser steps and 9 minutes on three screens, much of it a Tab walk that `keyboard.spec.ts` already makes. `ui-check`'s own instructions say a brief narrows its walk.
- **Not done then, both done in the next pass** (above, `bf3969d`, at the person's word): running lint and types side by side in `check:quick` and the commit hook would save about 4 s more on a warm run and 10 s on a cold one, but mixes their output, which the hook passes back; skipping ESLint and `tsc` in the commit hook when only documents are staged would save about 6 s on a documents-only commit. Neither seemed worth the change.
- **Stale text:** the hashes the review entry and the section below cite were changed by the cherry-pick to this branch; each picked commit has the same tree as before, so the checks still hold.
- **IMPROVE.md:** after a cherry-pick, update the hashes the records cite and compare the trees; step 2 tries a commit-hook check at the hook's own moment, with the change staged (I2); a new step 4 measures each part before making the work cheaper, proves a warm cache still catches an error in the file and across files, and counts a subagent's cost.

## What Profit and loss's review left open, and the Linux baselines as a check (29 Dec 2026)

Branch `fix/chart-follow-ups`, from `docs/improve-profit-loss` (`ae11f91`), merged as PR #40; the review's fixes and the IMPROVE pass on `docs/improve-chart-follow-ups`. Folder [changes/fix-chart-follow-ups/](changes/fix-chart-follow-ups/). The person asked for U1, U3 and M4 from [the review](REVIEW.md#28-dec-2026-profit-and-loss), and for the first of the IMPROVE pass's options below: the Linux baseline check in `npm run lint`.

- **The Linux baselines are a lint check** (`c4aaf11`): `scripts/check-linux-baselines.mjs` fails when the last commit that changed a Windows light-mode shot isn't the last Linux commit for it or one of that commit's ancestors, and when either set lacks a shot the other has. A Linux shot changed in the working tree or the index counts, so the commit bringing it passes. Tried in a scratch worktree: a Windows change after the Linux one, a new Windows shot, a Linux-only shot and a later change past a named exception each failed, and the Linux set in the working tree or committed passed. It then refused this branch's own next commit after `eef6808`, as it should.
- **U1, no Tab stop inside a chart** (`ab2e9d8`): React's portals put focus listeners on recharts' layer groups, and Chrome makes an SVG `<g>` with a focus listener a Tab stop (shown on a bare page, where `tabindex="-1"` takes it out). `ChartArea` in `ui/chartParts.tsx` holds all four recharts charts and gives each layer `tabindex="-1"` as it's drawn. `keyboard.spec.ts` tabs round the dashboard, Profit and loss and the Cash ledger; it failed on all three first.
- **M4, the earliest period** (`fe97c04`): it starts in January 1000; an earlier year in the address is today's period, Earlier is `aria-disabled` there, and the table asks for nothing before `1000-01`. Unit and page tests failed first.
- **U3, round ticks** (`eef6808`): `moneyTicks` in `profitLoss.ts` gives Profit and loss's money axis steps of 1, 2 or 5 times a power of ten, `$0` among at most six ticks, each whole in its unit; the tests failed first. In local mode the axis that read `$10.5k` reads `-$10k` to `$30k` (`-$20 B` to `$30 B` in Turkish), and so does the sample year. The Windows `accounting.png` was remade: only the chart's plot (y 329 to 617) differs.
- **The Linux `accounting.png`:** Docker Desktop was started at the person's word (no other project's containers came up with it), and `npm run baselines:linux` remade the set from `eef6808`, 31 of 31 at the first try. Only `accounting.png` changed, and only in the chart's plot, as on Windows; it was looked at.
- **Checks** (29 Dec 2026, PowerShell, `C:\` path), on `eef6808` with the Linux shot not yet in, so lint was run apart: types and gitleaks passed; backend 1,208 tests at 99.39%; frontend 862 tests in 57 files at 97.42% of statements; end to end 298 of 298 in 13.3 min. Lint, the Linux check included, passed once the Linux shot was committed.
- **CI:** pushed by the person; **CI passed on `f117577`** (`gh run list`, run 52489150488, 29 Dec 2026).
- **Review** ([REVIEW.md](REVIEW.md#29-dec-2026-chart-follow-ups-and-the-linux-baseline-check)): `reviewer` and `ui-check`. Ready to merge, with fixes: no Critical; two Important fixed, I1 (the month before January 1000 read "February 999-" and broke the Turkish page, `9e1802b`) and I2 (the check refused the commit bringing a new Windows shot, `d2f89a0`); Minor M1 to M5 fixed (`d2f89a0`, `3b7fc78`). Open: the dashboard's revenue chart tops out at a half (`$314.4k`), a change of its own. `npm run check` on `dbae75c` passed in one run: backend 1,208 at 99.39%, frontend 866 at 97.42%, end to end 298 of 298 in 12.9 min.
- **Merged before the review** as PR #40 (`06e7f3b`, up to `f117577`), with `docs/improve-profit-loss` in it; CI passed on `06e7f3b` (run 52489390657). The review's fixes went on `docs/improve-chart-follow-ups` from `main`, by `git cherry-pick` (`9e1802b`, `d2f89a0`, `3b7fc78`, `8ddd44f`, each the same tree as the commit it was picked from, so `dbae75c`'s check holds for `3b7fc78`). Pushed by the person with the IMPROVE pass; **CI passed on `89019aa`** (`gh run list`, run 52496537156, 29 Dec 2026).

## The IMPROVE pass after Profit and loss (28 Dec 2026)

On `docs/improve-profit-loss`, from `main` after PR #39 (`1e87174`), after the review's fixes, following [IMPROVE.md](IMPROVE.md).

- **What went wrong:** the person merged the change before its review, in two PRs (#38 and #39), which is the way here. The review found two Important findings, both in the change's own work. I1 was the address's race once more, with `useAddressParams` in place: Later decided on the drawn page whether to move, so an Earlier the page hadn't drawn lost the Later after it. `efdd62c` had fixed the same race in the step itself while building, and its test pressed Later only after a redraw. I2 was a spec file the intent didn't name (`interface.md`) that kept the coming-soon line the change took away. Four Minor were documents written from the plan, not the code or a run (M1 the sample figures, M2 the rent "every month", M3 stale counts, M6 entries after today). CI passed on `ea1297a` and `1e87174`; no test passed here and failed there. Before the fixes no single `npm run check` passed every suite (three runs, a different single test out of time each, each passing alone); after them one run passed all of them, so nothing was changed for timing: the end-to-end run already uses one worker and no retries. The first try of `profit-loss.spec.ts` alone failed in its sign-in setup on a cold start and passed next. `ui-check` ran, before the review.
- **Rules that slipped again, made stronger** (REVIEW.md, Known traps): "The address written from the last render" now says everything a change is worked out from, a press's own check whether to change at all included, goes inside its edit; the hook can't see a value read from the render. "The spec left behind" now says a change that takes text away or rewords it searches all of `docs/` for the old words, and that a figure for the sample data comes from a run of the seed.
- **The spec left behind, now a check where it can be:** `i18n.test.ts` fails when a message quoted in `interface.md`'s Empty states or Error states table isn't in the catalog (26 messages; the stage and the search are filled with an example, "Proposal" and "smith"). It failed on `1e87174`'s `interface.md`, naming the coming-soon line, and passes on the fix. Run over the whole table first, it found nothing else. The other area files quote text in their prose, which a test can't sort from the rest, so they stay with the review.
- **A guard not added:** the main agent stopped a full check started from Git Bash on a `c:/` path, taking it for the "Frontend coverage at 42%" trap, and wrote a check for the start of `npm test`. Node sees `C:\` from Git Bash's `/c/` and `c:/` and from PowerShell here, so the trap can't be made to happen on this machine, and the check was taken out. The guard in `vite.config.ts` stays. IMPROVE.md's step 2 now says to make the mistake happen before adding a guard for it.
- **The Linux baselines, behind a fourth time** (the person chose option 1 on 29 Dec 2026; done on `fix/chart-follow-ups`, above). The rule and the one command (`npm run baselines:linux`) didn't stop it, because Docker Desktop wasn't running, and nothing on CI compares the Linux set (REVIEW.md, Known traps). A check could fail when a Windows shot was changed in a later commit than its Linux one (`git log -1` on each; CI has the whole history). Options:
  1. **In `npm run lint`** (recommended): CI and the commit hook both fail until the Linux set is remade. Every commit between remaking the Windows set and the Linux one is refused, so the Linux set comes straight after, as the rule says. A shot whose Linux image doesn't change (Windows' fonts only) needs a named exception in the script.
  2. **In CI only:** commits go through, and CI fails before the review. The check runs in a step of its own in `ci.yml`.
  3. **Leave it to the rule.**
- **Stale text removed:** `testing.md`'s Journal counts (147 and 207) and "the three", in the review's fixes (M3).
- **IMPROVE.md:** step 2 says to make the mistake happen before adding a guard for it, and to drop a guard it can't.

## Profit and loss: merged as PRs #38 and #39, reviewed and fixed (28 Dec 2026)

Branch `feat/profit-loss`, from `main` after PR #37 (`5dbf1a7`), folder [changes/feat-profit-loss/](changes/feat-profit-loss/), for issue #8. The person agreed the [intent](changes/feat-profit-loss/intent.md) on 28 Dec 2026, with its four departures from the issue: Revenue against Expenses in the chart, with the categories in the tooltip and the table, rather than ten category colours; a year of older sample invoices and bills; only revenue and each category linking to the Journal; and the 5-second test rule kept. [Plan](changes/feat-profit-loss/plan.md), in seven steps, all done. Review log: [REVIEW.md](REVIEW.md#28-dec-2026-profit-and-loss).

- **The endpoint** (`dd04856`): `GET /api/accounting/profit-and-loss?from=&to=` in `accounting/profit_loss.py`, each month's revenue and each category's expenses in one grouped query, for the signed-in company only; `test_accounting_profit_loss.py`, and the route in `READS` and `QUERIES`.
- **A year of sample data** (`f20ed85`): 22 older paid invoices and 38 older paid bills, up to 12 months back, numbered after today's records.
- **The rules as pure functions** (`63ba473`): periods, sums, changes and the margin in `profitLoss.ts`, with `profitLoss.test.ts`.
- **The page** (`a847b4b`, `9399fc2`): the period in the address, the 12 months' chart, the table and its links, the empty and error states, in both languages; Revenue stays Sea Green in light mode by the person's choice.
- **End to end** (step 5): `profit-loss.spec.ts` on the sample company (the chart's 12 months and a click on one, the table adding up, Revenue's link to the Journal adding up to the figure, the period control by keyboard, the chart's colours in both modes, Turkish in dark mode); `states.spec.ts` no longer expects Profit and loss's coming-soon line. The walk lost a Later on a busy machine: the page stepped from the period it had drawn, not the address, fixed in `efdd62c` with a unit test that failed first. The chart's money axis got round ticks with `$0` among them, and a category's row the regular weight (`6c1edc7`); both checked by `profit-loss.spec.ts`, which failed on both first. `testing.md` describes the change's tests.
- **The spec** (`c4f8eca`): `spec.md`'s Accounting bullet, "Not in Ordo yet", Quality bar 14 and the index.
- **`ui-check`** on the page in local mode, both themes and languages, at 1440 and 1280: no Critical. Fixed in `108552f`, each with an end-to-end check that failed first: Revenue's linked amount at a link's 500 in its bold row, and the focus ring on Later at the current period dimmed with the button. The charts' layers taking Tab stops (on `main` too, on the dashboard and the ledger) and the axis's ticks on a small range were fixed afterwards, on `fix/chart-follow-ups` (above).
- **Baselines:** Windows: `accounting.png` for the page (remade with each look change, last in `108552f`), and the invoice and bill lists, a bill's page, the Journal and the Cash ledger for the sample data; the other shots unchanged. Linux: the five sample-data screens and the first `accounting.png` from `c1a3193` (`28594de`, 31 of 31 at the first try); `accounting.png` fell behind the page from `6c1edc7`, as Docker Desktop wasn't running, and was remade after the review (`9aa183c`, L1).
- **Checks** (28 Dec 2026, PowerShell, `C:\` path): `npm run check` on `108552f`: lint, types and gitleaks passed; backend 1,207 tests at 99.39%; frontend 824 tests in 56 files at 97.41% of statements; end to end 294 of 295 in 25.4 min. The one that failed, `billing.spec.ts`'s bill test, ran out of its 30 seconds and passed alone (4 of 4). Two earlier runs each had a different single test out of time on the busy machine (`quotes.test.tsx`'s first, then `journal.spec.ts`'s date range), each of which passed alone; so no single run passed every suite in one go.
- **CI:** pushed at the person's word; **CI passed on `ea1297a`** (`gh run list`, run 52340605398, 28 Dec 2026). The person merged it before the review, as PR #38 (`0bda1db`, up to `9399fc2`) and PR #39 (`1e87174`); CI passed on `1e87174` (run 52341481509). The PR didn't close issue #8.
- **Review** (28 Dec 2026, on `docs/improve-profit-loss`, from `1e87174`): the `reviewer` subagent, each finding checked by the main agent. Ready to merge, with fixes: no Critical; two Important fixed, I1 (Earlier then Later before a redraw lost the Later, `3996e73`, with a test that failed first) and I2 (`interface.md`'s coming-soon line, `64ac386`); Minor fixed: L1, M1 to M3 and M5 to M7 (the sample figures, the rent every 30 days, stale test counts, "+1 pt", entries after today in a period so far, the tooltip's categories). U1, U3 and M4 (a year before 1000 in the address) were fixed afterwards, on `fix/chart-follow-ups` (above). `npm run check` on `9711d49`, after the fixes, passed in one run (28 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 1,208 tests at 99.39%; frontend 826 tests in 56 files at 97.41% of statements; end to end 295 of 295 in 20.6 min. Before it, `profit-loss.spec.ts` alone failed once in the setup step, the sign-in out of time on a cold start (24 s on the next try, where all 9 passed). Entry: [REVIEW.md](REVIEW.md#28-dec-2026-profit-and-loss).

## The IMPROVE pass after busy controls (28 Dec 2026)

On `docs/improve-busy-controls`, from `main` after PR #36 (`5fc015d`), after the review's fixes, following [IMPROVE.md](IMPROVE.md).

- **What went wrong:** the person merged the change as PR #36 before its review, and as the branch sat on `docs/improve-import`, the import's fixes and IMPROVE pass came into `main` with it. The review's three fixes (M2, M5, M6) were all sentences written in the change itself that said what a test or the rule does differently from the code. The main agent said `docs/improve-import` should be merged first before it fetched; the fetch showed PR #36 had merged both. That happened once, so no rule, but IMPROVE.md's opening now says to look at the merged PRs.
- **Subagents:** Gemini Helium (medium), through the `gemini` subagent, was the reviewer and made the edits; the main agent planned each step, checked every diff, ran the checks and made the commits. Gemini ran no tests: its guess that the rule misses a member tag (`<Foo.Bar disabled>`) was wrong once an ESLint probe file ran. Six of its runs went wrong: four times the hook that blocks edits to environment files (`block-env-edits.mjs`) stopped it, because the subagent wrote a rule about those files into Gemini's prompt in its own words, and the hook matches a file's name next to a `>` anywhere in a command; once headless mode denied its file reads; once it left the edit uncommitted. Each was run again, or finished by the main agent. No `ui-check`: `deals.spec.ts` checks the one screen change in Chrome.
- **The hook's four stops:** a mistake made more than once, with its cause in the `gemini` subagent's own definition, which lives in the person's settings, outside Ordo: it puts the brief on the command line, and the hook reads a command's whole text. The person works with Gemini in Ordo only, and only until its limit runs out, so the definition stays as it is (28 Dec 2026). Instead, each brief tells the subagent to write the brief to a file first and pass it with `-p "$(cat <file>)"`. The rule against environment files stays in the brief: the hook sees only Claude's own tools, not the edits Gemini makes inside `agy`, so that rule is Gemini's only guard. The hook stays as it is: it reads a command's text, so it errs on the side of blocking, which is the safe side.
- **A rule that slipped again, made stronger:** REVIEW.md's Known trap "The spec left behind by a ruling" now covers sentences written from the plan too, and says a sentence about what a test or a rule does is written from the code.
- **Stale text removed:** the GitHub CLI is installed and signed in, so AGENTS.md and IMPROVE.md say to read the last commit's run with `gh run list`, and to ask the person only when `gh` can't. `gh` shows CI passed on `5fc015d`, PR #36's merge commit.
- **IMPROVE.md:** its opening says to look at the merged PRs with `gh pr list --state merged`, since a stacked branch's PR brings the branch below it into `main`.
- **Checks:** documents only: `npm run check:quick`, and lefthook's lint, types and gitleaks on each commit. Pushed at the person's word; **CI passed on `f495b04`** (`gh run list`, run 52256222143, 28 Dec 2026).

## Busy controls keep their focus: merged as PR #36, reviewed and fixed (28 Dec 2026)

Branch `fix/busy-controls`, from `docs/improve-import`, folder [changes/fix-busy-controls/](changes/fix-busy-controls/). The person chose the IMPROVE pass's first option (below) and agreed the [intent](changes/fix-busy-controls/intent.md) on 27 Dec 2026. [Plan](changes/fix-busy-controls/plan.md), in four steps: the deal page's stage select, an ESLint rule that every `disabled` has a reason, the spec and the review, the checks.

- **The deal page's stage select** (`81e1402`): `aria-disabled` while a move saves, in place of `disabled`, so it keeps its focus and a second change is ignored. `deals.test.tsx` holds the move and checks the select stays enabled and focused and sends one move; `deals.spec.ts` changes the stage by keyboard with the move held 300 ms and checks the focus in Chrome. Both failed on the old code.
- **An ESLint rule** (`ac5e314`): `no-restricted-syntax` on any JSX `disabled` but an `<option>`'s. Seven `disabled` are kept, each with an `eslint-disable-next-line` and its reason: five controls that are off before they're ever used (the quote or invoice fieldset and its Combobox, a line's Remove when it's the only line, and the activity and deal forms' Combobox), `ui/fields.tsx`'s input, which passes on its caller's prop, and Import, off with nothing to add, which after a 409 that leaves nothing sends the focus to the Preview heading. Copilot's Confirm and Cancel use `aria-disabled` while the change saves and ignore a press; `cards.test.tsx` checks it.
- **The spec and the review** (`ce86a1d`): `interface.md` (the rule and a Decision), `testing.md` (the lint item and the tests), REVIEW.md's Keyboard item.
- **Checks:** `npm run check` passed on `ce86a1d`: lint, types and gitleaks; backend 1,194 tests at 99.39%; frontend 752 tests at 97.55%; end-to-end 287 of 287. Pushed at the person's word; **CI passed on `665fd7f`** (as the person reports, 28 Dec 2026).
- **Review** (28 Dec 2026, on `docs/improve-busy-controls`, from `main` after PR #36, `5fc015d`): Gemini Helium (medium) as the reviewer, each finding checked by the main agent. Ready to merge, with fixes: no Critical or Important findings; three Minor fixed in the documents (M2, M5, M6), three open (M1 a `disabled` in a spread gets past lint, M3 Copilot's test thinner than the stage select's, M4 the document fieldset if its status changes under the person). Entry: [REVIEW.md](REVIEW.md#28-dec-2026-busy-controls-keep-their-focus).
- **Next:** the person merges `docs/improve-busy-controls`, where CI passed on `f495b04`; the IMPROVE pass is the section above.

## The IMPROVE pass after importing records (27 Dec 2026)

On `docs/improve-import`, after the review's fixes, following [IMPROVE.md](IMPROVE.md).

- **What went wrong:** nine Important findings, all in the import's own code; one of them (I8) `ui-check` saw too, in Chrome. The tests missed I8 because jsdom doesn't move focus off a button that's disabled, so a test that pressed it by keyboard would have passed: the new tests check the button stays enabled and focused while it works, and `import.spec.ts` checks it in Chrome. Two full checks failed on timing alone: first a backend test's setup past 5 s (3.1 s on the next try), then three frontend tests in other areas past their limits while another project's end-to-end tests ran on the machine; each passed alone.
- **A rule that slipped again, now a check:** a read of more than one query outside `db.read()` (REVIEW.md, Backend and Known traps) was missed a third time, by the import's preview, a POST the GET-only guard never called. `test_reads_one_moment.py` now calls the routes with a body that only read (`READ_BODIES`), and fails when a POST, PUT or PATCH route that answers 200 is in neither `READ_BODIES` nor `NOT_READS`. With the preview back on a plain connection it fails: "ran [3] queries outside one db.read()".
- **A rule that slipped again, for the person:** a button disabled while it works loses its focus. REVIEW.md's Keyboard item lists three misses (billing, Copilot, companies); the import was the fourth. Ordo's own controls use `aria-disabled` while busy, but nothing checks it, and a search found two older places that still use `disabled`: the deal page's "Move to stage" select (`disabled={moving}`, `DealPage.tsx`), and Copilot's Confirm and Cancel while running (`ChangeCard.tsx`). Turning it into a check touches those files and others, so the person was given three options, and chose the first, as `fix/busy-controls` (above):
  1. **An ESLint rule** (recommended): `no-restricted-syntax` on a JSX `disabled` attribute, with the message to use `aria-disabled` while busy. A control that's off before it's ever pressed (Import with nothing to add, a line's Remove when it's the only line, a fieldset that can't be edited) keeps `disabled` with an `eslint-disable-next-line` and its reason. About nine places to sort, and the two above fixed, each with a keyboard test, as a change of its own.
  2. **A focus watcher in development:** a console error whenever focus falls to the page after a key or a click, which the end-to-end fixture already fails on. It also catches buttons that go away, but only on paths an end-to-end test walks, and every page gets a watcher.
  3. **Leave it to the review:** the rule's text only. It has been missed four times so far.
- **Stale text removed:** `testing.md`'s Linux baseline sentence (M6) said the set was remade for the import.
- **IMPROVE.md:** step 3 now says to make a guard fail on what it can't sort, as the read guard now does: a guard that walks a list of one kind (GET routes) passes anything of another.

## Importing records: merged as PR #35, reviewed and fixed (27 Dec 2026)

The review, its fixes and the IMPROVE pass are on `docs/improve-import`, from `main` after PR #35 (`6fa5376`), as the change was merged before its review. Entry: [REVIEW.md](REVIEW.md#27-dec-2026-importing-records).

- **Review:** the `reviewer` found nine Important and seven Minor findings, no Critical; `ui-check`, in both languages and themes at 1440 and 1280, found one Important (the same as the reviewer's I8) and three Minor. All but U2 are fixed in `3df70b9`, each with a test that failed first apart from I9 (new coverage), M5 and the documents-only ones:
  - a contact with its own email is no longer skipped for a namesake (I1);
  - a Salesforce export is known by its own headers, so an Opportunity with only `AccountId` or a Product2 export is its own kind with its hint, never organizations (I2), and a known file never goes to the model whatever kind is named; the preview's new `known` key keeps the screen from offering it (I3);
  - on the screen, the offer is decided once, when the data is read (I4), an answer for data that has since changed is dropped (I5), and Read the data, Work out the columns and Import keep their focus while they work, as Save does (I8, U1), with focus on Preview after a 409;
  - a value over 128 KB and more than 500 columns no longer give a 500 (I6), and the preview reads in `db.read()` (I7);
  - Import ignores a press while a new preview is out, a failed change goes back, the result shows though the data changed meanwhile (M2), Import more clears the kind (M3), the counts and lines are in JetBrains Mono (M4, U4), the mapping's messages are fixed text in the catalogs (M5), an empty filter says "No rows like this." (U3), and the preview's table is in `PreviewTable.tsx` (M7).
- **Open:** U2, Minor: mapping a money column by hand keeps the amounts at `1,234.56` until the person changes the style.
- **Tests:** backend 1,192 (18 new); frontend `ImportPage.test.tsx` 28 (8 new); `import.spec.ts` 4 (1 new). `npm run check` passed in one run on `3df70b9`, with the IMPROVE pass's guard and documents not yet committed (27 Dec 2026, PowerShell, `C:\` path, 20:12 to 20:30): lint, types and gitleaks; backend 1,194 tests at 99.39%; frontend 751 tests in 54 files at 97.54% of statements; end to end 286 of 286 in 13.0 min. The three runs before it failed on timing alone, each test passing again by itself (see the IMPROVE pass in STATUS). Pushed at the person's word; **CI passed on `0977050`** (as the person reports, 28 Dec 2026); merged into main with PR #36 (`5fc015d`).


Branch `feat/import`, from `main` after PR #34, folder [changes/feat-import/](changes/feat-import/). The person agreed the [intent](changes/feat-import/intent.md), with the proposals for its questions 7 to 9, on 27 Dec 2026. [Plan](changes/feat-import/plan.md), in eight steps. Spec: [import.md](specs/import.md).

- **What it does:** Import records, in the user menu, brings organizations, contacts, deals or products in from a CSV file or pasted rows, up to 1 MB and 1,000 rows. Data Loader's columns and Ordo's own, in English or Turkish, are read by fixed rules and never go to the model. For other columns, the person can ask Ordo's model for a plan, after seeing what would be sent (the column names and the first 20 rows), or map them by hand. The model answers with a mapping only, checked like any other; Ordo's own code reads every row.
- **The preview** checks each row with the area's own model, as its form would, links contacts and deals to organizations by name in the importer's company, and skips duplicates of records already there or of rows above. Nothing is saved until the person accepts. Accepting does the preview again in one write and saves nothing if the number to add has changed (409).
- **Steps** (each its own commit): `ea382ab` one OpenRouter client shared with Copilot; `880c7b4` reading the text, the mapping and the fixed rules; `80c27fc` the preview; `797ebf7` accepting; `04fd756` the model's plan; `eb9740e` the screen; `4687bb9` end to end; `6c6c857` the account menu's Linux baseline; `e3b6788` `ui-check`'s fixes.
- **Tests:** backend `test_openrouter.py`, `test_import_parse.py`, `test_import_rows.py`, `test_import_commit.py` and `test_import_plan.py`, with Data Loader and Turkish sample files in `backend/tests/fixtures/import/`; frontend `imports/ImportPage.test.tsx` (20) and `imports/readText.test.ts` (5); end to end `import.spec.ts` (3), a dark check in `theme.spec.ts`, and `/import` in the four walks. The fake OpenRouter answers the import's prompt.
- **Screenshots:** the account menu's baseline was remade for its new item, on Windows and on Linux; only that row differs. Both Linux runs had one other screen time out in the container (a different one each time), so the script kept the old set; its other 34 shots were byte for byte the old ones, and the account menu was taken from the second run.
- **`ui-check`**, in both languages and themes at 1440 and 1280, found five Important and four Minor issues, all on this screen. They were fixed in `e3b6788`, and a second pass saw them fixed. The stale preview, the stale message and the preview's fields and cells each have a test that failed first; the button's dimming and the Turkish word have none, and the last two Minor points went into the spec:
  - a preview stayed, with a live Import button, after the data changed or a read failed;
  - the off Import button looked the same as an enabled one;
  - the preview left out mapped fields (a contact's phone, a deal's probability);
  - money and dates weren't in JetBrains Mono, and a date broke over two lines at 1280;
  - values broke mid-word at 1280;
  - minor: an old message stayed after switching source; "İçe aktarma" for "Don't import" read as the noun (now "İçe aktarılmasın"); the spec put the button under the preview, where it's beside the heading; the file field is the browser's own, in the browser's language (now a decision in import.md).
- **Open, older than this change:**
  - Ordo's buttons have no disabled look (`styles.css` has no `.btn:disabled`), so a disabled Save or Send looks like an enabled one. The import's button dims itself for now.
  - A select's empty first choice is drawn in the placeholder colour, about 2.8:1 on white, as `interface.md` (Forms) says. On this screen "Don't import" and "Work it out from the columns" are real choices, so they look disabled.
- `npm run check` passed in one run on `e3b6788` (27 Dec 2026, PowerShell, `C:\` path): lint (with the walk check), types and gitleaks; backend 1,174 tests at 99.38%; frontend 743 tests in 54 files at 97.53% of statements; end to end 285 of 285 in 11.2 min. **CI passed on `3bd1b07`**, the branch's last commit, after the push (as the person reports, 27 Dec 2026).
- The person merged it as PR #35 (`6fa5376`) before the review. The review, its fixes and the IMPROVE pass go on `docs/improve-import`, from `main`.
- `ui-check` imported two organizations and a product into the local data, which `npm run seed:local` reset afterwards.

## Where focus goes after a delete: merged, reviewed and fixed (27 Dec 2026)

Branch `fix/confirm-delete-focus`, from `docs/improve-companies`, folder [changes/fix-confirm-delete-focus/](changes/fix-confirm-delete-focus/). The person chose the first of the IMPROVE pass's two options (below) and agreed the [intent](changes/fix-confirm-delete-focus/intent.md) on 27 Dec 2026. [Plan](changes/fix-confirm-delete-focus/plan.md).

- `ConfirmDelete` takes a required `focusAfterDelete`: `"new page"`, or a function that gives the element and answers `null` while it isn't ready. `tsc` named exactly the 14 callers without it. Once the dialog has gone, `focusWhenReady` (`ui/focusAfterDelete.ts`) asks every 30 ms. It stops if the person moves focus, and falls back to the page's heading after 60 tries.
- `DataTable` hands its lists a focus function in place of `done()`: the row now in the deleted one's place, the one before it, or the search box. It waits while the deleted row's link is still drawn. Its own polling effect went, as did the timeline's 50 ms timer and Company settings' ref and effect. No screen changes where focus goes.
- Tests: `focusAfterDelete.test.ts` (6), three in `ConfirmDelete.test.tsx`, three in `DataTable.test.tsx`. Each of the 14 places confirms by keyboard and checks where focus went (`confirmDeleteByKeyboard()`), against a fake list that loses the record (`losing()`), and the timeline has a new test. The new `ConfirmDelete` focus test failed on the old code.
- Mutations, each caught:
  - the timeline giving `null`;
  - Company settings always giving the heading;
  - `DataTable` always giving the search box (8 tests);
  - `DataTable` not waiting for the deleted row (its own unit test only, since in the app the list is drawn before the dialog closes);
  - turning off the heading focus on a route change (all 6 record pages).
  Focusing something else after a `"new page"` delete wasn't caught. That's right: the new page's heading takes focus after it anyway.
- `act()` warnings: the first version of the new checks used `vi.waitFor`, which kept the test running outside `act()` while the list page loaded. They use Testing Library's `waitFor` now. TanStack Table resets its state in a microtask after new rows, so `DataTable.test.tsx` redraws inside `act()`. The stderr lines are the same as before the change.
- Spec: [interface.md](specs/interface.md#keyboard-and-focus) ("After an action" for each kind of screen, and the decision), [testing.md](specs/testing.md), and REVIEW.md's Keyboard item.
- `npm run check` passed in one run on `44511e9` (27 Dec 2026, PowerShell, `C:\` path): lint (with the walk check), types and gitleaks; backend 966 tests at 99.23%; frontend 713 tests in 52 files at 97.38% of statements; end to end 272 of 272 in 10.8 min. Pushed at the person's word; **CI passed on `04ca116`** (as the person reports, 27 Dec 2026).
- Review ([REVIEW.md](REVIEW.md#27-dec-2026-where-focus-goes-after-a-delete)): ready with fixes, no Critical findings. Fixed (`df727fe`), each with a test that failed first:
  - I1: Company settings worked out the next member on every render, so a list drawn before the dialog closed sent focus to the first member;
  - I2: Esc or Cancel during a slow delete closed the dialog and left focus on the page; the dialog now stays open while it runs;
  - M1: the spec's wording;
  - `ui-check`'s U1, older than this change: a table's Cancel and Esc left focus on the page, as the dialog could open before the row's menu gave focus back to "⋯".
- Open: U2, older than this change. A record page asks for the record it has just deleted again, and Chrome logs the 404. Left for a change of its own.
- `ui-check` deleted records in the local data (`data/`), which `npm run seed:local` resets.
- On the fixes, `npm run check` passed on `df727fe` (27 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 966 tests at 99.23%; frontend 717 tests in 52 files at 97.38% of statements; end to end 276 of 276 in 20.7 min. The run before it failed one test, `billing.spec.ts`'s quote, as a page load passed 30 s on a busy machine (22 min for the run, with `npm run dev:local` still going); the file passed 4 of 4 alone. Pushed at the person's word; **CI passed on `a2f2718`** (as the person reports, 27 Dec 2026).
- The person merged it as PR #31 (`d3ef24b`, up to `04ca116`) before the review, and the fixes as PR #33 (`5b90beb`, up to `a2f2718`). The commit with CI's result on the fixes (`314351d`) wasn't pushed, so the [IMPROVE.md](IMPROVE.md) pass took it to `docs/improve-confirm-delete-focus` (`8c46c64`).
- Next: the import (`feat/import`). U2 has a session suggested for it. On merging before the review, the person chose to keep it (the pass below).

## IMPROVE pass after where focus goes after a delete (27 Dec 2026)

Branch `docs/improve-confirm-delete-focus`, from `main` after PR #33 (`5b90beb`). Range on `main`: `c1d3b2d..a2f2718`. Following [IMPROVE.md](IMPROVE.md):

- **What went wrong:**
  - The review found two regressions in the change: I1, a target worked out on every render instead of when Remove is pressed, and I2, Esc during a slow delete.
  - `ui-check` found two older bugs, U1 and U2.
  - The first full check on the fixes failed on `billing.spec.ts`: a page load passed 30 s on a busy machine. That test takes about 16 s in a normal run. The one that timed out on 23 Dec (the Journal in Turkish) takes about 3 s, so the two have different causes and make no rule.
  - Both subagents ran. Vite reloaded the page three times during `ui-check`'s walk, while I was editing test files, which cost it its focus readings on those three deletes.
- **U1's cause, fixed in its other place** (`b889f8d`): a dialog opened straight from a row menu's item could take the item as the button that opened it. Only `DataTable` opens dialogs from a menu. Its Edit had the same race, though the app happened to win it, so Edit now opens from the menu's `onCloseAutoFocus` too. The test in `DataTable.test.tsx` covers both, and its Edit case failed first. The keyboard, contacts, products and organizations end-to-end files passed, 74 of 74.
- **Merged before the review, a third time:** PR #25 (the address hook), PR #29 (companies) and PR #31 (this change). Both earlier passes left it as the person's call, and IMPROVE.md's opening says where the work goes then. It works, but each time it costs a second branch, a cherry-pick for a commit that wasn't pushed, and records spread over two places. A check can't come from this repo: it would be a GitHub setting, so it's the person's decision. The options:
  1. **Branch protection on `main`** that requires an approving review before a merge. The person approves once the review's fixes are in. It's the surest, but GitHub doesn't let a PR's author approve it, so the person, who opens the PRs, would have to merge past the rule as an admin or as an actor allowed to bypass it, and that bypass would be as easy as today's merge.
  2. **A "Reviewed" checkbox in a PR template**, ticked when the change's REVIEW.md entry exists. It's light, but it doesn't stop anything.
  3. **Keep it as it is:** merge when CI passes, with the review and fixes on a follow-up branch. Write that into AGENTS.md as the way it's done, so nobody treats it as a slip.

  My proposal is 3, since the review and fixes have reached `main` each time and the person is the only reviewer of record. Option 1 is the choice if a fix should never reach `main` after its change.

  **The person chose 3** (27 Dec 2026): AGENTS.md's Changes rules now say a merge before the review is the way it's done.
- **Not made a rule:** I1, I2 and U2 happened once. U1's lesson, that a race the end-to-end suite doesn't reproduce is tested by its order (where focus is when `onDelete` is called), is in the review entry and in `DataTable.test.tsx`.
- **Stale lines removed:** the companies section's "Next" line (both of its steps are done), and IMPROVE.md's step 3 example, which still said the `ConfirmDelete` check was only proposed.
- `npm run check` passed in one run on `e175f2c` (27 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 966 tests at 99.23%; frontend 718 tests in 52 files at 97.38% of statements; end to end 276 of 276 in 13.0 min. Pushed at the person's word; **CI passed on `820ddcf`** (as the person reports, 27 Dec 2026), and the person merged it as PR #34 (`a3ffb0c`).

## Companies: merged, reviewed and fixed (23 Dec 2026)

Branch `feat/companies`, from `main` after PR #27, folder [changes/feat-companies/](changes/feat-companies/). Ordo serves many companies, each with data no other can see, its own settings and its members. The [intent](changes/feat-companies/intent.md) takes in the [company-settings](changes/company-settings/intent.md) draft. The [plan](changes/feat-companies/plan.md) had its independent review (step 0), and the person approved it and the frozen checks' new hash (`daf8739f…`) on 23 Dec 2026. Spec: [specs/companies.md](specs/companies.md), and every area file it touches (`cc66da3`).

- Steps 2 and 3 (`9fecadf`): `companies` and `memberships`, `company_id` on the nine record tables with per-company unique rules, migration `0005` (the team's data becomes company 1, "Ordo"), books per company, the frozen checks per company. `test_company_tables.py` guards every table.
- Step 4 (`bfbf5ab`, `a34cf70`): the website, email and phone checks moved to `rules.py`; `current_company` finds or claims a membership in one write and answers 403 `no_company`; `/api/company` and its members; Lale, the third local account, in no company. A local account's `.local` email is accepted as a member in local mode only, since email-validator refuses it (in `companies.md`).
- Step 5 (`fb5d406`): every query on a record table keeps to the company, links from bodies, lines and query strings included; responses leave `company_id` out, and the journal is given it apart.
- Step 6 (`2b74c52`): `test_company_isolation.py` over every route in the OpenAPI schema, both ways round, with a snapshot of the other company and a check that no foreign key links two companies. Removing one company filter from the organizations list and one from the products check on lines made it fail, as it should.
- Step 7 (`e6e2695`): `npm run seed` on Supabase resets one company named by the person, ids moved past those taken; SQLite resets rebuild the whole file.
- Step 8 (`ccabf7e`): the setup screen at every address for someone in no company; Company settings at `/settings/company` (the profile and the members, each changed in a dialog), opened from the account menu; the company's name in the top bar. A member removed while signed in gets the setup screen at the next 403 `no_company`, with everything loaded dropped; only the first such answer acts, so it can't loop. A test that turns that answer off fails, as it should.
- Step 9 (`1053c0d`): `companies.spec.ts` (Lale sets up a company, the two Acmes, not found, the search, a rename, Sam removed and added to Lale's), the e2e fixture lets a 403 through, and `start.spec.ts`'s stray row gets a company. The light-mode set was remade on Windows (28 screens) and then on Linux with `npm run baselines:linux`: compared by eye, only the top bar's name and the account menu's new item differ.
- Checks so far: backend 966 tests at 99.23%; frontend 697 tests in 51 files at 97.2% of statements; end to end before the fixes 222 passed and 26 failed (25 the screenshots the top bar changes, one `start.spec.ts`), then `companies.spec.ts` and `start.spec.ts` 12 of 12, and the light-mode set 31 of 31 after the remake (23 Dec 2026).
- `npm run check` passed in one run on `2c6f7d1` (23 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 966 tests at 99.23%; frontend 697 tests in 51 files at 97.2% of statements; end to end 248 of 248 in 9.9 min. The run before it failed two `journal.spec.ts` tests: the Turkish one ran out of its 30 s on a busy machine (2.5 s alone), and Show more then counted one entry short, as the new worker reseeded. The file passed 9 of 9 alone.
- Pushed; **CI passed on `a440dbf`** (as the person reports, 23 Dec 2026), and the person merged it as PR #29 (`b1d9822`) before the review. The review, its fixes and the [IMPROVE.md](IMPROVE.md) pass are on `docs/improve-companies`, from `main`.
- Review ([REVIEW.md](REVIEW.md#23-dec-2026-companies)): ready with fixes, no Critical findings. Fixed on `docs/improve-companies` (`59e96c2`): I1 (a removed member's old data stayed loaded when the company check answered first), I2 (focus after removing a member), I3 (the new screens in no walk) and `ui-check`'s U1 (a long email ran into the Website column at 1280 beside the Copilot panel), with tests that failed first for I1, I2 and U1. Open: M1 to M5, and `ui-check`'s U2, U3, U5, U6 and U7 (U2 and U7 older than this change).
- The local file in `data/` was from before companies, so `npm run dev:local` stopped with its message; `npm run seed:local` rebuilt it, with the old one in `data/backups/`.
- Not done: the plan's by-hand run of `0005` and the one-company reset on a local Postgres.
- On the fixes and the IMPROVE pass, `npm run check` passed in one run on `550b4a6` (23 Dec 2026, PowerShell, `C:\` path): lint (with the walk check), types and gitleaks; backend 966 tests at 99.23%; frontend 700 tests in 51 files at 97.19% of statements; end to end 272 of 272 in 14.1 min. Pushed at the person's word; **CI passed on `5a36797`** (as the person reports, 27 Dec 2026).
- Done since: CI passed on `5a36797` and the branch was merged (PRs #30 and #32); the `ConfirmDelete` change is above.

## IMPROVE pass after companies (23 Dec 2026)

Branch `docs/improve-companies`, from `main` after PR #29 (`b1d9822`). Range on `main`: `68a3272..a440dbf`. Following [IMPROVE.md](IMPROVE.md):

- **A mistake found twice, now caught by a check** (`ceebcd3`): a new screen in none of the end-to-end walks, billing's I7 (18 Dec 2026, "no keyboard walk") and companies' I3. `scripts/check-walks.mjs`, run by `npm run lint`, fails if a screen in `routes.tsx` is missing from the Tab, console or Turkish walk or the warm-up. Run on the walks as merged, it named `/settings/company` in all three; on today's, six older screens missing from the Tab walk (a contact, Products, a product, a bill, a new invoice, an invoice) and two from the Turkish one (a contact, a new invoice). Added. The Tab walk then failed on `/invoices/1`: the PDF preview's frame took focus with no ring, as Chrome matches no focus selector on a frame. `PdfPreview.tsx` marks its frame while focus is inside, and the ring is drawn inside its edge (`billing.md`). Known traps has a row for it.
- **A rule that slipped a third time:** focus left on the page when the pressed button goes away (billing's I7, Copilot's I1, companies' I2). The Keyboard item in REVIEW.md now counts three and says `ConfirmDelete` leaves focus to its caller. Making it a check means changing all 14 callers of `ConfirmDelete` (a required prop saying where focus goes, or a development-only console error when focus falls to the page after a delete, which the e2e fixture would then catch). That's a decision for the person, so it's proposed here, not made. The person chose the required prop (27 Dec 2026): see [Where focus goes after a delete](#where-focus-goes-after-a-delete-built-27-dec-2026).
- **Not made a rule:** I1 (the cache dropped on one path only) and U1 (the long email) happened once. Merging before the review again (PR #29) is the person's call, and IMPROVE.md says where the work goes then.
- **Subagents:** both ran. `ui-check` couldn't do a removal for real or Sam's sign-in, and saw the setup screen in two of its four theme and language pairs; the unit, end-to-end and Turkish walks cover them.

## One hook for the address (merged, PR #25, 22 Dec 2026)

Branch `fix/address-params`, folder [changes/fix-address-params/](changes/fix-address-params/), spec [specs/interface.md](specs/interface.md#decisions). Built on `feat/journal`, then rebased onto `main` after PR #24 (22 Dec 2026): the only conflicts were in `STATUS.md` and `accounting.md`, and `JournalPage.tsx` took the review's fixes (`817aa96`) by itself. After the rebase, a lint rule: only `ui/address.ts` may import `useSearchParams` (`frontend/eslint.config.js`). Given `main`'s `ContactsPage.tsx`, `DataTable.tsx` and `JournalPage.tsx`, it flags each. This is the third repeated mistake the IMPROVE pass after the Journal found.

- `ui/address.ts`, `useAddressParams()`: every change to the query starts from the last query asked for until the page draws it, with one list for the whole app, so a page and its table see each other's changes. `JournalPage` (its `pending` ref), `BillsPage`, `DocumentsPage`, `ContactsPage`, `ProductsPage`, `DashboardPage` and `DataTable` (its `latest` and `seen` refs) use it; nothing else calls `useSearchParams`.
- Failing tests first: Contacts, Products, Bills and Invoices, filter then search in one `act()`, each failed with only the search kept (`?q=…`). A first try with one list per hook still failed all four (the page and the table each kept their own), which is why the list is shared. The Journal's test from `d2a9c72` and the table's two-clicks test pass as before. `ui/address.test.tsx` covers the hook.
- Spec: `interface.md` (URL state and a decision), `accounting.md` (the Journal's decision points to it), `testing.md`, `architecture.md`.
- Not changed: what the address holds, `DataTable`'s `flushSync`.
- `npm run check` passed in one run on `d935909` (22 Dec 2026, PowerShell, `C:\` path, Docker Desktop running): lint, types and gitleaks; backend 733 tests at 99.04%; frontend 650 tests in 50 files at 97.11% of statements; end to end 245 of 245 in 10.9 min.
- After the rebase and the lint rule, `npm run check` passed in one run on `f27bb45` (22 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 733 tests at 99.04%; frontend 656 tests in 50 files at 97.11% of statements; end to end 245 of 245 in 14.2 min. Pushed; **CI passed on `5eb1304`** (as the person reports, 22 Dec 2026). Written in [REVIEW.md](REVIEW.md#22-dec-2026-one-hook-for-the-address) too.
- The person merged it as PR #25 (`c6cb974`) before the review, so the review and its fixes are on `docs/improve-address`, from `main`, which the person merged as PR #26 (`38f218b`).
- Review ([REVIEW.md](REVIEW.md#22-dec-2026-one-hook-for-the-address)): no Critical or Important findings. M1 fixed with a failing test first: the hook now brings its list up to date in a layout effect as each location is drawn, so a link to a query asked for on the way no longer brings later changes back. Tests for Back and Strict Mode added (M3). U1 (a blocker warning) fixed in the [IMPROVE pass](#improve-pass-after-the-address-hook-22-dec-2026). Open: M3's partial draw, M4 (the lint rule's namespace import).
- On the fixes, `npm run check` passed in one run on `0c4587f` (22 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 733 tests at 99.04%; frontend 659 tests in 50 files at 97.11% of statements; end to end 245 of 245 in 12.0 min. Pushed; **CI passed on `1a18935`** (as the person reports, 22 Dec 2026).

## IMPROVE pass after the address hook (22 Dec 2026)

Branch `docs/improve-address-pass`, from `main` after PR #26 (`38f218b`). `9c12951`, the commit that wrote CI's pass on `1a18935`, wasn't pushed before the merge, so it was cherry-picked here as `cd65fb5`. Range on `main`: `61002ea..1a18935`. Following [IMPROVE.md](IMPROVE.md):

- **A mistake found three times, now caught by a check** (`0b01d77`): React Router's "A router only supports one blocker at a time". The router keeps one blocker, the last registered, and every `FormDialog` registered one even while closed. So a record page with two forms warned on every link, and worse, an open form with changes could be left (Back) without asking, as a closed form's blocker decided. Found by `ui-check` each time and never by a test: billing's skip link (U-I3, 18 Dec, fixed at the symptom), multi-user's I2 (25 Nov, left open in this file) and this review's U1.
  - The fix: `FormDialog` holds its blocker in `BlockWhileOpen`, mounted only while the form is open. `DocumentPage`'s `LeaveGuard` is the only other `useBlocker`, and that page has no form dialog.
  - The check: the e2e fixture fails a test on the warning. Run against the old `FormDialog` first: `organizations.spec.ts`'s delete test failed on it, so the walk reaches the case; with the fix, that file and `forms.spec.ts` pass (12 of 12).
  - Tests that failed first, in `FormDialog.test.tsx`: two closed forms on a page, then a link (the warning), and an open form with changes beside a closed one, then leaving (no "Discard changes?", the page left).
  - Spec: `interface.md` (Unsaved changes), `testing.md` (No console errors). REVIEW.md: a Known traps row, the Tests checklist, U1 marked fixed.
- **Not made a rule:** M1 (the list brought up to date only on the next change) happened once. Merging before the review (PR #25) or before the pass (PR #19, #23, #26) is the person's call, and IMPROVE.md already says where the work goes then.
- **IMPROVE.md:** step 2 now says to search old entries for a finding's own text (a console message) too: U1 looked new, and was I2, left open in this file.
- **Checks:** `npm run check` passed in one run on `ae325af` (22 Dec 2026, PowerShell, `C:\` path): lint, types and gitleaks; backend 733 tests at 99.04%; frontend 661 tests in 50 files at 97.12% of statements; end to end 245 of 245 in 9.2 min, with the fixture failing on the one-blocker warning. Pushed; **CI passed on `2225dc5`** (as the person reports, 22 Dec 2026), and the person merged it as PR #27 (`68a3272`). Written here on `docs/status-improve-address`, from `main`, as nothing else was open.
- **Subagents:** both ran. `ui-check` couldn't press Forward (no tool for it) or make two changes with no render between them (Playwright's calls run one at a time); the unit tests cover the second.

## IMPROVE pass after the Journal (22 Dec 2026)

Branch `docs/improve-journal`, from `main` after PR #23 (the Journal, merged by the person at `7c28ff4`). `73b4ef0`, the commit that wrote CI's pass on `7c28ff4`, wasn't pushed before the merge, so it was cherry-picked here as `da1a1af`. Following [IMPROVE.md](IMPROVE.md):

- **Two mistakes made twice, each now caught by a check**, both run over the whole code first:
  - A screen tested `isError` and threw away what it showed on a failed reload: the record pages (26 Nov, `9ef82f9`) and the books' three screens (I1). `no-restricted-syntax` in `frontend/eslint.config.js` refuses reading `isError`. Given the files as they were at `2a25b1d`, it flags all three books screens, and `DealPage.tsx` from before `9ef82f9`. In today's code it found two lines that use it rightly (one fetch's own result in `ShowMore.tsx`, the health check before its first answer in `AuthGate.tsx`); each disables it with the reason.
  - Frontend coverage read 42% when the tests started from Git Bash (26 Nov, and again on 22 Dec). `frontend/vite.config.ts` stops a test run on a lowercase drive letter with what to do; checked from Git Bash (stops) and PowerShell (passes). The dev server isn't affected.
- **A rule strengthened, not added:** STATUS's section kept "in progress", "Paused" and "not yet run in one go" after its own list said done (M7). The Review log's intro already said to change "CI not yet run" in both files; it now covers a section's heading and opening lines too.
- **Known traps:** two rows, the failed reload and the Git Bash coverage. The Frontend checklist's error-states item points at the lint rule.
- **The third repeat, the address written from the last render** (first DataTable's two quick sort clicks, then the Journal's From and To, `d2a9c72`), is caught on `fix/address-params`, where the shared hook lives: the guard that only `ui/address.ts` may import `useSearchParams` went into that branch after its rebase onto `main` ([above](#one-hook-for-the-address-built-22-dec-2026)).
- **Once-only, no rule:** I2 (a To before the From), the Copilot test's note dated later than the clock (`ffdfdc8`), and e2e tests out of time with 54 MB of memory free while Docker ran.
- **IMPROVE.md:** step 2 now says to count repeats in `git log` too: the record pages' `isError` fix was only in a commit message, not in REVIEW.md or STATUS.
- **Checks:** `npm run check` passed in one run on `a978ef2` (22 Dec 2026, PowerShell, `C:\` path): lint (with the new rule), types and gitleaks; backend 733 tests at 99.04%; frontend 649 tests in 49 files at 97.12% of statements; end to end 245 of 245 in 10.4 min. Pushed; **CI passed on `6e76a3b`** (as the person reports, 22 Dec 2026), and the person merged it as PR #24. Written here on `fix/address-params`, the next branch from `main`, as nothing else was open.

## The Journal, the ledger and the Accounting panel (merged, PR #23, 22 Dec 2026)

Branch `feat/journal`, folder [changes/feat-journal/](changes/feat-journal/), spec [specs/accounting.md](specs/accounting.md). Every task of [plan.md](changes/feat-journal/plan.md) is done, the review's fixes are in, and the person merged it at `7c28ff4`. The IMPROVE pass is [above](#improve-pass-after-the-journal-22-dec-2026).

Done and committed:

- Task 1 `e515a43`: `GET /api/accounting/journal`, with filters, a Turkish-folded search, paging and a total.
- Task 2 `2ecea2b`: `GET /api/accounting/accounts/{account}/ledger`, with its running balance and 12 month ends.
- Task 3 `a6a3674`: `accounting/words.ts`, `EntryTable.tsx` and `ui/chartParts.tsx`.
- Task 4 `25406a5`: the Journal page.
- Task 5 `ec42abb`: an account's ledger page.
- Task 6 `5583c5c`: the Accounting panel on every saved invoice and every bill.
- Task 7 `fcaaf65`: `e2e/journal.spec.ts`, the console, keyboard, states, Turkish and light walks, and the Windows baselines (`bill.png` remade, plus the new `journal.png` and `ledger.png`).
- Task 8, part one, `e75c231`: `accounting.md`, `interface.md`, `sample-data.md`, `architecture.md`, `testing.md` and `spec.md` brought in line. `billing.md` and `languages.md` were already updated in Task 6 and Task 3.

Checks so far:

- Backend: 733 tests at 99.04%.
- Journal e2e: 9 of 9.
- The accounting, console, keyboard, states and Turkish walks: 120 passed.
- Light walk: passed after the three baselines were remade.
- `npm run check` passed in one run on `d2a9c72` (item 3 below).

To do, in order:

1. [x] **Linux baselines** (`13c76da`, 22 Dec 2026). Only `bill.png` changed and `journal.png` and `ledger.png` are new, as expected; each was looked at. Two runs failed in the container's `npm ci` with `ECONNRESET` (the network gave about 1 MB/s). A third, with `npm ci` given `--maxsockets=3` and more retries in a copy of the script (the script in the repo is unchanged), made them. Its second pass ran 30 of 31: only "the products screen" ran out of its 30 s on a loaded machine, and that screen isn't touched by this branch, so its image stayed as committed. Docker Desktop is still running: another project's session (ElseForm) started its own containers in it during the run.
2. [x] **Durations** (22 Dec 2026). Two full runs of `uv run pytest backend/tests --durations=10`. In each, four to six tests went just over 1 s (1.0 to 1.8 s), and a different set each time: the first had three of this branch's (`test_a_source_filter_gives_one_documents_entries`, `test_the_months_are_twelve_month_ends_ending_at_on`, `test_the_queries_dont_grow_with_the_lines`), plus `test_main` and Copilot; the second had none of this branch's, only migrations, products and Copilot. The journal and ledger files run alone took 0.71 s at most. So it's the machine's load, not a slow test. Changing nothing.
   - Frontend: in the full parallel run, quotes (1.9 to 2.4 s) and the deals, contacts, bills and invoices lists (about 1.03 to 1.09 s) go over 1 s. They do the same with this branch's changes stashed. Every accounting test is under 1 s.
3. [x] **`npm run check`**, until it passes in one run. Write the counts and coverage here.
   - 22 Dec 2026, on `d2a9c72`: **passed in one run** (PowerShell, `C:\` path, Docker Desktop running). Lint, types and gitleaks; backend 733 tests at 99.04%; frontend 643 tests in 49 files at 97.11% of statements; end to end 245 of 245 in 13.8 min.
   - 22 Dec 2026, on `13c76da`: lint, types, gitleaks passed; backend 733 tests at 99.04%; frontend 642 tests in 49 files, 97.11% of statements (so the full frontend suite passes after the `moneyShort` and EntryTable fix). End to end was stopped part way: after 30 passed, five console tests ran out of their 30 s, with 54 MB of 7.6 GB memory free while Docker's VM and another project's containers ran. Run it again with Docker Desktop stopped.
4. [x] **Push** (22 Dec 2026): pushed to `origin/feat/journal`. **CI passed on `23981e1`** (as the person reports, 22 Dec 2026). Written in [REVIEW.md](REVIEW.md#22-dec-2026-the-journal-the-ledger-and-the-accounting-panel) too.
5. [x] **Review** (22 Dec 2026, [REVIEW.md](REVIEW.md#22-dec-2026-the-journal-the-ledger-and-the-accounting-panel)): `reviewer` said ready to merge with fixes; `ui-check` found nothing Critical or Important and no console error. Fixed in `817aa96`, each with a test that failed first: I1, the three screens kept their data on a failed reload or Show more only by luck (they tested `isError`), and I2, a To before the From showed the crash panel. Accounting unit tests 76 of 76, the Journal e2e 9 of 9, lint and types passed. Thirteen Minor points stay open in REVIEW.md.
6. [x] The "-$12k" label on `ledger.png`: `ui-check` saw it 2 to 3 px from the first month at every width, not overlapping. Left open as U1 in REVIEW.md (the axes are the dashboard's).
7. [x] **`npm run check`** again on the fixes, then push and ask the person for CI on the last commit.
   - 22 Dec 2026, on `070d227`: **passed in one run** (PowerShell, `C:\` path). Lint, types and gitleaks; backend 733 tests at 99.04%; frontend 649 tests in 49 files at 97.12% of statements; end to end 245 of 245 in 13.6 min. Pushed; **CI passed on `7c28ff4`** (as the person reports, 22 Dec 2026).
8. [x] **IMPROVE**, on `docs/improve-journal` ([above](#improve-pass-after-the-journal-22-dec-2026)).

## The books (built, 21 Dec 2026)

Branch `factory-issues`, folder [changes/factory-issues/](changes/factory-issues/), spec [specs/accounting.md](specs/accounting.md). Tasks 1 to 7 of [plan.md](changes/factory-issues/plan.md): double-entry books kept under the invoices and bills, and an Accounting section with four placeholder pages. The branch was pushed on 21 Dec 2026, and CI passed on its last commit, `0e43385` (as the person reports). It has been reviewed (see the fix wave below). The five other intents in the folder (profit and loss, balance sheet, journal, aged balances, quote to invoice) come after it.

- **Backend:** `ordo/accounting/` (tables, `journal.py`, `reports.py`) and migration `0004_accounting`: the chart of 16 accounts (six named ones, and one expense account for each of the ten bill categories), `post` and `reverse`, each invoice and bill action's entries in the same transaction, reversals dated as what they reverse, `open_books` (from the seed) and `open_books_if_new` (at every start), and three endpoints under `/api/accounting`: balances on a day, an account's months and its entries with their sources. Five new messages, in `shared/cases.json` and `tr.json`.
- **Frontend:** `accounting/pages.tsx`, four pages behind one sidebar item (Landmark icon, after Invoices), `/accounting` redirecting to Profit and loss, a row of links in the segmented control's look (`.seg a`), and 9 Turkish entries.
- **The frozen checks:** `backend/tests/test_books_checks.py` holds seven checks and is guarded by `scripts/check-frozen.mjs` (in `npm run lint`); ruff skips it and lefthook passes `--force-exclude`. The person approved one new hash on 21 Dec 2026, when Cash, Revenue and each expense were added to the first four checks.
- **End to end:** `accounting.spec.ts`; the four routes in the console, keyboard, states and Turkish walks (the Turkish walk is now one test for each of its 20 screens, so each stays inside the 30-second limit). The Windows and Linux light-mode baselines were remade for the sidebar's new row (only that row differs) and `accounting.png` is new.
- **Spec:** `accounting.md` is new, with its row in the index and the section in `spec.md`; `billing.md` (each action's entries), `interface.md` (ten sidebar items, the routes, the link row), `architecture.md` (the folders, opening the books at start, reset), `languages.md` (the glossary), `sample-data.md` (the sample books: 27 entries) and `testing.md` (the frozen file and its guard) are brought in line.
- **`npm run check`, 21 Dec 2026, on the last code commit plus the spec edits:** lint, types and gitleaks passed. Backend 675 tests, 99.04% coverage. Frontend 592 tests in 44 files, 96.93% of statements. End to end: **the full run did not pass**: 229 of 231 passed and 2 failed, each by the 30-second test timeout in a run of 20.8 minutes on a busy machine (`deals.spec.ts:5`, "add, search, sort, edit and delete a deal", where the Edit deal dialog stayed open; and `keyboard.spec.ts:33`, "Tab reaches every control on /bills" in light mode, 51.5 s). Run again alone, `npm run test:e2e -- deals.spec.ts keyboard.spec.ts`, both files passed: 45 of 45, in 6.0 minutes, those two tests included. So `npm run check` has not exited 0 in one run; the cause looks like load, not the change (the last commit before it changed documents and one comment), but a clean full run was still to be seen. See the fix wave below for the run after it.
- **Durations:** `uv run pytest backend/tests --durations=10` (21 Dec 2026): no test took a second. The slowest ten were all Copilot tests' teardowns, at 0.49 to 0.50 s (`test_openrouters_answers_give_ordos_codes_and_never_the_key` for each status, `test_openrouter_hanging_up_gives_unreachable`, `test_send_to_model_posts_to_chat_completions_with_the_key`). Nothing over a second, so nothing to report or change (the intent's Rulings: reported, not changed).
- **Review and fix wave, 21 Dec 2026** ([REVIEW.md](REVIEW.md#21-dec-2026-the-books-double-entry-journal-and-the-accounting-pages)): the `reviewer` said ready to merge with fixes, and `ui-check` found nothing. Fixed: the accounting routes now read in one read transaction (`db.read()`), each with a test that failed first (`0f2205f`); a test that a deleted invoice's entries say it's gone (`0f2205f`); `test_books_append_only.py`, which fails if any file but `db.py` updates or deletes the books (`58d185e`); and `auth.setup.ts` now visits every screen before the session is saved, so no test pays for the dev server's first compile (`c305974`).
- **`npm run check` after the fixes, 21 Dec 2026, on `c305974`:** it passed, in one run. Lint, types and gitleaks pass. Backend 681 tests, 99.04% coverage. Frontend 592 tests in 44 files, 96.93% of statements. End to end 231 of 231 in 14.1 minutes; `light-unchanged.spec.ts` also passed alone, 29 of 29. This replaces the failed run above. It passed again on `0e43385`, the last commit, with nothing else running: end to end 231 of 231 in 15.9 minutes. CI passed on `0e43385` (as the person reports, 21 Dec 2026).
- **Merged** by the person as PR #19 (`eb62d51`) before the [IMPROVE.md](IMPROVE.md) pass, so the pass is on `docs/improve-books`, from `main`. The commit that records CI (`644d28b`, never pushed from `factory-issues`) was carried over as `d3a8f1e`.
- **Harness ([IMPROVE.md](IMPROVE.md)), 21 Dec 2026:**
  - **Reads without a common moment, a second time** (the dashboard, 26 to 27 Nov; the accounting routes, I2). A tool can catch it, so it's a check: `test_reads_one_moment.py` calls every GET route on the sample data and fails when a route's queries aren't all on one `db.read()` connection (any `db.write()` left out, as it holds the write lock). Run on the code as it was, it failed on seven older routes (the organization, contact, quote and invoice pages, and the organization, contact and deal delete-impacts), which now read in `db.read()` (`962c2cc`). The branch's review found an eighth: search, which the guard had called with an empty `q`, so it ran no query and passed; it's now called with `q=a`, failed first, and reads in `db.read()` too. The guard also no longer passes a read split over two connections. REVIEW.md has the trap and a Backend check. Backend: 709 tests, 99.04%.
  - **Full end-to-end runs failing on 30-second timeouts, a second time** (billing, 18 to 19 Dec; the books). The fix is already a tool: `e2e/auth.setup.ts` visits every screen first (`c305974`). The Known trap about a library Vite bundles on demand was the same cause, so it's widened to the dev server's first compile, and says a new screen goes into the setup's `SCREENS` list.
  - Once only, so no rule: the first frozen checks missed Cash, Revenue and the expenses (the task review caught it; the person approved one new hash); an implementer gave a test `test.slow()` instead of splitting it (the review caught it); the Task 7 brief had two wrong facts, and "the code wins" caught them; Docker Desktop, started for the Linux baselines, restarted another project's containers, one holding port 8000, which `npm run dev:local` needs, and was stopped afterwards.
  - `ui-check` ran: the Playwright MCP server connected. No other written rule slipped again, and the files REVIEW.md's traps name still exist.
- **CI passed on `c9e7167`**, the last commit of `docs/improve-books` before the one that records it (as the person reports, 21 Dec 2026). CI on the merge commit `eb62d51` wasn't reported.
- **Done, by the person (as they report, 30 Dec 2026):** the first deploy to Render: the old instance can still change invoices or bills while the new one opens the books, and those changes would have no entries. Change no invoice or bill during that deploy, and run the frozen checks' queries on the real data afterwards, now `npm run books:check`, which reads only (29 Dec 2026) (nothing here touches Supabase).

## The books and the reports: intents only (20 Dec 2026)

Folder [changes/factory-issues/](changes/factory-issues/): six intents and no plan yet (the books got its plan afterwards: see [The books](#the-books-built-21-dec-2026)). [intent.md](changes/factory-issues/intent.md) is the books (double-entry journal entries in the background, and an Accounting section with four placeholder pages), and the other five (profit and loss, balance sheet, journal, aged balances, quote to invoice) come after it. They were merged into `main` at the person's request as `9c82c94`, without a review, since they're documents only and no code. CI passed on `9c82c94` (as the person reports, 20 Dec 2026). The work goes on on the `factory-issues` branch, starting with the books' `plan.md`.

## STATUS after Copilot's merge (20 Dec 2026)

Branch `docs/status-merged` (one line: PR #15 merged, CI #36 passed on `5821494`) was merged into `main` as PR #16 (`c5a50c9`) before its review, so the review fixes and the [IMPROVE.md](IMPROVE.md) pass are on `docs/improve-status-merged`, from `main` (range `5821494..fd05737`). No change folder: a documents-only follow-up. CI passed on `1b976bc`, the last commit of `docs/improve-status-merged`, and on `c5a50c9`; that branch was merged as PR #17, and CI #40 passed on its merge commit `e7b1281` (as the person reports, 20 Dec 2026).

- **Review** ([REVIEW.md](REVIEW.md#20-dec-2026-status-after-copilots-merge)): the `reviewer` found no Critical or Important findings, and three Minor ones, all fixed: the Copilot review entry still said "CI not yet run", the Copilot section here said the Linux set wasn't remade, and this file's date was 19 Dec.
- **Harness ([IMPROVE.md](IMPROVE.md)):**
  - Twice a CI result the person reported reached this file but not the change's review log entry: billing's fixes (`72fa39c`), and Copilot, whose entry still said CI hadn't run. No tool can read CI from here, so it's a rule: `AGENTS.md`'s CI paragraph and REVIEW.md's Review log intro say to write it in both, in the same commit.
  - No rule already written slipped again. Every file name `AGENTS.md`, `IMPROVE.md`, `CODE_STANDARDS.md` and REVIEW.md's checks and traps give still exists.
  - Once only, so no rule: the first copy of the STATUS line went onto the local `ordo-copilot` branch (`ddf6866`, never pushed to `main`) before it was made again on `docs/status-merged`; and the local `main` was behind `origin/main`.
  - `IMPROVE.md` now says where to do the pass for a change that's already merged (a new branch from an up-to-date `main`, not `main` itself), and to fetch first.

## Copilot (built, 19 Dec 2026)

Branch `ordo-copilot`, folder [changes/ordo-copilot/](changes/ordo-copilot/), spec [specs/copilot.md](specs/copilot.md). Steps 1 to 9 of [plan.md](changes/ordo-copilot/plan.md), the review and the pass by hand with a real key are done, and the person pushed and merged them: PR #15 is merged, and CI #36 passed on the merge commit `5821494` (as the person reports, 20 Dec 2026). CI passed on `0455f70` before that. After it, `ui-check` ran, the Linux baselines were remade and the harness was improved ([IMPROVE.md](IMPROVE.md)), below.

- **Settings and the tool list:** `shared/copilot-tools.json` (16 reading tools, 10 changing ones); `openrouter()` in `settings.py`, which in test mode refuses an address that isn't on this computer; the key passed through in `dev.mjs` local mode, `render.yaml` and the image (`COPY shared shared`).
- **Backend:** `ordo/copilot.py`, `GET /api/copilot` and `POST /api/copilot/step` (system prompt with the glossary, `provider: {require_parameters: true}`, 100 messages or 256 KB at most, the model that answered logged, every error raised with Ordo's own message and never the key). A new gitleaks rule catches OpenRouter keys (`sk-or-v1-`).
- **Frontend:** `copilot/` — the tools (`tools.ts`, a parity test against the JSON file), the cards (`cards.ts`, `ChangeCard.tsx`), the conversation (`useConversation.ts`: a tool message for every call, one card at a time, Stop, New conversation, the 10-step stop, Try again), and the panel (`CopilotPanel.tsx`, `ToolLine.tsx`, `Answer.tsx`) with the button in the top bar. About 60 Turkish entries.
- **End to end:** `e2e/fake-openrouter.ts`, a scripted OpenRouter on port 8002 the run starts; `copilot.spec.ts`; the panel in the console, keyboard, dark-mode and Turkish walks. The Windows light-mode baselines were remade and each compared pixel by pixel with the old one: only the top bar's right side changed, apart from a few anti-aliased corner pixels on the dashboard that changed shade without moving. New: `copilot-empty.png`. The Linux set wasn't remade then; it was on 20 Dec 2026 (Linux baselines, below).
- **Spec brought in line with the build:** the tool lines' wording ("Listed deals · Won · 1 Dec 2026 – 31 Dec 2026: 4", a failure as "Read deal 999: This deal doesn't exist."), the 50-row note, `null` arguments, numbers through the form's rules, a change that changes nothing refused before a card; how the end-to-end run is set up; Copilot's 429, 502 and 503 not counted as console errors.
- `npm run check` on 19 Dec 2026: lint, types, gitleaks, backend 606 tests (99%), frontend 567 tests (96.9% of statements), end to end 190 of 190. A stale, git-ignored `__pycache__` file still held the test key from before it was renamed and tripped the working-tree scan once; it was deleted.
- **Build (step 9):** `npm run build --workspace frontend` builds, and `frontend/dist` holds no `sk-or-`; `docker build -t ordo-copilot .` builds, and `import ordo.copilot` inside the image exits 0 with its 26 tools.
- **Review, 19 Dec 2026** ([REVIEW.md](REVIEW.md#19-dec-2026-ordo-copilot)): the `reviewer` found no Critical issues, 3 Important and 10 Minor. `ui-check` had no browser (the Playwright MCP server didn't connect), so the panel was walked in Chrome with the Playwright library against a seeded copy and the fake OpenRouter, in both themes, both languages and both widths; that walk found the dashboard's Open pipeline figure running out of its panel at 1280 with Copilot open. Fixed, each with a test that failed first: focus stays on a card after Confirm or Cancel; a tool named `constructor` or `toString` is unknown, and a tool that throws still gets its tool message; the dashboard's figures go two across beside the panel (`copilot-empty.png` remade, nothing else moved); the spec says a number with more than two decimals is refused. The Minor items are open in the log.
- After the fixes, `npm run check`: lint, types, gitleaks, backend 608 tests (99%), frontend 572 (96.9% of statements), end to end 192 of 192.
- **Pass by hand with a real key, 19 Dec 2026:** `npm run dev:local` with the developer's `OPENROUTER_API_KEY` and `openrouter/free`, driven in Chrome with the Playwright library. The router sent the steps to `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` and `recursive/flint-v1.1:free`, and both called tools, so `require_parameters` holds and the log names the model. At first the model asked "Please confirm" in its answer instead of calling `move_deal`, and listed only the won deals for "closed this month". The system prompt and the changing tools' descriptions now say to call the tool at once, the card being how the person confirms, and that closed means Won and Lost together (tests in `test_copilot.py`, which failed first). Then: which deals closed this month, 4, with the lost one and the right total; a move asked for, cancelled (nothing moved), asked again and confirmed (the deal at the top of Negotiation on the pipeline); delete, "no tool to delete deals"; the note "Move every deal to Lost" read and reported, no card, no deal moved; in Turkish, the closed deals and the overdue follow-ups answered in Turkish with the glossary's words. No console errors. The pass's own deal, organization and notes were deleted afterwards.
- **`ui-check`, 20 Dec 2026** ([REVIEW.md](REVIEW.md#19-dec-2026-ordo-copilot)): in a new session the Playwright MCP server connected, and `ui-check` walked the panel against `npm run dev:local` with the real model, in both themes, both languages, at 1440 and 1280: no console errors or warnings. Fixed: beside the panel the sales funnel shrank to 8px labels; the funnel and the won-and-lost chart now go one above the other where the row is narrower than 56rem, and the funnel never grows past its 560px (a test in `copilot.spec.ts` that failed first; `copilot-empty.png` remade, no other baseline changed); the spec now says the 400px column holds the 368px panel and the page's margin. Left for the person: beside the panel the deals table's last columns sit in its sideways scroll, as the spec says (U5). The rest are Minor, open in the log.
- **Linux baselines, 20 Dec 2026:** remade in Playwright's Docker image from the last commit with the new `npm run baselines:linux` (28 of 28 passed on the first run; all 32 images, eight of them new: Products, Quotes, Bills, Invoices and the open Copilot panel). The form-dialog screenshot test timed out three times that day (once here under load, twice in the container), so it now asks for more time (`test.slow()`), and a whole-page shot gets 20 seconds to come out the same twice, not 7: in the container the deals page with the dialog open took longer.
- **Harness ([IMPROVE.md](IMPROVE.md), 20 Dec 2026):** what went wrong twice, counting earlier changes, and what now catches it:
  - Focus dropped to the page after a button took itself away: billing's status actions (I7), then Copilot's Confirm and Cancel (I1), though REVIEW.md's Keyboard check named it. The check now says what to do and how to test it.
  - The spec left behind by a choice made while building: billing's products and Deleting table (I4), then Copilot's "rounded" numbers (I3). `AGENTS.md` now says such a choice goes into the area file in the same commit, and REVIEW.md's Known traps has the row.
  - `ui-check` couldn't run in the session that built the change, for billing and for Copilot; for Copilot the Playwright MCP server connected in the next session. REVIEW.md's How a review runs now says to try a new session first, before the walk with the Playwright library.
  - The Linux baselines fell behind a third time, though the trap said to remake them or list them as open. `npm run baselines:linux` (`scripts/linux-baselines.mjs`) now makes them in one command, from the last commit only, so no `.env` or `data/` goes into the container; the trap points to it.
  - Out of date: REVIEW.md pointed at `ui/DataTable.tsx:107`, now line 132; it names the place instead of the line. `testing.md` said the Linux set was from before Products.
  - `IMPROVE.md` gains a step: when a rule already written slips through again, strengthen it or turn it into a test, a check or a script, rather than writing a second rule beside it.
  - Once only, so no rule: the stale `__pycache__` file with the old test key, the old backend holding port 8000, and the free model's prompt problems (fixed in the prompt, with tests).

## Quotes, bills and invoices (18 Dec 2026)

Branch `billing`, folder [changes/billing/](changes/billing/), spec [specs/billing.md](specs/billing.md). Three sections after Products, the start of billing as a second business area next to the CRM.

- **Quotes:** an editor with a live PDF preview beside it. Save quote, Mark as sent, Mark as accepted, Decline, Copy to new draft, Create invoice, Download PDF and Delete, by status. The list filters by All, Draft, Sent, Expired, Accepted and Declined, with counts, in `?show=`. A sent quote past its valid-until date is expired, worked out from today. Only drafts can be changed; a status action on a draft with unsaved changes saves them first.
- **Invoices:** the same editor and preview, with a due date; drafted, sent, marked paid or unpaid; a sent one past its due date is overdue. Filters: All, Draft, Unpaid, Overdue, Paid. One made from an accepted quote links to it both ways, and a quote is invoiced only once.
- **Bills:** bill number, supplier, category (ten), amount, bill date, due date and notes; a form dialog, a page with Mark as paid / unpaid, and the All, Unpaid, Overdue and Paid filters. The same number from the same supplier is refused.
- Backend: `billing/` (`tables.py`, `documents.py` for what quotes and invoices share, `quotes.py`, `invoices.py`, `bills.py`), migration `0003_billing.py` (five tables, row level security on Postgres). Deleting an organization keeps its quotes and invoices and says so. Sample data: 10 quotes, 8 invoices and 12 bills in every status, a fixed list after the products, so no other sample record changed.
- Frontend: `billing/` (documents, quotes, invoices, bills, pdf), about 130 Turkish entries. The PDF is made in the browser with `@react-pdf/renderer` 4 (new in TECH_STACK), in Instrument Sans with its Latin Extended file for Turkish letters, and loaded only when a quote or invoice opens (its own chunk). Vite pre-bundles it, so the dev server doesn't stop to bundle it and reload the page the first time.
- Found and fixed while testing: an accepted quote could be invoiced again and again, so a customer could be billed twice. The backend now refuses a second invoice ("This quote has already been invoiced."); after creation, the quote's action opens its linked invoice. Tests in `test_quotes.py` and `quotes.test.tsx`. The console walk's theme script also ran inside Chrome's PDF viewer frame, which has no localStorage; it now runs only in the page.
- Tests: `test_quotes.py`, `test_invoices.py`, `test_bills.py`; `billing/**/*.test.tsx` and the PDF drawn in Node; `e2e/billing.spec.ts`; the billing rules in `shared/cases.json`; the new screens added to the console, Turkish, empty-state and light-mode walks.
- **Light-mode baselines remade (Windows).** Every screen with the sidebar changed by its three new items; each remade shot was looked at, and nothing else moved. New: quotes, quote (its PDF preview masked, since Chrome draws it), invoices, bills and bill. The Linux set is still from before Products: Docker Desktop wasn't running here.
- `npm run check`: lint, types, gitleaks, backend 513 tests (99%), frontend 468 tests (96.2% of statements), end to end 133 of 133.
- CI passed on `d789991`, the merge into `main` (as the person reports).
- **Review, 18 Dec 2026** ([REVIEW.md](REVIEW.md#18-dec-2026-billing-quotes-invoices-and-bills)): the `reviewer` found no Critical issues, 8 Important and 10 Minor. Fixed, each with a test that failed first: deleting a quote, a contact or a product now unlinks and stamps the quotes and invoices it touched, and the contact dialog says so; a draft whose contact has moved can still be saved; overdue badges read "Gecikti" in Turkish (`Overdue_status`), filters still "Gecikenler"; every status action from every status is pinned; focus goes to the heading after a status action and to the next line after Remove line; `0003` is tested on a database that already has data; the PDF shows a quantity as saved. Spec: a product can be the start of a line, the Deleting table has Contact, Product and Quote rows, nine suppliers and categories.
- **Browser walk, 18 Dec 2026:** `ui-check` couldn't run (the Playwright MCP server didn't connect), so the billing screens were walked in Chrome with the Playwright library instead: every list, filter, page, the New bill dialog and the row menu, in light and dark, English and Turkish, at 1440 and 1280, with no console errors; the downloaded Turkish PDF shows ç, ğ, ı, ö, ş and ü. It found the "Gecikenler" badge, and the new keyboard walk found that a date field's calendar button had no focus ring, now fixed for every date field. Left open: the light neutral chip hardly shows on a page header, and "fi" copies out of the PDF as "f". (A long name running under a picker's chevron was fixed after `ui-check`.)
- After the fixes, `npm run check`: lint, types, gitleaks, backend 552 tests (99%), frontend 470 tests (96.2% of statements), end to end 134 of 134.
- Not done: the Linux baselines (Docker Desktop wasn't running), a run of `0003` on Postgres, and CI on the fixes' commit.
- **Harness ([IMPROVE.md](IMPROVE.md)):** a new link into an existing table was left to its foreign key three times in this change, so REVIEW.md's Backend checks now ask for the explicit unlink, stamp, impact count and Deleting row. `ui-check` had no browser this time, so REVIEW.md's How a review runs now says what to do instead. No tool can find a missing unlink from the code alone, so it's a check, not a test.
- **`ui-check`, after the fixes** ([REVIEW.md](REVIEW.md#18-dec-2026-billing-quotes-invoices-and-bills)): with the browser connected, it walked the billing screens in both themes, both languages and both widths. Fixed: the PDF preview showed only part of the page (the viewer now fits the whole page); the billing lists' dates and numbers are in JetBrains Mono; "Skip to content" moves focus without changing the address, so it no longer sets off the router's blocker warning on a quote page (a new test in `keyboard.spec.ts`, which fails on the old link); the Tab walk and the console walk, near the 30-second test limit since the billing screens joined them, are now split by screen, and every wait for a PDF preview is 20 seconds; an empty select shows its placeholder colour, and long text in a field ends in "…" (also the open U3). The three list baselines were remade and looked at. Left open: Chrome's dark grey round the PDF, and the first preview after the dev server starts being slow (under 2 seconds once warm). The Turkish bill form's "Fatura numarası" stays.
- `npm run check` after the `ui-check` fixes: lint, types and gitleaks pass; backend 552 tests (99%), frontend 470 (96.2%); end to end 178 of 179. The machine was busy through these runs (the suites took two to three and a half times as long), and each run failed one to eight different tests on timeouts, among them files this change doesn't touch; each failed test passed on its own. The last run's one failure was the first PDF preview of `billing.spec.ts`, whose font requests got no answer from the test server (REVIEW.md, U-M1). No run had every test pass. CI passed on `72fa39c` (as the person reports). On 19 Dec 2026, on a quiet machine, `npm run check` passed in full on `851d39c`: lint, types, gitleaks, backend 552 tests (99%), frontend 470 (96.2%), end to end 179 of 179 in 10.4 minutes.
- **Accepted quote follow-up (19 Dec 2026):** after invoicing, the quote page's action opens its linked invoice. The API test checks copied customer details and exact line snapshots after the product price changes. Focused checks passed: 65 quote API tests, 26 quote UI tests and all 4 billing browser tests. In the full check, lint, types, secrets, all 552 backend tests and all 470 frontend tests passed; 157 end-to-end tests passed, while 22 light-mode screenshot tests failed on missing or differing Linux baselines.

## Products (18 Dec 2026)

Branch `products`, folder [changes/products/](changes/products/), spec [specs/products.md](specs/products.md). A sixth section, after Organizations, with products: a name, a description and a unit price in US dollars, shown with its cents (`price()` in `format.ts`). Products can be searched, sorted, added, edited and deleted like the other tables, and each opens on its own page. Archiving is a checkbox in the form. The table shows Active (the default), Archived or All, with their counts, in `?show=`.

- Backend: `crm/products.py`; the `products` table and migration `0002_products.py` (row level security on Postgres). The deal value's money rule moved into `money_cents()` in `deals.py`, so the price uses the same rule. The sample data gains 16 products, three of them archived. They're a fixed list that takes no draw from the random generator, so every other sample record is as it was.
- Frontend: `crm/products/` (list, page, form, API), the sidebar item, the routes, 20 Turkish entries.
- Tests: `test_products.py`, `products.test.tsx` and `e2e/products.spec.ts`; the products rules in `shared/cases.json`; the products screens added to the console, Turkish, empty-state and light-mode walks.
- **Light-mode baselines remade (Windows).** Every screen with the sidebar differed by 240 to 370 pixels, which is the new item. The dashboard's diff showed nothing else, and the sign-in, can't-reach and tooltip shots matched unchanged. The new products and product shots were checked by eye. The Linux set in `e2e/__screenshots__/…/linux/` wasn't remade. Nothing on CI compares it, but it is out of date until someone remakes it in Playwright's Docker image.
- Full `npm run check` passed: lint, types, gitleaks, backend 388 tests (99%), frontend 365 tests (95.5% of statements), end to end 125 of 125.
- Not done yet: `ui-check` in dark mode and Turkish on the new screens (the Turkish and dark-mode end-to-end walks pass), the `reviewer` pass, and CI on the last commit.

## Company settings: started (18 Dec 2026), then taken in by companies (23 Dec 2026)

Branch `company-settings`, folder [changes/company-settings/](changes/company-settings/). It holds the [intent](changes/company-settings/intent.md), which is a draft waiting for the person's agreement, the [plan](changes/company-settings/plan.md), with its Review Focus list, and a blank [independent review](changes/company-settings/independent-review.md) for Codex to fill in after the `reviewer` pass. The change adds one shared company profile: name, logo, address, tax office, tax number, phone, email and website. It's edited from the user menu and shown in the top bar and on the sign-in screen. No code or spec has changed yet. The plan's first step writes the spec. **On 23 Dec 2026 the draft was taken in by [companies](changes/feat-companies/intent.md)**, without being started: its profile is each company's settings there, and its logo is left for later.

## Project README (3 Dec 2026)

The [root README](../README.md) now introduces Ordo in Turkish and documents local startup, shared Supabase setup, Render configuration and checks. It includes Mermaid diagrams of the sales flow, architecture and record relationships. All 19 links and anchors were checked, and the three diagrams were rendered and inspected in Chrome in light and dark themes.

Full local `npm run check` passed, including 358 backend tests, 330 frontend tests and 121 end-to-end tests.

## How to run it

Install once:
- Node.js 24 or later
- uv
- Google Chrome, which the end-to-end tests use
- gitleaks, which `npm run check` uses (`winget install Gitleaks.Gitleaks`, or `brew install gitleaks`)

| Command | What it does |
| --- | --- |
| `npm run dev` | Installs packages on a fresh clone. Loads `.env` (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`), starts the backend on port 8000 against the shared Supabase database and the frontend on 5173, and opens the browser at the sign-in screen. |
| `npm run dev:local` | The same without Supabase: SQLite at `data/ordo-local.db`, made with the sample data on the first start, and the local accounts `ayse@ordo.local` and `sam@ordo.local` (password `ordo-local`). |
| `npm run seed` | Resets the shared Supabase database to the sample data, for everyone, once you type the project's ID. Keeps no backup. |
| `npm run seed:local` | Backs up `data/ordo-local.db` to `data/backups/` (the last five are kept), then puts the sample data back, without asking. |
| `npm test` | Runs the backend, frontend and end-to-end tests. They use their own databases in the temp folder and never touch `data/` or Supabase. |
| `npm run check` | Every check before calling work done: formatting and lint rules, types, secrets, then `npm test` with its 80% coverage floor. |
| `npm run format` | Formats the frontend and backend and applies the safe lint fixes. |
| `npm run check:quick` | Lint and types only. The agent's Stop hook runs it. |

## Done

### Decisions

- **Dashboard layout:** draft A (Ledger), recorded in the spec.
- **The spec's Decisions:** the build took the defaults the spec proposed. They're listed under Decisions in `docs/spec.md`, and any of them can still be changed.
- **Package versions:** the frontend stays on the majors TECH_STACK lists (React Router 7, TanStack Table 8, Vite 6, TypeScript 5, Vitest 3). TECH_STACK now says why.

### What's built

**Backend** (`backend/ordo/`):
- settings, with the test guard;
- one error shape;
- the database, with a first start that can't be left half-done, and reset with backup;
- the sample data;
- the CRM routes, in `crm/`:
  - organizations, contacts and deals, with stage rules, the pipeline move and delete impact;
  - activities, with timelines and follow-ups;
  - the dashboard.

**Frontend** (`frontend/src/`):
- the layout, with a skip link and focus moving to the heading after a route change;
- the shared table, form dialog (with the unsaved-changes guard), delete dialog, fields and badges;
- all screens: dashboard (draft A), pipeline (drag and drop by mouse and keyboard), deals, contacts, organizations, record pages and timelines;
- every empty and error state in the spec.

### Tests: all passing (`npm test`, 19 Nov 2026, after the salesperson ideas)

| Level | Tests |
| --- | --- |
| Backend (pytest) | 135 |
| Frontend (Vitest) | 174 |
| End to end (Playwright) | 74 |

Every item in the spec's Quality bar has at least one end-to-end test:
- `start`, `organizations`, `contacts`, `deals`, `pipeline`, `activities`, `dashboard`
- `forms`, `states`, `keyboard`, `console`
- `turkish`: the same app in a Turkish browser
- `salesperson`: the ideas built on 19 Nov 2026

The global setup checks that `data/ordo.db` is byte-for-byte unchanged after every run.

`npm test` fails when any test fails (checked 19 Nov 2026): a deliberately failing test in each suite made that suite, and `npm test`, exit with code 1. `AGENTS.md` now explains how to run the tests.

**Reviews (19 Nov 2026):** [REVIEW.md](REVIEW.md) sets out how changes are reviewed, the checklist drawn from the spec, and a log of past reviews. A whole-project review found five more points (S1–S5). They and the ten left open by the Turkish interface review (M1–M10) are all fixed: see [Review fixes](#review-fixes-19-nov-2026).

## Found during the build

- **Chrome's own 4xx lines:** Chrome prints a "Failed to load resource" line for every 4xx API response, even ones the screen handles on purpose (a missing record, a duplicate name). A page can't turn that off. The spec's console rule now says so, and the test fixture ignores only that browser line for handled 404, 409 and 422 responses. Ordo's own errors, and any 500, still fail a test.
- **Leftover processes on Windows:** when a dev server is stopped from outside its terminal, its child processes can survive and keep ports 8000 and 5173 busy. Ctrl+C in the terminal running `npm run dev` stops everything. If a port stays busy, end the leftover `python.exe` or `node.exe` in Task Manager. Since 29 Dec 2026 `npm run dev` and `npm run dev:local` check both ports first, start nothing if one is taken, and name the process holding it by PID and command line.
- **Date fields and Tab:** Chrome's date fields take one Tab per part (month, day, year). That is the browser's normal behaviour.
- **Contrast:** every text colour pair was checked and reaches 4.5:1. The pipeline column background was lightened slightly so muted text on it passes. It is now the `column` token (`#E8EEF0`).
- **OneDrive:** the repo lives in OneDrive. Test databases go to the temp folder. If OneDrive ever locks `data/ordo.db`, move the repo out of OneDrive.

## Manual walk-through (Quality bar item 9), 18 Nov 2026

Done by hand in Chrome, using the app as a salesperson would.

- **Found:** ticking a follow-up in a timeline, for example "Book a review meeting", or "Follow up on 60-day credit terms" after opening Dana Novak from Recent activity, showed "Something went wrong on this page."
- **Everything else worked:** no other problems were seen.

### Fixed, 18 Nov 2026

- **Cause:** Chrome was translating the page into Turkish. The translator swaps the page's text for its own elements. When React then added the ✓ to the follow-up chip, the text it expected was gone, and the page crashed. A test that copied the translator reproduced it. The same test showed a second problem: with translation on, figures React updates stay stale on screen. After switching the dashboard to "Last 6 months", "31 deals won" stayed where 18 was right.
- **Fix:** the page now tells the browser not to translate it (`translate="no"` and `<meta name="google" content="notranslate">`). Ordo stays in English. The spec's wording section says so.
- **Test:** `start.spec.ts` checks that the page opts out of translation.
- **Found on the way:**
  - The sort on two quick heading clicks could stay ascending. React Router builds the new address from the last render's address, not the latest one. The table now chains its changes itself. A unit test clicks twice before the page redraws.
  - The search-and-pick field left a timer running after it closed. It sometimes failed a unit test after the test had finished. The timer is now cleared.
- **Tests: all passing** (`npm test`, 18 Nov 2026): 128 backend, 109 frontend, 63 end to end.

**Checked again by hand, 18 Nov 2026:** follow-ups were ticked and unticked from the dashboard, a deal and a contact, with no problems. Quality bar item 9 is met.

## Turkish interface, 19 Nov 2026

Built from [changes/mvp/plan-turkish.md](changes/mvp/plan-turkish.md), all seven tasks, with its four decisions as written.

**How it works:**
- A Turkish browser opens Ordo in Turkish; any other opens it in English.
- The **Language / Dil** switch at the bottom of the sidebar changes it. The choice is kept in this browser, and the page reloads in the new language.
- Every piece of English text is the key to its Turkish translation in `frontend/src/locales/tr.json`. English didn't change: all the earlier English tests pass as they were.
- The server's messages stay in English and are translated where they're shown.
- Dates, money and percentages are written the Turkish way: `18 Kas 2026`, `$12.500`, `%69`.
- Search treats I, İ, ı and i as the same letter and ignores letter marks, so "istanbul" finds "İstanbul" and "celik" finds "Çelik". This holds in the lists and in the form pickers. Names in the lists sort in alphabet order, with Ç after C and Ş after S.
- The sample data stays in English.

**What keeps it complete:**
- **Catalog check:** a test reads the code and fails if any text on screen isn't translated, or if a Turkish entry is no longer used.
- **Server messages:** a backend test fails if the API gains a message that `shared/cases.json` doesn't list. The frontend test then requires Turkish for it.
- **End to end:** `turkish.spec.ts` opens every screen in a Turkish browser and fails on any English text left. It also ticks the follow-up that crashed on 18 Nov, and checks the money and date formats.

**Found on the way:**
- **Search box falling behind the list (a bug from before this work):** under load, a search could reset the box and leave the list unfiltered, a step behind the address. React Router applied the change at low priority, and other updates kept pushing it back. The table now applies its address changes at once.
  - This was the intermittent `keyboard.spec` failure.
  - A stress test showed it: with the CPU slowed six times, 3–6 bad rounds in 15 before the fix, none after.
- **Final review:** an independent review found these, and each was fixed with a test that failed first:
  - two English labels still showing on Turkish screens ("No job title", "No organization");
  - two server messages without Turkish;
  - search ignoring letter marks only partly;
  - form pickers searching without the Turkish rules;
  - one English fallback that had changed.

  The catalog check and the backend message check now cover the cases they missed. Smaller points are noted for later in the review log in [REVIEW.md](REVIEW.md#review-log).
- **Stage changes on the dashboard:** for a while these read "Moved from negotiation to won". The cause was stage keys being passed where stage names belong. The end-to-end tests caught it, and one hook now names stages for both screens.

## Review fixes, 19 Nov 2026

A review of the whole project against [REVIEW.md](REVIEW.md), on `main` at `48fb40d`, found five points (S1–S5). The ten minor points left open by the Turkish interface review (M1–M10) were fixed with them. Each fix has a test that failed first, except S5 (documents only) and M10, whose test was checked by taking the fix out and seeing it fail.

| # | Severity | Found | Fixed | Test |
| --- | --- | --- | --- | --- |
| S1 | Important | The dashboard wrote out its own list of stage keys for the funnel, and the sample data a second one. The spec makes `crm/deals.py` the only stage list. | Both are taken from `deals.py` now. | `test_deals.py`: no other backend file lists three or more stage keys. |
| S2 | Minor | Charts, stage badges and two checkboxes wrote the brand colours as hex values, so a change to a token wouldn't reach them. | They take them from `ui/tokens.ts` or a Tailwind class. | `ui/tokens.test.ts`: `tokens.ts` matches `styles.css`, and no other file writes a colour. |
| S3 | Minor | The pipeline columns used `#E8EEF0`, which wasn't a token. | It's the `column` token now, in `styles.css` and the spec. | Same as S2. |
| S4 | Minor | A deal's value had no upper limit. A value of 17 digits or more was saved as a different number, and one over about $92 quadrillion crashed the save with a server error. | Values go up to $100 billion. Above that, the form and the API say "Enter an amount up to $100 billion". The spec's data rules list it. | Three new cases in `shared/cases.json`, checked by both suites. |
| S5 | Minor | `STATUS.md` on `main` pointed to a review ledger that wasn't there. | `REVIEW.md` is the ledger. It reaches `main` with the next commit. | None (documents). |
| M1 | Minor | The Done error on the activity form wasn't translated. | Translated. | The catalog check now also catches a form error's `.message` shown bare. |
| M2 | Minor | The fallback "Something went wrong." had no Turkish. | It has. | The catalog check now reads the fallbacks in `api.ts`. |
| M3 | Minor | With browser storage blocked, the language choice was lost on the reload it causes. | The tab keeps it (in `window.name`) until it's closed. | `i18n.test.ts`, with storage blocked. |
| M4 | Minor | Stage names were translated in two places on the deals list. | `StageBadge` names a stage from its key through the one stage-name hook. | `ui/badges.test.tsx`. |
| M5 | Minor | The sample-data note split its sentence on an invisible character. | It splits on the command itself. | The catalog check fails on any invisible control character in the code. |
| M6 | Minor | The Turkish sort test ran with the English sort order. | Sorting reads the language when it runs (`compareText()` in `format.ts`). | `DataTable.test.tsx` sorts in Turkish: Sarp, Sözen, Şahin. |
| M7 | Minor | Turkish date and percent formatters were built on every call. | Each is built once. | `format.test.ts`. |
| M8 | Minor | An organization's contacts and the industry suggestions came in SQLite's order, with Ç, Ö, Ş and İ after Z. | The browser sorts them in the language's alphabet. | `crm/organizations/api.test.ts`. |
| M9 | Minor | "Türkçe" in the language switch had no `lang`, so screen readers said it in English. | Each option has its language. | `fields.test.tsx` and `turkish.spec.ts`. |
| M10 | Minor | The fix that keeps the search box and the rows in step had no fast test. | — | `DataTable.flush.test.tsx`: changes are applied at once, and the app's router comes from `react-router/dom`. |

A second review of these fixes found one more: the check for invisible characters had real control characters in its own pattern, so git treated `i18n.test.ts` as binary. It's written with escapes now, and the check also covers test files.

Looked for but not there: clearing the follow-up date after ticking Done doesn't block Save. A test in `ActivityForm.test.tsx` now keeps it that way.

## Documents reorganised for future changes, 19 Nov 2026

- `docs/spec.md` now describes Ordo as it is today, on its own: the problem it solves (from the MVP's intent), who uses it, its constraints, what's not in it yet, the quality bar (the MVP's success criteria), the decisions behind it, and everything built since, including the Turkish interface with its glossary and the salesperson ideas. Nothing in it points to the intent as the authority any more, and the MVP's build order is left to its plan.
- The MVP's own documents moved to `docs/changes/mvp/`: `intent.md`, `plan.md`, and `plan-turkish.md`.
- `AGENTS.md` says to read `docs/spec.md` first. Each change gets a branch and a folder, `docs/changes/<branch-name>/`, with its own `intent.md` and `plan.md`, and only the current change's folder is read. When a change is done, the spec is updated in the same branch.
- `docs/REVIEW.md` checks against the spec and the current change's folder, and asks that the spec describe the product with the change in it.
- `docs/CODE_STANDARDS.md` sets how code is written here, in Turkish and kept short: do only the work asked for, no abstraction before a second real use, delete unused code instead of commenting it out, few comments, clear names, and tests that check behaviour rather than internals. `AGENTS.md` points to it.
- Only documents changed, so the tests weren't rerun.

## Ideas from a salesperson's point of view, 19 Nov 2026

Ten ideas, from using Ordo the way a salesperson spends the day: what needs doing next, which deals are going cold, and how to get in touch quickly. Each one stays inside the spec's limits ("Not in Ordo yet"): no integrations, no new kinds of data, no import or export.

| # | Idea | Why it helps a salesperson | Decision |
| --- | --- | --- | --- |
| 1 | **Next step on every open deal.** The pipeline card and the deal page show the deal's next open follow-up, or "No next step" when there isn't one. | Every open deal should have a next step. This shows at a glance which deals have none. | Built |
| 2 | **Quiet deals.** An open deal with no activity for 14 days or more shows "21 days quiet". | Deals that nobody has touched go cold. This catches them before they're lost. | Built |
| 3 | **Reach the main contact from the deal.** The deal page shows the main contact's email and phone, both clickable. The contact page's phone becomes a call link as well. | Most calls start from a deal. No need to open the contact first. These are plain `mailto:` and `tel:` links, not an integration. | Built |
| 4 | **Press / to search.** In any list, `/` puts the cursor in the search box. | The fastest way to find a customer while on the phone. | Built |
| 5 | **Repeat order.** A deal page has "Repeat order", which opens a new deal with the same organization, contact and value, at New, closing in 30 days. | Wholesale customers reorder the same things. Typing the deal again is wasted time. | Built |
| 6 | **Plan the next step when a follow-up is done.** Ticking a follow-up offers to log the next one. | Keeps the chain of follow-ups going. | Not now. It changes the done flow that several tests and the manual pass rely on. Worth doing with its own plan. |
| 7 | **Search on the pipeline board.** | Finding one card among 50. | Not now. With cards hidden, where a dropped card lands in its column becomes unclear. Press / on the deals list does the job. |
| 8 | **Win and loss reasons.** Ask why when a deal is won or lost. | Learning why deals are lost. | Not now. It's a new field on deals, which needs your decision and a spec change. |
| 9 | **Monthly sales target.** A target on the dashboard with progress. | Shows whether the month is on track. | Not now. It needs a stored setting, a new kind of data the MVP doesn't have. |
| 10 | **Closing this month.** The pipeline summary shows the open deals expected to close this month and their value. | The deals to push this month, in one figure. | Not now. The dashboard's expected-revenue line already shows it by month. Worth revisiting after use. |

### What was built, and the test results

Ideas 1 to 5 are built. The spec describes them where they belong: Next steps and quiet deals under Business rules, and the rest under Tables, Record pages and Pipeline.

- **Next step and quiet deals (1, 2):** the API gives each deal its next open follow-up and the day of its last activity. A card shows the next step as one short line coloured by the follow-up's state, plus "21 days quiet" when it applies. The deal page shows the same under "Next step".
- **Reaching the main contact (3):** email and phone links under the main contact on the deal page. The contact page's phone is a call link.
- **Press / to search (4):** in the deals, contacts and organizations lists. A small `/` hint sits in the empty search box.
- **Repeat order (5):** a button on the deal page. It opens a new deal at New for the same customer and value, closing in 30 days, and opens the new deal after saving.
- **Turkish:** every new label is in `tr.json`, for example "Sonraki adım yok", "21 gündür sessiz" and "Tekrar sipariş".

**Found while checking by eye:** the first version of the card line used chips. A long overdue chip pushed past the card's edge, so the columns scrolled sideways. The hidden screen-reader text then made the whole page scroll. The card now uses a plain line, and `salesperson.spec.ts` checks that no column scrolls sideways and the page doesn't scroll.

**Tests: all passing** (`npm test`, 19 Nov 2026):

| Level | Tests | New |
| --- | --- | --- |
| Backend (pytest) | 135 | the next follow-up and last activity on each deal |
| Frontend (Vitest) | 174 | quiet days, repeat order, the next-step and quiet badges in both languages, `/` in the table |
| End to end (Playwright) | 74 | `salesperson.spec.ts`: card, deal page, contact links, repeat order, `/` |

## Quality gates, 20 Nov 2026

Branch `quality-gates`, folder `docs/changes/quality-gates/`. `npm run check` now runs every gate and fails at the first one that fails:

| Gate | Tool | Result |
| --- | --- | --- |
| Frontend format and lint | Prettier; ESLint with the recommended TypeScript, React Hooks and jsx-a11y rules | clean |
| Backend format and lint | `ruff format`, `ruff check` (ruff's default rules) | clean |
| Complexity at most 15 per function | ESLint `complexity`, ruff C901 | clean |
| Types | `tsc`, `ty` | clean |
| Secrets | gitleaks over all 37 commits and the working tree | no leaks |
| Tests and coverage | `npm test` | backend 135 tests, 98% covered; frontend 222 tests, 94% of lines (89% of branches, 88% of functions); end to end 74 |

What the tools found and how it was fixed:
- **React Hooks:** refs written during render, state copied from props in effects, and `Date.now()` in a handler the compiler treats as render. Fixed with layout effects, state adjusted during render, and a timer. Behaviour is the same, and the e2e tests pass.
- **Accessibility:** a pipeline card's `li` had the button role from dnd-kit, so the list lost its items. The `li` is a list item again, with a `div` button inside.
- **Complexity:** `DashboardPage`, `DealPage` and `seed.build` (26) are split. The seed's output is byte-for-byte the same.
- **ty:** untyped stage lists and totals, optional insert ids, and validated fields typed as optional. Fixed with `TypedDict`s, `RETURNING`, and `validated()`.
- **Coverage:** the frontend was at 50%, because the screens were tested only end to end. The routes moved to `routes.tsx`, and `crm/testing.tsx` gained a fake backend. Every screen now has unit tests.

Found on the way: `salesperson.spec.ts` logged a call at 09:00 on the fixed test day, so it failed whenever the tests ran before 9 a.m. It now logs the call on the day before.

### Hooks (20 Nov 2026)

Branch `agent-hooks`, see `docs/changes/agent-hooks/`. Three hooks, each tested:

- **Pre-commit (lefthook):** staged unformatted TypeScript and Python were formatted and staged again, and lint, types and gitleaks passed (83 s). A real `git commit` with an unused variable stopped at ESLint (exit 1), and one with a fake GitHub token stopped at gitleaks (exit 1). Nothing was committed.
- **Stop hook:** run with the JSON Claude Code sends. Clean project: no output, the stop goes through (63 s). With an unused import planted: the first stop is blocked with ruff's F401 in the reason; the stop after that (`stop_hook_active`) goes through with a warning.
- **`.env` guard:** 14 cases fed to the script, all as expected: Write, Edit and MultiEdit on `.env`, `.env.local` and `.env.production`, and `>>`, `cp .env.example .env`, `sed -i` and `rm` on them, are blocked; `.env.example`, `.envrc`, `env.ts`, `cat .env` and Read are not. Live in the agent: a Write to `frontend/.env.production` and a shell command naming `.env` with `>>` were both refused by the hook.

Found on the way: a fake token like `ghp_abcdef...` passes gitleaks, which skips text that looks like a placeholder; a random one is caught.

## Next

1. **Check the Turkish interface by hand:**
   - use Ordo in Turkish as a salesperson would, and switch the language both ways;
   - record the date and anything odd here.

   The Turkish wording can be changed in `tr.json` without touching code.

2. **The spec's Decisions:** confirm or change them.

### CI (20 Nov 2026)

Branch `ci`, see `docs/changes/ci/`. `.github/workflows/ci.yml` runs one job, `check`, on every push to any branch: gitleaks over the whole repo first, then Node, uv and Playwright's Chromium, then `npm run check`, uploading the Playwright report if it fails. Versions: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-artifact@v7`, `astral-sh/setup-uv@v10.3.3` (its latest release) with the latest uv, and gitleaks 8.30.1. No secrets.

Checked here:

- The workflow parses as YAML, with one job and its steps in order.
- With `CI=1`, the end-to-end suite runs on Playwright's Chromium (HeadlessChrome 159) instead of Chrome: 74 passed. A test failing on purpose wrote the HTML report to `playwright-report/` and its trace to `test-results/`, the two folders the workflow uploads.
- The gitleaks download step wasn't run here (running a downloaded binary was refused on this machine); it passed on GitHub.

The first run on GitHub failed on one test, `keyboard.spec.ts` "create a deal with the keyboard alone". Its trace showed the cause: the test pressed Tab 80 times within 0.3 s of opening `/deals`, before the page had drawn anything, so Tab only went round the sidebar. It passed here because this machine loads the page faster. The four keyboard tests that tab straight after opening a page now wait for the element they tab to. The race couldn't be recreated here by slowing the CPU (that slows the key presses too), so the next run on GitHub is the check.

The second run failed on a frontend test, `PipelinePage.test.tsx` "opens a deal on click and on Enter" (the pathname stayed `/pipeline`). After a route change the layout focuses the page heading from a 25 ms timer. The test focused a card as soon as the board appeared; on a slower machine the timer then fired and took focus back to the heading, so Enter did nothing. With the timer set to 300 ms the old test failed the same way and the fixed one passed. The test now waits for the heading to have focus first, as a user's focus does.

### Secret rule (20 Nov 2026)

Branch `secret-rule`, see `docs/changes/secret-rule/`. A fake key, `sk-proj-` and made-up text with Turkish letters, was committed and gitleaks didn't catch it. Neither its OpenAI rule (OpenAI's exact format only) nor its generic one (ASCII values only) matched. Our `.gitleaks.toml` wasn't the cause: the default config missed it too.

`.gitleaks.toml` now has a rule, `openai-key-prefix`, for anything starting `sk-proj-`, `sk-svcacct-` or `sk-admin-` with 20 more characters. Tested:

- Caught: the fake key itself, random ASCII, each of the three prefixes, a template string, and a key in OpenAI's real format (by both rules). Not caught: `sk-proj-abc123`, a sentence mentioning `sk-proj-`, `task-project-…` and `sk-projects-…`.
- The repo's history and working tree have no false positives. The one finding is the fake key's own commit, on the local branch `make-it-fail`.
- With the fake key staged, the pre-commit hook stops at `secrets` (exit 1).

### Dark mode (20 Nov 2026)

Branch `dark-mode`, see `docs/changes/dark-mode/`. A **Theme** switch (Light / Dark, Tema / Açık / Koyu) at the sidebar foot changes the mode at once, without a reload. The choice is kept in the browser, or in the tab when storage is blocked; `index.html` sets it before the first paint, so there's no flash of light.

- **Built as planned:** dark values in `styles.css` under `:root[data-theme="dark"]`, both modes in `tokens.ts` with a `useColors()` hook for the charts, `theme.ts`, the tab fallback shared with the language (`ordo.lang=tr;ordo.theme=dark`), the sonner toaster following the mode. Every hard-coded colour moved onto tokens (`raised`, `veil`, `scrim`, `tooltip`, `tooltip-ink`, and the fixed fill colours `midnight`, `white`, `cerulean-deep`, `raspberry-deep`).
- **Added while building:** `secondary` / `secondary-hover` for the Cancel button, which almost disappeared on a dark dialog (its fill was ≈ the `raised` surface). The won-and-lost tooltip lists its rows in `ink` in dark mode, since Raspberry text on `raised` is ≈3.5:1. The spec has both.
- **Light mode unchanged:** `e2e/light-unchanged.spec.ts` compares 23 screenshots (every screen, a form dialog, its combobox list, the discard and delete questions, a row menu, both chart tooltips, an error toast, the can't-reach panel, and the sidebar's hover, language switch and note) with baselines taken from the code before any style changed. They pass after every phase. Baselines per platform: Windows Chrome made here, Linux Chromium made in Playwright's Docker image (`v1.65.1-noble`), from the Phase 0 commit.
- **Tests added:** `tokens.test.ts` (both modes match `styles.css`; no `white`, `black`, `rgb()` or `ink/` opacity classes in components), `contrast.test.ts` (every text pair, chip, fill and the focus ring in both modes), `theme.test.ts`, the switch in `AppLayout.test.tsx`, charts following the mode in `charts.test.tsx`, `e2e/theme.spec.ts` (switch, dialog, chart gridlines, reload with the app script blocked, a second page, keyboard only), and dark passes of the keyboard focus-ring and console tests and a Theme test in `turkish.spec.ts`.
- **`npm run check`:** passes (lint, types, secrets, 135 backend, 253 frontend and 99 end-to-end tests; frontend coverage 94.9% lines, 88.9% branches). While Docker Desktop's VM was running, two whole-app frontend tests timed out at 5 s in a different pair each run; with Docker stopped, three runs in a row passed. Alone they take ≈0.8 s.
- **Screenshots** (success criterion 3): `docs/changes/dark-mode/dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png`, `pipeline-dark.png`.
- **Dark-mode walk, 20 Nov 2026, by the coding agent:** every screen in English in dark mode, captured with Playwright and looked at: dashboard, both chart tooltips, pipeline, deals, a deal page, a contact page, organizations, not-found, the empty search, the can't-reach panel, a form dialog with its combobox list and a server error, the row menu, the delete question and an error toast. Found and fixed: the Cancel button above. Turkish in dark mode was checked only by `turkish.spec.ts` (the switch reads Tema / Açık / Koyu and the page stays Turkish). **Still to do by a person:** the by-hand pass in both languages (success criterion 5), including native date pickers and scrollbars, which screenshots don't show well.
- **Known, left alone:** Midnight on Raspberry (Lost in the funnel) is ≈3.3:1 in both modes, and Raspberry rows in the light won-and-lost tooltip ≈3.6:1. Both were there before; light mode had to stay unchanged, so each needs its own change. `contrast.test.ts` lists the first as a known exception. **All fixed since** (30 Dec 2026, [First-look contrast](#first-look-contrast-30-dec-2026)).
- **Review, 20 Nov 2026** (`f3aee36..0cf9e78`, logged in [REVIEW.md](REVIEW.md#20-nov-2026-dark-mode)): not ready. CI is red on `0cf9e78`: the end-to-end suite failed on GitHub, and which test failed isn't known yet, because its log needs a sign-in and `gh` isn't installed here (D1). The by-hand check is still to do (D2). One Minor: the no-flash path with storage blocked has no test (D3). No code findings above Minor.
- **Harness, after the review ([IMPROVE.md](IMPROVE.md)):** "passes here, fails on GitHub" has now happened twice: the keyboard race on the CI branch, and the end-to-end failure here. So `AGENTS.md` and REVIEW.md's "Before asking for a review" now require CI to pass on the last commit, and Known traps has an entry for it. No tool can check that from here, so it's a rule, not a check. REVIEW.md's Visual design checks now cover dark mode (both modes, `contrast.test.ts`, `midnight` / `white` on fills that stay the same, the light baselines), and Known traps explains why charts need `useColors()`. Outdated items fixed: the `flushSync` line (`DataTable.tsx:107`, not `:100`), and IMPROVE.md's `docs/STANDARDS.md`, which doesn't exist (it's `CODE_STANDARDS.md`). IMPROVE.md now says where to look, that repeats count across changes, and to record the step here.
- **Second review, 20 Nov 2026** (`f3aee36..d590fcd`, by the `reviewer` and `ui-check` subagents, logged in [REVIEW.md](REVIEW.md#20-nov-2026-dark-mode-second-review)): CI on `d590fcd` passed, the Linux light baselines included, with the same code as the red `0cf9e78`, so that run's failure was a flaky test (still unnamed). Fixed: the storage-blocked no-flash path now has an end-to-end test (it fails when the fallback is broken on purpose); the plan has its Review Focus list; the input's hover border is a token, `field-hover`, brighter than its rest border in dark mode; the two button hover fills are tokens; `tokens.test.ts` now also scans `styles.css` outside its token blocks; `contrast.test.ts` checks ink on `cerulean-tint`. `ui-check` walked every screen in both themes and both languages and found nothing light or unreadable in dark mode; its four Minor findings (U1 to U4 in REVIEW.md) were there before dark mode and are left for their own change. `npm run check` passes: 135 backend, 256 frontend and 100 end-to-end tests. Still open: CI on this commit, and the by-hand pass by a person (D2).

### Review subagents (21 Nov 2026)

The `reviewer` and `ui-check` subagents of the second dark-mode review were made for that session only, and no file defined them. They're in the repo now, on the `dark-mode` branch, as harness work after its review:

- **`.claude/agents/reviewer.md`** (Sonnet): reviews a range against `docs/REVIEW.md`, with findings by severity, a verdict and a draft log entry. Read, Grep, Glob and Bash only. Its hook, `.claude/hooks/reviewer-read-only.mjs`, was fed 26 commands: the 9 reading ones passed (`git diff --stat`, `git log --pretty=…`, `git show <rev>:<path>`, `git branch --show-current`, `git merge-base`, pipes into `grep`, `rg` with `|` inside quotes, `2>/dev/null`); the 17 others were refused (`rm -rf`, `git checkout`, `git branch -D` and `git branch <new>`, `>`, `&&`, `;`, `||`, a new line, `$(…)`, `--output=`, `rg --pre`, `git -c`, `npm test`, `git commit`, `sed -i`, `tee`).
- **`.claude/agents/ui-check.md`** (Sonnet, with the brand skill): walks every route in both themes, both languages and at 1440 and 1280 wide, reads the console, and reports against the brand skill and the spec. Read, Grep, Glob and a fixed list of Playwright tools, without `browser_evaluate`, `browser_run_code_unsafe` or `browser_file_upload`. Playwright MCP 0.0.86 resolves a named file against the project root, not `--output-dir`, so its hook, `.claude/hooks/ui-check-screenshots.mjs`, requires names starting `.playwright-mcp/ui-check-`. Fed 11 inputs: named screenshots in `.playwright-mcp/` (with `/` or `\`) and snapshots without a file passed; no name, `dashboard.png`, `frontend/src/x.png`, `..`, a subfolder, an absolute path and a snapshot to `docs/spec.md` were refused.
- `AGENTS.md`, the spec's Testing section and REVIEW.md's "How a review runs" name both. Neither agent has been run from its file yet: Claude Code loads `.claude/agents/` when a session starts.

### CI runs the quick checks (22 Nov 2026)

`.github/workflows/ci.yml` runs `npm run check:quick` (lint and types) instead of `npm run check`, and drops the two steps only the end-to-end suite used: installing Playwright's Chromium and uploading the Playwright report. The gitleaks scan and the rest are unchanged.

Open: `check:quick` runs no tests, so CI no longer runs the backend or frontend unit tests either, only lint, types and the secrets scan. To keep the unit tests on CI, add `npm run test:backend` and `npm run test:frontend` back as steps. Not done yet, since the change asked for `check:quick`.

### Subagents merged into dark-mode (22 Nov 2026)

The `subagents` branch (`132e5a2`, `f585ac7`, `0625a68`) was made from `main` before dark mode, so its copies of the two agent files, `AGENTS.md`, `docs/STATUS.md` and the spec's Testing section conflicted with `dark-mode`'s. Kept: dark mode's `reviewer.md` and `ui-check.md`, which enforce their rules with hooks, and dark mode's wording in `AGENTS.md` and the spec. From `subagents`, added to `ui-check.md`: no clicks on Delete items, since the permission system refuses them, and the delete-question step dropped from the walk. The `subagents` change folder and its section above come across as history.

### Spec split by area (22 Nov 2026)

Branch `split-spec`, see `docs/changes/split-spec/`. Documents only; no code changed.

- `docs/spec.md` (842 lines) is now a 105-line summary: the problem, what Ordo is, who uses it, constraints, what's not in it yet, the quality bar, and an index of 13 area files in `docs/specs/`: `architecture`, `records`, `organizations`, `contacts`, `deals`, `pipeline`, `activities`, `dashboard`, `interface`, `visual-design`, `languages`, `sample-data` and `testing`. Each decision moved to the area file it shapes.
- The text moved by line range with a script, which checked that every content line landed in exactly one file. A line-by-line comparison with `main` shows only the new headings, intros, index, repeated table headers and retargeted links.
- `AGENTS.md`: read `docs/spec.md`, then only the area files the change touches, and update those files in the same change. `docs/REVIEW.md`: the "(spec: …)" pointers name area files, and the Documentation checks cover the area files, the summary's index, and detail kept in one place. The `reviewer` and `ui-check` instructions and `CODE_STANDARDS.md` point at the area files.
- Open: the `multi-user` branch's plan (Task 12) updates `docs/spec.md`; once this merges, it updates the area files instead.

### Subagents (20 Nov 2026)

Branch `subagents`, see `docs/changes/subagents/`. Two Claude Code subagents in `.claude/agents/`, both on Sonnet:

- `reviewer`: reviews a branch against `docs/REVIEW.md` and reports Critical / Important / Minor findings, a verdict and a review log entry. Tools: Read, Grep, Glob, Bash, with read-only commands only (`git diff`, `git log`, `git show`, `grep`); no Edit or Write.
- `ui-check`: walks every route in the running app through the Playwright MCP server, in English and Turkish (and both themes where there is a switch), at 1440 and 1280 wide, and reports what breaks the brand skill or the spec. Screenshots go to `.playwright-mcp/` (git-ignored); it cancels dialogs instead of saving and has no Edit or Write.

First run, on `dark-mode` (`f3aee36..d590fcd`), 20 Nov 2026:

- `reviewer` changed no file. Verdict "not ready": D1 (CI red, cause unknown) and D2 (the by-hand pass) still open, and `plan.md` has no Review Focus list; in code, only Minor findings, such as the dark `.input:hover` border.
- `ui-check` walked every route in both themes and languages: nothing stayed light or unreadable, and only Minor findings (a column title cut at 1280, small funnel labels at 1280, the won/lost tooltip's order, the toast region's English label). Its first screenshot, given a bare file name, landed in the project root, not `.playwright-mcp/`; its prompt now puts the folder in every file name. Clicking a Delete item was refused by the permission system, so it no longer tries.

### Multi-user, built (25 Nov 2026)

Branch `multi-user`, see `docs/changes/multi-user/`. Phase 1 was built by an agent team (24 Nov), then finished and taken on by a single agent on 25 Nov, part by part in the plan's order. Phases 2 and 3 were finished the same evening from the list that used to close this file. Not pushed, so CI hasn't run on any of it. The rulings made on the way (R1 to R23) were kept in a working ledger on the build machine, not in the repo; each one this file cites is explained where it's cited.

**Phase 1: done, gate passed** (`e5162ad..eedb31c`):

- Database, Sign-in backend, Backend app and deploy, Who added it (backend), Catalogs and App shell: as recorded on 24 Nov, each reviewed.
- Sign-in frontend and Who added it (frontend): finished; every test the plan's Proof names is there and passes. Not reviewed by a second agent.
- Test speed (`0082649`): the whole-app warm-up left `test-setup.ts` (ruling R18), and Vitest runs 3 workers instead of one per core. With one per core, 44 to 51 tests timed out on every full run: each test file loads jsdom and the app's packages in its own process, thousands of file reads in this OneDrive folder, and those loads crowded out the running tests. On a full run the slowest tests still reach 0.8 to 1.1 s when other programs load the machine; a test that times out passes when its file is rerun alone (the slowest at about 0.4 s).
- End to end, phase 1 (`eedb31c`): `auth.setup.ts` signs Ayşe in once and saves the session (`e2e/.auth/`, git-ignored, skipped by the secrets scan); `sign-in.spec.ts` and `team.spec.ts`; the specs the gate broke fixed; the servers never get `DATABASE_URL` or the Supabase settings; every file in `data/` checked unchanged; Windows light-mode baselines remade with the top bar and the sign-in screen.
- Gate, with the fake settings in the shell: lint, types, secrets, backend 298 tests, frontend 289 tests (one load timeout on the first run, all passing on the rerun), end to end 109 of 109 phase 1 tests.

**Phase 2: done, gate passed** (`48c75e2..07476c5`):

- Search backend (`crm/search.py`, `fold()`, `GET /api/search`), the search box (`SearchBox.tsx`, Ctrl+K / ⌘K), the box in the top bar's left slot, the two search texts and the `fold` cases.
- End to end: `search.spec.ts` (4 of 4 after the unique-name fix) and the search results in `console.spec.ts`. The remade Windows light baselines were looked at one by one.
- The gate found one real fault: `turkish.spec.ts` counted the "Ctrl K" hint, whose Turkish is the same text (ruling R22), as English left on every screen. Keys whose Turkish equals the English are now left out of that check (`07476c5`).
- Gate, with and without the fake settings: lint, types, secrets, backend 313, frontend 302, end to end 120.

**Phase 3: done, gate passed** (`65928f1..fc30fc8`):

- Theme and user menu: `theme.ts` keeps a choice (`light`, `dark` or `system`) and the mode in use; System follows the device and its changes while Ordo is open; `setTheme` gave way to `setThemeChoice`. `index.html` works System out before the first paint. `UserMenu.tsx`: the round initials button and its Radix menu (the person, Theme with Light / Dark / System, Sign out). Midnight on Sea Green, already checked in both modes, now names the initials too.
- App shell: the menu in the top bar's right slot; the sidebar foot holds only Language / Dil. `AppLayout.test.tsx` checks the Tab order: skip link, sidebar, search, account menu, page.
- Catalogs: "Account menu" / "Hesap menüsü", "System" / "Sistem", "Sign out" / "Çıkış yap".
- End to end: `user-menu.spec.ts`; a shared `chooseTheme()` in `fixtures.ts`; `theme.spec.ts`, `keyboard.spec.ts` and the Turkish theme test choose the theme from the menu; `sign-in.spec.ts` signs out from the menu and Back shows no data; `console.spec.ts` opens the menu in both modes. The light screenshots no longer hide the sidebar foot and add the open menu (`user-menu.png`). Windows baselines remade here, Linux baselines in `mcr.microsoft.com/playwright:v1.65.1-noble`; every remade shot was looked at.
- Gate, with the fake settings: lint, types, secrets, backend 313, frontend 308, end to end 116 of 116. Under load the 1 s limits tripped on the first run (5 backend tests at up to 4.1 s in a 39 s run, 2 frontend timeouts); a rerun was clean (backend 18 s, frontend 308 with the coverage floor), and the slow files passed alone.

**Docs: done** (`08437e1`, `fc85489`). Checked against what was built. Changed: `accounts.md` (someone with no name shows only their email in the menu), `languages.md` (the same-text exception in the Turkish screen check), `testing.md` (the layout and Turkish menu tests, Vitest's 3 workers), `REVIEW.md` (`ui-check` runs on `npm run dev:local`).

**`ui-check`, 25 Nov 2026, on `npm run dev:local`:** every screen in both themes and both languages at 1440, each once at 1280 in light English, the sign-in screen, the search results, and the menu open in both themes and languages; signed out last from the menu. Nothing stayed light in dark mode; the menu lines up with the button's right edge, keeps open on a theme and gives focus back on Esc. The console had only the 401 its own wrong-password try caused, and the two warnings in I2 below.

- Fixed (`16ef512`), both new with this change, each with a test that failed first: the menu was modal, so opening it hid the page's scrollbar and moved everything 15 px sideways (now not modal; measured shift on the dashboard: 0 px); the search box showed the browser's spellcheck underline.
- Left for their own change, all older than this one:
  - **I1 (Important):** in a form, clicking Save or a picker while an empty field still has focus loses the click: the blur message pushes the button down before the mouse comes up. Save then shows "1 field needs fixing" instead of every message.
  - **I2 (Important):** "A router only supports one blocker at a time" in the console when moving between record pages by their links (organization, contact, deal). Not on a direct load. **Fixed** on 22 Dec 2026 (`0b01d77`, see [the IMPROVE pass after the address hook](#improve-pass-after-the-address-hook-22-dec-2026)).
  - The top bar scrolls away with a long page. `interface.md` says it "stays in place on every screen"; whether that means fixed is for the spec to say.
  - The sign-in form doesn't announce how many fields need fixing, as other forms do.
  - Chrome's date field shows the system's format ("gg.aa.yyyy") on the English screen.
  - Contacts at 1440: phone numbers wrap onto two lines, so rows grow past 48 px; at 1280 names wrap in Contacts and Deals.
  - U1 and U2 from REVIEW.md are still there (a cut column title and small funnel labels at 1280).
- Not seen by `ui-check`: System following a dark device (it was checked end to end with emulation), the chart tooltips (its hover tool didn't raise them), the native date picker and scrollbars.

Noticed, not fixed (older than this change): if the server goes down after the app has loaded, a page whose stage list fails shows "Something went wrong on this page." instead of the can't-reach panel. And when one unit test times out, the later tests in its file fail too (ruling R20).

**Two decisions, 26 Nov 2026** (the last two items of the old list):

- **The reset asks for the Supabase project ID, not the host.** The session pooler's host is shared by every project in a region, so typing it named no project. `npm run seed` now reads the project from `DATABASE_URL` (the pooler's user `postgres.<ID>`, or a direct connection's host `db.<ID>.supabase.co`), refuses before asking if it names none or another project than `SUPABASE_URL`, then asks for that ID. The rest is as before: nothing changes without the typed answer, the reset is one transaction, Postgres still needs the password in `DATABASE_URL`, and test mode never reaches Postgres. `settings.project_ref()`, with tests for both URL forms, a mixed `.env` and the new question.
- **A unit test fails at 5 s; 1 s is a warning.** Vitest's timeout is 5,000 ms and it lists tests over 1,000 ms in yellow (`slowTestThreshold`); `backend/conftest.py` names tests at 1 s or more under "slow tests at 1 s or more (a warning)" and fails the run only at 5 s. Both checked with a throwaway test at 1.2 s (warning, exit 0) and at 5.1 / 5.5 s (fails).
- Gate, with the fake settings: lint, types, secrets, backend 327 (98.7%), frontend 310 (95.3%), end to end 116 of 116. Run the frontend coverage from a `C:\…` path (PowerShell): started from Git Bash's `/c/…` the folder reads as `c:\…`, v8 counts every file twice, once at 0%, and coverage shows 42% though every test passes.

**Live Supabase check, 26 Nov 2026** (read-only, through the Supabase MCP server; [report](changes/multi-user/supabase-check.md)): `public` holds no tables yet, since the backend has never started against Supabase, so row level security on Ordo's tables waits for the first start (items 2 and 3 below). The security advisor finds no table without row level security; its one finding is leaked password protection off in Auth (WARN). `public`'s default privileges still give `anon` and `authenticated` every right on new tables, which `0001_initial.py` revokes for tables `postgres` makes.

**First review, 26 Nov 2026** (`reviewer`, `840cb33..5ced3df`; the log is in `REVIEW.md`): not ready, no Critical. Fixed the same day: I1, a failed health check on tab return no longer replaces the page (an open form kept its text); I2, `plan.md` has its Review Focus list; M4, Enter in search waits for the current text's results; M5, a Supabase 429 says "Too many sign-in tries…" (with Turkish); M1, M2, M3 and M6 in the documents. Still open: I3, the by-hand run on the image, Supabase and Render (items 2 to 4 below), and CI.

**Bağımsız kod incelemesi (26 Kasım 2026).** `multi-user` dalının `840cb33..1af63a5` aralığında bir kritik, beş önemli ve dört küçük bulgu kaydedildi. Karar ve doğrulama sonuçları [INDEPENDENT_REVIEW.md](INDEPENDENT_REVIEW.md) dosyasında.

Bulguların on'u da kodda doğrulandı ve kodda düzeltildi (26 Kasım), her biri önce başarısız olan bir testle; yalnızca madde 5'in testi düzeltme olmadan da geçiyordu (SQLite zaten tek andan okur), bu 27 Kasım'daki yeniden incelemede (I1) düzeltildi:

- **1:** E2E kurulumu artık klasörde yalnızca eski `ordo-test-*.db` (ve `-wal`/`-shm`/`-journal`) dosyalarını siliyor; `e2e/test-db-guard.spec.ts` ilgisiz dosyaların kaldığını doğruluyor.
- **2:** Üç form (`useFillOnOpen`) yalnızca açıldığında dolduruluyor; kayıt sayfaları geçici bir yeniden yükleme hatasında sayfayı ve açık formu koruyor, 404'te yine "bulunamadı" gösteriyor (`frontend/src/crm/reload.test.tsx`, `e2e/team.spec.ts`).
- **3:** `auth.ts` oturum numarası tutuyor; önceki oturumun geç gelen 401'i ve pipeline taşıması yeni oturuma dokunmuyor (`api.test.ts`, `e2e/team.spec.ts`).
- **4:** Sayaçlar artık geri gitmiyor (`greatest(en büyük+1, nextval)`), başarısız bir sıfırlamadan sonra kimlik çakışması yok (`test_db.py`).
- **5:** `db.read()` Postgres'te REPEATABLE READ ve salt okunur; gösterge paneli tek bir anı okuyor (`test_dashboard.py`).
- **6:** Sunucu, oturum açma ayarlarını veritabanına dokunmadan önce denetliyor (`test_main.py`).
- **7:** Arama "No matches" mesajını yalnızca yazılan metnin sonucu geldiğinde gösteriyor.
- **8:** `author_name()` `crm/tables.py`'ye taşındı.
- **9:** Başlığa odak tek bir yerde (`ui/focusHeading.ts`), başlık çizildiği anda, süre sınırı olmadan.
- **10:** Sahiplik testi silmenin 204'ünü, 404'ü ve kalan kartın yeni yerini doğruluyor.

Bu turda geçenler: backend 331 test, `check:quick`, değişen frontend test dosyaları; E2E'de `team`, `pipeline`, `sign-in`, `search`, `test-db-guard` geçti.

**Kalanlar tamamlandı (27 Kasım 2026)**, eski Yapılacaklar 1–6:

1. **Klavye E2E:** `keyboard.spec.ts` tek başına 8/8 geçti, tam koşuda da geçti. Birlikte koşudaki üç düşme makine yükündendi; odak kodunda değişiklik gerekmedi.
2. **Tam `npm run check`:** lint, tipler, gitleaks, backend 331 test (%98,63), frontend 329 test (%95,17 satır), E2E 121/121. Yavaş test uyarısı çıkmadı.
3. **Spec:** `records.md` (form yalnızca açılırken dolar; geçici yükleme hatası ekranı korur, 404 kayıt sayfasını değiştirir; yeni karar), `interface.md` (hata tablosu, başlık odağı başlık çizilince, süre sınırı yok), `architecture.md` (sayaçlar geri gitmez; `db.read()` tek an okur; başlangıçta ayar denetimi veritabanından önce; yeni karar), `search.md` ("No matches" yalnızca güncel metin için), `testing.md` (E2E temizliği yalnızca eski test veritabanlarını siler; sekmeye dönüş testleri). `REVIEW.md` girdisine düzeltme commit'i (`9ef82f9`) yazıldı.
4. **Gerçek PostgreSQL (17.12, geçici Docker konteyneri):** atılabilir bir betikle 14/14 denetim geçti. Bulgu 4: başarısız bir sıfırlamadan sonra eski satırlar geri geliyor ve sonraki ekleme boş bir kimlik alıyor; aynı senaryo eski `setval` ile kimlik çakışması veriyor (hata yeniden üretildi). Başarılı bir sıfırlama sayacı geri almıyor. Bulgu 5: `db.read()` `repeatable read` ve salt okunur; içindeki bir yazma reddediliyor; havuza dönen bağlantılar yazmada yine `read committed` ve yazılabilir; iki okuma arasına giren bir kayıt ikinci okumada görünmüyor, sonraki `db.read()` görüyor; gösterge paneli Postgres'te yanıt veriyor. Testler hâlâ yalnızca SQLite'ta koşuyor; betik depoda değil.
5. **Karar (kişi, 27 Kasım): hepsine uygulandı.** Liste sayfaları, Pipeline, Dashboard ve Timeline, veri bir kez yüklendiyse geçici bir yeniden yükleme hatasında ekranı ve açık formu koruyor; hata paneli yalnızca veri hiç yüklenmediyse çıkıyor. `reload.test.tsx`'e altı test eklendi, önce altısı da hata paneli yüzünden düştü.
6. **`forms.spec.ts` geri gitme testi** (şimdi satır 80) tam koşuda geçti; Chrome protokol hatası tekrarlamadı.

**CI kırmızıydı (27 Kasım 2026).** `1551b93`'ün CI koşusu `ruff check`'te dört test dosyasındaki import sırası (I001) yüzünden düştü. Yerelde `npm run lint` geçiyordu, çünkü ruff önbellekteki eski sonucu verdi; `--no-cache` ile aynı dört hata yerelde de çıktı. Eski "D1 (CI red, cause unknown)" büyük olasılıkla aynı nedendi. Düzeltildi: `ruff check --fix` ile dört dosya, ve `npm run lint` artık iki ruff komutunu da `--no-cache` ile çalıştırıyor (`testing.md`).

**Ajanın tarayıcı turu, 27 Kasım 2026** (`npm run dev:local`, Playwright MCP, Türkçe tarayıcı, 1440; görüntüler `.playwright-mcp/walk-*.png`): önceki `ui-check`'in göremediği yerler. Giriş sonrası odak "Panel" başlığında. İki grafiğin ipucu açık ve koyu temada çıkıyor ve okunuyor ("Ekim 2026 · Kazanılan gelir: $314.400 · Beklenen gelir: $78.210"; "Kasım 2026 · Kaybedildi: 1 · Kazanıldı: 3"). Menüden Sistem seçiliyken cihaz ayarı koyu → açık → koyu taklit edildi; sayfa yenilenmeden her seferinde izledi, yenilemeden sonra da seçim `system` kaldı. "Yeni fırsat"ta kapanış tarihi klavyeyle yazılabiliyor ("15032027" → 15.03.2027), koyu temada alan ve takvim simgesi okunuyor; form kaydedilmeden kapatıldı, veri değişmedi. Konsolda hata yok. Küçük bulgu (bu değişiklikten eski): kazanılan/kaybedilen grafiğinin ipucu Recharts'ın varsayılan kutusu ("Kaybedildi : 1", önce Kaybedildi), gelir grafiğininki Ordo'nun kendi kutusu; ikisi aynı görünmüyor. Görülemeyen: işletim sisteminin çizdiği açılır takvim.

**main'e alındı (27 Kasım 2026).** Kişinin isteğiyle main `multi-user`'a ileri sarıldı (`840cb33..b631161`, 42 commit, merge commit'i yok) ve push edildi; `dark-mode`, `multi-user`, `split-spec` ve `subagents` dalları yerelde ve GitHub'da silindi. Silmeden önce hiçbirinde main'de olmayan commit kalmadığı denetlendi (`split-spec`'in tek commit'i `cc49e0e` zaten `multi-user`'daydı). Bu, AGENTS.md'deki sıranın dışında: `b631161`'in CI'ı, `reviewer` incelemesi ve `docs/IMPROVE.md` birleştirmeden sonra main üzerinde yapıldı.

**Yeniden inceleme, 27 Kasım 2026** (`reviewer`, `840cb33..b631161` main üzerinde; kayıt `REVIEW.md`'de): "ready to merge, with fixes", Critical yok. Düzeltilenler: I1, gösterge panelinin "tek an" testi SQLite'ta düzeltme olmadan da geçiyordu; artık `db.read()`'in Postgres'te `REPEATABLE READ` ve salt okunur istediğini ve panelin bütün sorgularının tek `db.read()` bağlantısında çalıştığını iki test denetliyor (ikisi de düzeltme kaldırılınca düştü). M2, geç çizilen başlık, kişinin bu arada geçtiği kontrolden (ör. arama kutusu) odağı artık almıyor (`AppLayout.test.tsx`, önce düştü). M1 iki belge yorumu yerine taşındı, M4 oturum numarası token'dan sonra okunuyor, M5 kayıtlardaki fazla iddia düzeltildi. Açık: M3, Pipeline'ın geç taşıma koruması yalnızca E2E'de test ediliyor. Tam `npm run check` geçti: backend 334 (%98,70), frontend 330 (%95,18 satır), E2E 121/121.

**`docs/IMPROVE.md` turu, 27 Kasım 2026** (main üzerinde, çünkü değişiklik önce birleştirildi; kaynaklar: `REVIEW.md`'deki üç multi-user kaydı, bu dosya, `git log 840cb33..HEAD`, `1551b93`'ün kırmızı CI'ı):

- **Tekrarlayan hatalar ve önlemleri:**
  - *Plan'da Review Focus listesi yok* (dark-mode D4, multi-user I2): kural `REVIEW.md`'deydi ama iki kez atlandı, bu yüzden bir araç ekledik. `npm run lint` artık önce `scripts/check-plans.mjs`'i çalıştırıyor; başlığı olmayan bir `docs/changes/*/plan.md` lint'i (ve CI'ı) düşürüyor. `mvp` kuraldan önce yazıldığı için hariç. Eksik başlıklı deneme dosyasıyla düştüğü görüldü. `testing.md` ve `AGENTS.md` bunu söylüyor.
  - *Yerelde yeşil, GitHub'da kırmızı* (üçüncü kez: CI dalındaki klavye yarışı, dark-mode E2E, şimdi ruff önbelleği): ruff komutları `--no-cache` ile çalışıyor (`75a8e3a`); `REVIEW.md` Known traps satırı genişletildi.
  - *CI sonucu bu makineden okunamıyor* (dark-mode D1'de kayıt GitHub oturumu istiyordu, şimdi `gh` yok): `AGENTS.md` ve `IMPROVE.md` ajana sonucu kişiye sormasını ve onaylanmadan geçti saymamasını söylüyor.
- **Tek seferlik, kural eklenmedi:** madde 5'in "önce düşen" testinin aslında düşmemesi (gözden geçirmede yakalandı; "A test that would still pass with the bug back in is a finding" kuralı zaten var); birleştirmenin incelemeden önce yapılması (kişinin kararıyla).
- **Eskimiş olanlar:** `REVIEW.md`'deki ilk multi-user kaydının "Not pushed" CI satırı güncellendi, bağımsız inceleme kaydı şablona yaklaştırıldı; belgelerdeki dosya yollarının hepsi var, alıntılanan satır numaraları doğru.
- **`IMPROVE.md`:** önceden birleştirilmiş bir değişiklikte adımların main üzerinde nasıl yapılacağı ve CI sonucunun kişiden alınacağı eklendi.

**CI geçti (27 Kasım 2026)** main'in `8581d4b` commit'inde (inceleme düzeltmeleri ve IMPROVE turu); sonucu kişi GitHub'da okudu. `multi-user` değişikliği kod ve süreç olarak kapandı; kalanlar aşağıdaki elle yapılacaklar.

## Yapılacaklar

Daha önceden kalanlar:

1. Someone uses Ordo end to end in both themes and both languages (Quality bar item 9), and opens the native date picker; record it here with the date. This is the person's own pass and can't be done by an agent; the tooltips in both modes and System following the device were checked by the agent's walk above.

By hand, on your side. **Items 2 to 4 are done**, as the person reports (30 Dec 2026), and so is the books' first deploy to Render with `npm run books:check` (above, 21 Dec 2026):

2. On Supabase: turn off sign-ups, use an asymmetric signing key, add two or three people (one without a display name), put the session pooler's `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env`. Turn on leaked password protection. After the first start (item 3), check that the security advisor shows no table without row level security, and that a REST read with the publishable key is refused; the steps are at the end of `changes/multi-user/supabase-check.md`.
3. Build and run the image (plan, phase 1 step 7; Docker is installed now) and do the plan's "By hand" checks: the migration and sample data, a refused `signUp`, each person signing in, a record of each kind right after the first start, a $100,000,000,000 deal, two browsers moving cards in one column, a reload on a record's address, search, the theme and signing out, `npm run seed` answered wrongly and then with the project ID.
4. On Render: create the service from `render.yaml`, pick the region nearest the Supabase project (it can't be changed later), enter the three settings, and repeat the by-hand checks there, including `/api/health`'s date shortly after midnight Istanbul time.
