# Turkish Interface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen of Ordo can be used in Turkish or in English. The salesperson picks the language, and Ordo remembers the choice.

**Architecture:** Each piece of English text the interface shows becomes the key to its Turkish translation. The text goes through `t()` from i18next, and `frontend/src/locales/tr.json` holds the Turkish. Because the English text is the key, English stays exactly as it is today and the backend doesn't change. The server's English messages go through `t()` in the frontend too. Dates, money and percentages are formatted for the chosen language with `Intl`. Ordo picks the language once, when the page loads. Changing it saves the choice and reloads the page, so no screen can keep showing the old language.

**Tech Stack:** i18next 27 (new). This plan doesn't need react-i18next: the language never changes while a page is open, so components import `t` directly. Everything else stays as in [TECH_STACK.md](../../TECH_STACK.md).

**Spec:** [spec.md](../../spec.md). Its Wording section is extended by Task 1 below. [STATUS.md](../../STATUS.md) records why the work exists: Chrome's own translation crashed the page, and Ordo now blocks it.

## Decisions (please confirm or change before building)

| # | Decision | Why |
| --- | --- | --- |
| D1 | **First visit:** Ordo opens in Turkish if the browser's first language is Turkish, and in English otherwise. A **Language / Dil** switch in the sidebar changes it. The choice is remembered in this browser. | No setup needed for you, and the existing end-to-end tests run in an English browser, so they stay as they are. |
| D2 | **The sample data stays in English** (company names, deal names, notes). | It's data, not interface. A second, Turkish sample set would double the seed and its tests. Anything you type is kept exactly as you type it. |
| D3 | **Money stays in US dollars**, written the Turkish way: `$12.500`, and `$1,2 Mn` / `$80 B` on chart axes. | The amounts are dollars, so only the way they're written changes. |
| D4 | **English text doesn't change at all.** | All 300 existing tests check English text. If they pass unchanged, English hasn't drifted. |

### Glossary (Turkish words used everywhere)

| English | Turkish | English | Turkish |
| --- | --- | --- | --- |
| Dashboard | Panel | Pipeline | Satış hattı |
| Deal / Deals | Fırsat / Fırsatlar | Contact / Contacts | Kişi / Kişiler |
| Organization / Organizations | Kuruluş / Kuruluşlar | Activity / Timeline | Etkinlik / Zaman çizelgesi |
| Follow-up | Takip | Log activity | Etkinlik ekle |
| New / Qualified / Proposal | Yeni / Nitelikli / Teklif | Negotiation / Won / Lost | Pazarlık / Kazanıldı / Kaybedildi |
| Lead / Customer (contact status) | Aday / Müşteri | Note / Call / Email | Not / Arama / E-posta |
| Revenue won | Kazanılan gelir | Expected revenue | Beklenen gelir |
| Win rate | Kazanma oranı | Open pipeline | Açık fırsatlar |
| Late / Overdue / Due today | Gecikmiş / Gecikti / Bugün | Save / Cancel / Delete / Edit | Kaydet / Vazgeç / Sil / Düzenle |
| Discard changes? | Değişiklikler silinsin mi? | Something went wrong on this page. | Bu sayfada bir sorun oluştu. |

## Global Constraints

- **English:** every piece of English text stays exactly as it is now. The existing tests run unchanged and pass.
- **Turkish tone:** plain business Turkish, as in the brand. Short labels. Instructions use the polite form ("Bir ad girin"). No exclamation marks. Use the glossary terms.
- **Whole sentences:** a sentence is never built from translated pieces. Each sentence is one key with `{{placeholders}}`, such as `"No {{noun}} match"` → separate keys per noun.
- **Suffixes:** no Turkish suffix directly after a placeholder (not `{{name}}'i`). Rephrase with a colon instead, for example `Silinsin mi: {{name}}`.
- **Counts:** text with a number starts with `{{count}}` and has `_one` and `_other` forms in both `en.json` and `tr.json`.
- **Money:** rounding stays as it is (whole dollars, halves up) and happens before formatting. Money always shows `$`.
- **Translation lock:** the page keeps `translate="no"`, and `<html lang>` matches the chosen language.
- **Offline:** the catalogs are bundled JSON. Nothing loads over the network.
- **Tests:** never touch `data/ordo.db`.
- **Code layout:** new code is one `src/i18n.ts` and two catalogs in `src/locales/`. No helper layers, and code stays grouped by business area.

