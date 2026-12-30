# The open Minor findings: tests and guards. Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each of the intent's 18 findings the test or guard it asks for, each one failing first, with no behaviour a person sees changing.

**Architecture:** Lint rules in `frontend/eslint.config.js`; tests next to the code they guard (pytest in `backend/tests/`, Vitest beside the module, Playwright in `e2e/`); one fixture change in `e2e/fixtures.ts`. No product code changes, except where F4's cause turns out to be in the code.

**Tech Stack:** ESLint 9 flat config, pytest, Vitest with jsdom, Playwright.

**Spec:** [intent.md](intent.md). Area files: `testing.md`, `interface.md`, `billing.md`, `accounting.md`.

## Global Constraints

- No test is skipped, removed or weakened, and no time limit (`testTimeout: 5_000`, `slowTestThreshold`, Playwright's 30 s) is raised.
- Every new test or guard is shown to fail before it passes: on the old code, or with its bug put back by hand (then put back as it was). Say which in the commit message.
- Every unit test under a second. No new dependency.
- Commit after each task, as AGENTS.md's hooks run them; `npm run check` once at the end, in one run.
- A REVIEW.md row this branch closes is marked **Fixed** with its commit, in Task 9.

## Review Focus

1. **A new lint rule refuses code it shouldn't.** `src/ui/DataTable.flush.test.tsx:17` calls `actual.useSearchParams()` inside a `vi.mock` on purpose; the namespace rule must not force a weaker test. Expect one `eslint-disable-next-line` with its reason there, and nothing else in `src/` flagged (`npm run lint` clean).
2. **The console check, made stricter, either lets a stray 403 through or fails a test that gets one on purpose.** Expect: the default allows 401, 404, 409, 422 on `/api/`; a 403, and Copilot's 429, 502, 503, only in the specs that opt in; and a probe (a 403 in a spec that didn't opt in) failing.
3. **The Tab walk on a page that never gives focus back to the page** (a focus trap) hangs or passes. Expect it to fail with the page's path once it passes its cap.
4. **The chart-of-accounts test passes on nothing.** If `journal.py` is reformatted so the parse finds no keys, the test must fail, not compare two empty lists.
5. **F4's fix hides the symptom.** Expect the cause named in STATUS with its measurements, coverage still over 80%, and the same test count before and after.

---

### Task 1: Three lint guards (intent 1, 2, 3)

**Files:**
- Modify: `frontend/eslint.config.js`
- Modify: `frontend/src/ui/DataTable.flush.test.tsx:16-17` (one disable comment)
- Probe (temporary, deleted before commit): `frontend/src/probe.tsx`

**Interfaces:** Produces the rules; nothing else depends on them.

- [ ] **Step 1: Write the probe** `frontend/src/probe.tsx` with each case the new rules must refuse:

```tsx
import * as R from "react-router";
import { pdf } from "@react-pdf/renderer";
import { pdfBlob } from "./billing/pdf/render";
export const A = (busy: boolean) => <button {...{ disabled: busy }}>x</button>;
export const B = () => R.useSearchParams();
export { pdf, pdfBlob };
```

- [ ] **Step 2: Run** `npx eslint src/probe.tsx` in `frontend/`. Expected: no error for any of the four (the gaps).
- [ ] **Step 3: Add the rules**:
  - `no-restricted-syntax`: `JSXSpreadAttribute > ObjectExpression > Property[key.name='disabled']`, with the existing `disabled` message; and `MemberExpression[property.name='useSearchParams']` with the existing address message.
  - `no-restricted-imports`: `@react-pdf/renderer` and the patterns `**/billing/pdf/render`, `**/billing/pdf/DocumentPdf`, `**/billing/pdf/fonts`, message "The PDF library loads only when a quote or invoice opens: import it through PdfPreview's `import()` (billing.md, Decisions)." ESLint doesn't check a dynamic `import()`, so `PdfPreview.tsx` passes.
  - Per-file overrides, since a flat config's later block replaces the whole rule: `src/ui/address.ts` keeps only the PDF restriction; `src/billing/pdf/{render.tsx,DocumentPdf.tsx,fonts.ts,render.test.tsx}` keep only the `react-router` one; `src/accounting/panel.test.tsx`'s `vi.mock("../billing/pdf/render")` is a string, not an import, so it needs nothing.