## Review Focus

1. **Searching with Turkish letters:** "istanbul" finds "İstanbul Lojistik", and "ISIK" finds "Işık". Test in Task 3.
2. **Sorting Turkish names:** names starting with Ç, Ö, Ş, Ü or İ sit in alphabetical order, not after Z. Test in Task 3.
3. **A server error in a Turkish screen:** a duplicate name (409) or a missing record (404) arrives in English and is shown in Turkish. Tests in Task 4 and Task 7.
4. **Stored stage-change text:** "Moved from New to Qualified" is saved in English in the database, and is shown in Turkish from `from_stage` and `to_stage`. Test in Task 5.
5. **Bad or blocked language setting:** an unknown value in storage, or storage that throws, falls back to the browser language without crashing. Test in Task 1.

---

### Task 1: Language choice, catalogs and the coverage guard

**Files:**
- Create: `frontend/src/i18n.ts`, `frontend/src/locales/en.json` (count forms only), `frontend/src/locales/tr.json`, `frontend/src/i18n.test.ts`
- Modify: `frontend/package.json` (add `i18next`), `frontend/src/main.tsx` (import `./i18n` first, set `document.documentElement.lang`), `frontend/src/ui/AppLayout.tsx` (switch at the bottom of the sidebar), `docs/spec.md` (Wording: languages, glossary link to this plan), `docs/TECH_STACK.md` (i18next row)
- Test: `frontend/src/i18n.test.ts`, `e2e/turkish.spec.ts` (created here, grows in Task 7)

**Interfaces:**
- Produces:
  - `LANGS = ["en", "tr"] as const`
  - `type Lang = "en" | "tr"`
  - `pickLanguage(stored: string | null, browser: readonly string[]): Lang`
  - `lang: Lang`, fixed at load
  - `setLanguage(next: Lang): void`, which saves to `localStorage["ordo.lang"]` inside try/catch and then calls `location.reload()`
  - `t`: i18next's `t`, set up with `keySeparator: false`, `nsSeparator: false`, `fallbackLng: "en"`, `interpolation.escapeValue: false`
- The guard: `NOT_YET: string[]`, the files still to convert, in `i18n.test.ts`

- [ ] **Step 1: Write the failing tests.** In `i18n.test.ts`:
  ```ts
  it("picks the stored language, then the browser's, then English", () => {
    expect(pickLanguage("tr", ["en-US"])).toBe("tr");
    expect(pickLanguage(null, ["tr-TR", "en"])).toBe("tr");
    expect(pickLanguage("de", ["de-DE"])).toBe("en");
    expect(pickLanguage(null, [])).toBe("en");
  });
  it("has Turkish for every key the code asks for")            // scans src for t("…") literals; each key, or its _one/_other forms when it starts with {{count}}, is in tr.json
  it("has no Turkish entries the code no longer uses")          // every tr.json key is found by the scan or in shared/cases.json (Task 4)
  it("leaves no English outside t() in converted files")        // TypeScript AST over src/**/*.tsx not in NOT_YET: JSXText with a letter fails; a string literal in aria-label, placeholder, title, label, message, description, sub, summary, deletedMessage fails. "Ordo" is allowed.
  ```
  `NOT_YET` starts as every non-test `.tsx` file under `src/`.
  In `e2e/turkish.spec.ts`, with `test.use({ locale: "tr-TR" })`:
  - the sidebar switch shows "Türkçe" as chosen;
  - `html[lang="tr"]`;
  - after choosing English and reloading, `html[lang="en"]` and the "Dashboard" heading.
- [ ] **Step 2: Run them and see them fail.** Run `npm run test:frontend -- i18n` and `npx playwright test -c e2e/playwright.config.ts turkish`. Expected: FAIL, because `./i18n` doesn't exist.
- [ ] **Step 3: Implement `i18n.ts` and the sidebar switch.** The switch is a labelled `Segmented` with "English" and "Türkçe", which are never translated. A storage read that throws counts as `null`. Convert `AppLayout.tsx`: nav labels, skip link and the switch label, then remove it from `NOT_YET`.
- [ ] **Step 4: Run the tests and see them pass.** Same commands, plus `npm test`. Expected: all pass, and the English e2e tests are unchanged.
- [ ] **Step 5: Commit.** Message: "Add the language choice and the Turkish catalog".