- [ ] **Step 4: Run** `npx eslint src/probe.tsx`. Expected: four errors, one per line 4, 5, 2 and 3. Delete the probe.
- [ ] **Step 5:** Add `// eslint-disable-next-line no-restricted-syntax -- the mock wraps the real hook to count its calls` above `DataTable.flush.test.tsx:17`. **Run** `npm run lint` from the root. Expected: pass.
- [ ] **Step 6: Commit** `test(lint): disabled in a spread, useSearchParams through a namespace, the PDF library outside billing/pdf`.

### Task 2: The chart of accounts matches the backend's (intent 4)

**Files:** Modify: `frontend/src/accounting/words.test.ts`

- [ ] **Step 1: Write** `it("lists the backend's chart of accounts, in its order")`: read `../../../backend/ordo/accounting/journal.py` with `readFileSync` (as `contrast.test.ts` reads files), take the block from `ACCOUNTS: tuple[str, ...] = (` to the next `)`, collect every `"..."` string in it, then `expect(keys.length).toBeGreaterThan(10)` and `expect(ACCOUNTS).toEqual(keys)`.
- [ ] **Step 2: Show it fails:** swap two keys in `words.ts`' `NAMED`, run `npx vitest run src/accounting/words.test.ts`. Expected: FAIL. Put them back. Expected: PASS.
- [ ] **Step 3: Commit** `test(accounting): the frontend's chart of accounts is the backend's`.

### Task 3: Four backend tests (intent 5, 6, 7, 8)

**Files:** Modify: `backend/tests/test_company_isolation.py`, `backend/tests/test_reads_one_moment.py`, `backend/tests/test_quotes.py`

- [ ] **Step 1: Two companies share a bill's supplier and number.** In `test_company_isolation.py`, `test_two_companies_can_each_have_the_same_supplier_s_bill(two)`: Ayşe posts `bodies(...)["/api/bills"]` (Lale's `K-1` from `Kaya İplik`) and gets 201; posting it again as Ayşe gets 422. Show it fails: drop the company filter from the bill's uniqueness check in `ordo/billing/bills.py`. Expected: the 201 becomes 422. Put it back.
- [ ] **Step 2: Writes are a 404 both ways.** Parametrize `test_a_write_to_another_company_s_record_is_404` over both directions, as `test_a_record_of_another_company_is_404_both_ways` is: Ayşe writing to Lale's ids, with bodies linking Ayşe's own records, leaves `company_rows(conn, 2)` as it was. Show it fails: remove the company condition from one record's update (e.g. the organization's `PUT`). Expected: FAIL for that route in Ayşe's direction. Put it back.
- [ ] **Step 3: The reads guard counts exactly and uses more than id 1.** In `test_reads_one_moment.py`: replace `> 20` with `== EXPECTED_GET_ROUTES`, a constant with today's count and a comment saying to change it when a route is added; and run `test_a_read_of_more_than_one_query_runs_in_db_read` for ids `1` and the seed's last id of each kind (from `GET` of the list), so `_url` takes the id. Show it fails: set the constant one lower. Expected: FAIL naming both counts.
- [ ] **Step 4: The $100 billion total.** In `test_quotes.py`, `test_a_total_of_100_billion_is_accepted_and_a_cent_more_is_not`: one line of quantity 1 at `10_000_000_000_000` cents saves (201); at `10_000_000_000_001` it's a 422 with `"The total can be at most $100 billion"`. Show it fails: change `>` to `>=` in `ordo/billing/documents.py:104`. Expected: the first case fails. Put it back.
- [ ] **Step 5: Run** `npm run test:backend`. Expected: PASS, coverage over 80%.
- [ ] **Step 6: Commit** `test(backend): shared supplier bills, writes both ways, every route counted, the $100 billion total`.

### Task 4: Copilot's tests (intent 9, 10, 11)

**Files:** Modify: `frontend/src/copilot/cards.test.tsx`, `frontend/src/copilot/conversation.test.tsx`, `frontend/src/ui/contrast.test.ts`

- [ ] **Step 1: The running card.** Extend `"while the change is saved, the buttons can't be pressed again"`: focus Confirm, press Enter and Space; focus Cancel, press both; neither callback is called; then `expect(document.activeElement).toBe(screen.getByRole("heading"))` after a running card's buttons are pressed by keyboard. Show it fails: drop the `aria-disabled` press guard in `ChangeCard.tsx`. Put it back.
- [ ] **Step 2: Stop while a change saves.** In `conversation.test.tsx`, `it("Stop while a change saves tells the model it may have been saved")`: Confirm a changing call whose API request doesn't resolve, Stop, then resolve it; the model is sent `"The person stopped the question while this change was being saved. Read the record to see whether it was saved."` for that call, and no second tool message. Show it fails: make the stopped-while-saving branch in `useConversation.ts` send the "before this ran" message. Put it back.
- [ ] **Step 3: Contrast on the card's tint.** In `contrast.test.ts`, `it("text on Copilot's change card reaches 4.5:1 in both modes")`: for `ink`, `inkMuted`, `seaGreenText`, `raspberryStrong` on `ceruleanTint`, each ≥ 4.5 in light and dark. If a pair fails, stop: per the intent it moves to the look branch; record it in STATUS and leave that pair out with a comment naming the branch.
- [ ] **Step 4: Run** `npx vitest run src/copilot src/ui/contrast.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `test(copilot): the running card by keyboard, Stop while saving, contrast on its tint`.

### Task 5: The PDF's Turkish letters and the first-paint theme (intent 12, 13)

**Files:** Create: `frontend/src/billing/pdf/fonts.test.ts`. Modify: `frontend/src/theme.test.ts`

- [ ] **Step 1: The fonts.** `fonts.test.ts`, `@vitest-environment node`, mocks `@react-pdf/renderer`'s `Font` (`register`, `registerHyphenationCallback` as `vi.fn()`) and the six `?url` imports; `it("falls back to Latin Extended for ğ, ş and İ")`: `FONT` is `["Instrument Sans", "Instrument Sans Ext"]`, and the second family is registered with three files whose names contain `latin-ext`, weights 400, 600 and 700. Show it fails: register the Latin files under the Ext family. Put it back.
- [ ] **Step 2: The first-paint script.** In `theme.test.ts`, `it("index.html's first-paint script picks the mode theme.ts does")`: read `../index.html`, take the first inline `<script>` body, and for each case run it with `new Function(body)()` and compare `document.documentElement.dataset.theme` to the mode from `readThemeChoice()` with the device setting: stored `dark`; stored `system` with the device dark; storage throwing and `window.name` holding `ordo.theme=dark`; nothing stored. Show it fails: change the script's regex to `ordo\.mode=`. Put it back.
- [ ] **Step 3: Run** `npx vitest run src/billing/pdf src/theme.test.ts`. Expected: PASS.
- [ ] **Step 4: Commit** `test: the PDF's Latin Extended fallback and index.html's first-paint theme`.

### Task 6: End-to-end: the console check, the Tab walk, one date (intent 14, 15, 17, and the e2e half of 16)

**Files:** Modify: `e2e/fixtures.ts`, `e2e/keyboard.spec.ts`, `e2e/light-unchanged.spec.ts:6`, the specs that opt in (found in Step 3)

**Interfaces:** Produces the fixture option `expectedApiErrors: number[]`, default `[]`, for statuses beyond 401, 404, 409, 422.

- [ ] **Step 1: The option.** Add `expectedApiErrors` beside `allowApiNetworkErrors`. A 403 on `/api/`, and 429, 502 or 503 on `/api/copilot/`, count as handled only when listed in it.
- [ ] **Step 2: Run** `npm run test:e2e`. Expected: the specs that get a 403 or a Copilot error on purpose fail, each naming its URL.
- [ ] **Step 3:** In each such spec or `describe`, `test.use({ expectedApiErrors: [...] })` with only the statuses it gets, and a comment saying why. **Run** those files. Expected: PASS.
- [ ] **Step 4: Show it fails:** in one spec that didn't opt in, `page.route` an `/api/deals` GET to a 403 once. Expected: FAIL with the console line. Remove the probe.
- [ ] **Step 5: The Tab walk.** In `keyboard.spec.ts`, replace `for (let i = 0; i < 25; i++)` with a walk until focus reaches `BODY` or "Skip to content" again, with a cap of 200 stops; past the cap, `expect.fail` with the path. Show it fails: with the cap at 3, a long page fails on the cap. Put it back.
- [ ] **Step 6: The repeated regexes.** Each regex in three or more specs moves to `fixtures.ts` as a named export, and the specs import it. Leave a regex in one or two specs where it is.
- [ ] **Step 7:** `light-unchanged.spec.ts:6`: "(21 Dec 2026)" becomes "(22 Dec 2026)".
- [ ] **Step 8: Run** `npm run test:e2e`. Expected: PASS, same test count as before.
- [ ] **Step 9: Commit** `test(e2e): 403 and Copilot errors only where expected, the Tab walk to the end, shared regexes`.

### Task 7: The backend's shared helpers and one frontend query (the rest of intent 16)

**Files:** Create or modify: `backend/tests/conftest.py` or a `backend/tests/books.py` helper module (follow where shared helpers already live). Modify: `backend/tests/test_books_checks.py:169-190`, `backend/tests/test_journal.py:450`, `frontend/src/accounting/pages.test.tsx:95`

- [ ] **Step 1:** Move `first(client, path, *statuses) -> dict` and `another_category(category) -> str` to one place, imported by both files. Same bodies.
- [ ] **Step 2:** `pages.test.tsx:95`: find the current section with `within(sections).getByRole("link", { current: "page" })` instead of `querySelector`.
- [ ] **Step 3: Run** `npm run test:backend` and `npx vitest run src/accounting/pages.test.tsx`. Expected: PASS, same counts.
- [ ] **Step 4: Commit** `test: one copy of the books' test helpers, a role query in pages.test`.