### Task 2: Turkish dates, money and percentages

**Files:**
- Modify: `frontend/src/format.ts`, `shared/cases.json` (new `display_tr` list), `frontend/src/crm/cases.test.ts`
- Test: `frontend/src/crm/cases.test.ts`, `frontend/src/format.test.ts`

**Interfaces:**
- Consumes: `lang`, `Lang` and `t` from Task 1.
- Produces: the same names as today, each with a last parameter `l: Lang = lang`:
  - `money`, `moneyShort`, `dateLabel`, `shortDay`, `longDate`, `monthLabel`
  - new: `monthYear(ym: string, l?: Lang): string`, which replaces `fullMonth` in `charts.tsx` and `FULL_MONTH` in `DashboardPage.tsx`
  - new: `percent(n: number, l?: Lang): string`
  - `ago` and `lateLabel` return translated text through `t` with count keys.

- [ ] **Step 1: Write the failing tests.** Add `display_tr` to `cases.json`, and have `cases.test.ts` check each case through the matching function with `l = "tr"`. The values below are Node's `Intl` output with `tr-TR`. If a later Node or Chrome changes them, update them here with a note.

  | Input | Turkish text |
  | --- | --- |
  | `money(1250000)` | `"$12.500"` |
  | `money(30150)` | `"$302"` |
  | `money(191260000)` | `"$1.912.600"` |
  | `moneyShort(120000000)` | `"$1,2 Mn"` |
  | `moneyShort(8000000)` | `"$80 B"` |
  | `dateLabel("2026-11-18")` | `"18 Kas 2026"` |
  | `shortDay("2026-11-20")` | `"20 Kas Cum"` |
  | `longDate("2026-11-18")` | `"18 Kasım 2026 Çarşamba"` |
  | `monthYear("2026-11")` | `"Kasım 2026"` |
  | `percent(69)` | `"%69"` |

  In `format.test.ts`, with `today` set to `2026-11-18`:
  - `ago` in Turkish gives "Az önce", "5 dk önce", "Dün" and "3 gün önce";
  - `lateLabel("2026-11-06")` gives "12 gün gecikti".

  Every existing English display case still passes unchanged.
- [ ] **Step 2: Run them and see them fail.** Run `npm run test:frontend -- cases format`. Expected: the Turkish cases FAIL.
- [ ] **Step 3: Implement.**
  - **English:** keep the current hand-written English output, which is byte-identical and already tested.
  - **Turkish:** use `Intl.NumberFormat("tr-TR", { style: "currency", currency: "USD", maximumFractionDigits: 0 })` on the whole dollars after the existing half-up rounding. Use `notation: "compact"` for `moneyShort`, and `Intl.DateTimeFormat("tr-TR", …)` for dates.
  - **Keys:** add the new `ago`/`lateLabel` keys to `en.json` and `tr.json`.
- [ ] **Step 4: Run them and see them pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** Message: "Format dates, money and percentages in Turkish".

### Task 3: Search and sort that understand Turkish letters

**Files:**
- Modify: `frontend/src/format.ts` (add `fold`), `frontend/src/ui/DataTable.tsx`
- Test: `frontend/src/format.test.ts`, `frontend/src/ui/DataTable.test.tsx`

**Interfaces:**
- Produces:
  - `fold(s: string): string`: `s.toLocaleLowerCase("tr")` with `ı` then turned into `i`, so I, İ, ı and i all match;
  - `DataTable` uses `fold` in its own `globalFilterFn`, and `Intl.Collator(lang)` for text columns that use `sortingFn: "text"`.

- [ ] **Step 1: Write the failing tests.**
  ```ts
  expect(fold("İstanbul")).toBe("istanbul"); expect(fold("IŞIK")).toBe("işik"); expect(fold("Invoice")).toBe("invoice");
  it("search finds Turkish capitals")   // rows include "İstanbul Lojistik"; typing "istanbul" leaves that one row
  it("sorts Turkish names in alphabet order") // ["Zeta", "Çelik", "Avcı", "Öztürk"] ascending → ["Avcı", "Çelik", "Öztürk", "Zeta"]
  ```