### Task 8: The frontend suite under load (intent 18, F4)

Use superpowers:systematic-debugging. No limit raised; no test changed to pass.

- [ ] **Step 1: Reproduce.** Run `npm run test:frontend` three times while `npm run test:backend` runs beside it, as in a full check's load; record each failing file and its time, then each such file alone (`npx vitest run <file>`). Expected: the 29 Dec pattern (`CopilotPanel`, `ImportPage` at about twice their time alone), or none.
- [ ] **Step 2: Find the cause** with Vitest's `--reporter=verbose` times: which tests in those files are near 5 s alone, and what they wait on (real timers, `findBy` default waits, a whole app rendered per test, workers loading jsdom).
- [ ] **Step 3: Fix the cause** where the evidence points: e.g. fake timers for a wait, a lighter render, or the worker count, with the measurements before and after. If no run in Step 1 reproduces it, record that with the runs and close F4 as not reproduced.
- [ ] **Step 4: Run** `npm run test:frontend` three times. Expected: PASS each time, same test count, coverage over 80%.
- [ ] **Step 5: Commit** `fix(test): <the cause, in a few words>` (or no commit if not reproduced; Task 9 records it).

### Task 9: The spec, REVIEW.md and STATUS, and the full check

**Files:** Modify: `docs/specs/testing.md`, `docs/specs/interface.md:179,186`, `docs/specs/billing.md:189`, `docs/specs/accounting.md:9`, `docs/REVIEW.md`, `docs/STATUS.md`

- [ ] **Step 1: Spec.** `interface.md`: the `disabled` rule also refuses an object literal spread; the address rule also refuses `R.useSearchParams`. `billing.md` Decisions: only `billing/pdf/` imports the library, by lint. `accounting.md`: a test keeps `words.ts`' list equal to `journal.py`'s. `testing.md`: the lint rules, the console check's `expectedApiErrors`, the Tab walk to the end, the new unit tests, and F4's outcome.
- [ ] **Step 2: REVIEW.md.** Mark each closed row **Fixed** with its commit: busy controls' M1, M3; companies' M2, M3, M4; address M4; Journal M5, M7; reads M2, M3; books M3, M8 (test half; the code half to the Accounting branch); Copilot M5, M7 (test half), M9; billing M2, M3, M10; dark mode D3; F4. Mark multi-user M3 and address M3 **Skipped** with the person's choice (30 Dec 2026).
- [ ] **Step 3: Run** `npm run check` from the root. Expected: pass in one run; note the counts and coverage.
- [ ] **Step 4: STATUS.md.** An entry at the top: branch, intent, what each task closed, F4's cause, and the check's counts.
- [ ] **Step 5: Commit** `docs: the open Minor findings' tests and guards in the spec, REVIEW and STATUS`.