- [ ] **Step 2: Run them and see them fail.** Run `npm run test:frontend -- format DataTable`. Expected: FAIL.
- [ ] **Step 3: Implement** `fold`, the filter function and the collator sort.
- [ ] **Step 4: Run them and see them pass.** Then run `npm run test:e2e`. Expected: PASS, with English sorting unchanged for the sample data.
- [ ] **Step 5: Commit.** Message: "Search and sort with Turkish letters".

### Task 4: Shared pieces and every error message

**Files:**
- Modify:
  - `frontend/src/ui/`: `states.tsx`, `FormDialog.tsx`, `ConfirmDelete.tsx`, `DataTable.tsx`, `fields.tsx`, `badges.tsx`
  - `frontend/src/api.ts`
  - `shared/cases.json`: new `server_messages` list
  - `backend/tests/test_errors.py`
- Test: `frontend/src/ui/*.test.tsx`, `frontend/src/i18n.test.ts`, `backend/tests/test_errors.py`

**Interfaces:**
- Consumes: `t` from Task 1.
- Produces:
  - `errorMessage(err)` returns Turkish when the language is Turkish.
  - `Field` shows `t(error.message)`, so both Zod messages and server messages are translated where they are shown. The schemas stay in English.
  - `DataTable`'s `noun` becomes `noun: "deals" | "contacts" | "organizations"`, with one whole-sentence key per noun ("Search deals", "No deals yet.", "No deals match \"{{q}}\".", "No deals match this filter.").
  - `count()` in `ConfirmDelete.tsx` is replaced by `{{count}}` keys.

- [ ] **Step 1: Write the failing tests.**
  - **`server_messages` in `cases.json`:**
    - the `not_found` text for deal, contact, organization and activity;
    - `CHECK_FIELDS`;
    - the read-only message;
    - `NAME_TAKEN` and `EMAIL_TAKEN`.
  - **`test_errors.py`:** `test_server_messages_match_shared_cases`, which asserts each backend constant, and `not_found(what)`, equals its `cases.json` entry. This catches drift.
  - **`i18n.test.ts`:** `it("has Turkish for every message the server and the forms can send")` covers `rules[*].message` and `server_messages`.
  - **`FormDialog.test.tsx`, with the language set to `tr`:**
    - a 409 with `{name: "An organization with this name already exists"}` shows its Turkish text under the Name field;
    - three invalid fields show "3 alanın düzeltilmesi gerekiyor.";
    - one shows "1 alanın düzeltilmesi gerekiyor.".
- [ ] **Step 2: Run them and see them fail.** Run `npm run test:frontend` and `npm run test:backend`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Translate the files listed above and add their keys to `tr.json`.
  - Remove each converted file from `NOT_YET`.
  - Update `DataTable` callers to the narrowed `noun` type.
- [ ] **Step 4: Run them and see them pass.** Run `npm test`. Expected: all pass, and English is unchanged.
- [ ] **Step 5: Commit.** Message: "Translate the shared pieces and every error message".

### Task 5: Organizations, contacts, deals and activities

**Files:**
- Modify: every `.tsx` and `api.ts` under `frontend/src/crm/organizations/`, `contacts/`, `deals/` and `activities/`. This includes `dealDeleteText`, `contactDeleteText`, `KIND_LABEL` and the stage and status names.
- Test: create `frontend/src/crm/activities/Timeline.test.tsx` and `frontend/src/crm/deals/api.test.ts`. The existing component tests keep passing.

**Interfaces:**
- Consumes: `t`, the format functions (Task 2) and the shared pieces (Task 4).
- Produces:
  - stage names shown as `t(stage.name)` from the English names `/api/stages` returns;
  - stage-change rows rendered as `t("Moved from {{from}} to {{to}}", { from: t(stageName[from_stage]), to: t(stageName[to_stage]) })` instead of the stored description. The Turkish is "{{from}} aşamasından {{to}} aşamasına taşındı".

- [ ] **Step 1: Write the failing tests.** In `Timeline.test.tsx`, with the language set to `tr`:
  - an activity `{kind: "stage_change", description: "Moved from New to Qualified", from_stage: "new", to_stage: "qualified"}` shows "Yeni aşamasından Nitelikli aşamasına taşındı";
  - the follow-up box's label is `"…" tamamlandı olarak işaretle`.

  In `deals/api.test.ts`, `dealDeleteText` in Turkish has no `{{` left over, and uses the count forms for 1 and 3 activities.
- [ ] **Step 2: Run them and see them fail.** Run `npm run test:frontend`. Expected: FAIL.
- [ ] **Step 3: Implement.** Convert the files, add their keys to `tr.json`, and remove them from `NOT_YET`.
- [ ] **Step 4: Run them and see them pass.** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: "Translate the record screens".

### Task 6: Pipeline and dashboard

**Files:**
- Modify: `frontend/src/crm/pipeline/PipelinePage.tsx` (labels and the screen-reader announcements), `frontend/src/crm/dashboard/` (`DashboardPage.tsx`, `charts.tsx` including the text alternatives, and `api.ts` `PERIODS`)
- Test: `frontend/src/crm/dashboard/charts.test.tsx`, `e2e/turkish.spec.ts` (pipeline announcement)

**Interfaces:**
- Consumes: `monthYear`, `moneyShort` and `percent` (Task 2), and `t`.

- [ ] **Step 1: Write the failing tests.** In `charts.test.tsx`, with the language set to `tr`:
  - the revenue chart's summary is "Haziran 2026 ile Kasım 2026 arasında aylık kazanılan gelir; en yüksek Ekim 2026'da: $314.400.";
  - the funnel row shows "%50";
  - a funnel stage with 1 deal reads "1 fırsat".

  In `e2e/turkish.spec.ts`, `"a card picked up with the keyboard is announced in Turkish"`: Tab to a card and press Space. The live region's text starts with "Taşınıyor:". Press Escape.
- [ ] **Step 2: Run them and see them fail.** Run `npm run test:frontend -- charts` and `npx playwright test -c e2e/playwright.config.ts turkish`. Expected: FAIL.
- [ ] **Step 3: Implement.** Convert the files, add their keys, and empty `NOT_YET`. Add `it("has every file converted", () => expect(NOT_YET).toEqual([]))`.
- [ ] **Step 4: Run them and see them pass.** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: "Translate the pipeline and the dashboard".

### Task 7: Turkish walk-through, end to end

**Files:**
- Modify: `e2e/turkish.spec.ts`, `docs/STATUS.md`
- Test: `e2e/turkish.spec.ts`

- [ ] **Step 1: Write the tests.** All of them run with `test.use({ locale: "tr-TR" })`. The console fixture stays on, so any React error fails the test.
  - `"every screen opens in Turkish"`: Panel, Satış hattı, Fırsatlar, Kişiler and Kuruluşlar each show their Turkish heading. No visible text matches any English key in `tr.json` that is two words or longer. Nothing scrolls sideways at 1280px.
  - `"the follow-up from Recent activity can be ticked and unticked"`:
    - open Panel, then a recent item's contact, then tick the follow-up;
    - the chip reads "Tamamlandı · …" and the page doesn't crash;
    - untick it.

    This is the path that failed on 18 Nov 2026.
  - `"a duplicate organization name is refused in Turkish"`: the 409 message shows in Turkish under Ad.
  - `"a new deal in Turkish shows Turkish money and dates"`: create a deal with value `12500` and close date `2026-12-15`. The table row shows "$12.500" and "15 Ara 2026".
  - `"search finds İstanbul with a plain i"`: create organization "İstanbul Lojistik", search "istanbul", one row.
- [ ] **Step 2: Run them.** Run `npx playwright test -c e2e/playwright.config.ts turkish`. Fix any screen that fails. Then run `npm test`. Expected: everything passes, and the English test count is unchanged.
- [ ] **Step 3: Check it by hand.** In Chrome, use Ordo in Turkish as a salesperson would. Record the date and the findings in `STATUS.md`, and move "Turkish interface" from Next to Done.
- [ ] **Step 4: Commit.** Message: "Prove the Turkish interface end to end".

## Risks

- **`Intl` output can change** between Node and Chrome versions, for example in compact forms. The `display_tr` cases pin today's output, and a change shows up as a failing test, not as a silent difference.
- **Missed English text:** the AST guard catches JSX text and text props. Text built in plain `.ts` files (like `dealDeleteText`) is caught only by its own tests and by the Turkish e2e check for leftover English.
- **Long Turkish words** can be wider than the English ones ("Kazanma oranı", "Açık fırsatlar"). The e2e "every screen" test checks there is no horizontal overflow at 1280px, which is the same check the English screens have.
