// The Accounting pages end to end: the sidebar item, the four links with the keyboard, and their words
// in English and Turkish, in light and dark mode. The console fixture fails any test on a console error.
import type { Page } from "@playwright/test";
import { API, authHeaders, expect, reseed, test, TODAY } from "./fixtures";

test.beforeAll(() => reseed());

// What each page says: its own line under the heading (Profit and loss, see profit-loss.spec.ts, the
// Balance sheet, walked below, and Aged balances, see aged-balances.spec.ts) or count (the Journal, see
// journal.spec.ts).
const PAGES = [
  { path: "/accounting/profit-and-loss", en: "Profit and loss", tr: "Kâr ve zarar", soonEn: /^Revenue counts when an invoice is sent/, soonTr: /^Gelir fatura gönderildiğinde/ },
  { path: "/accounting/balance-sheet", en: "Balance sheet", tr: "Bilanço", soonEn: /^What the business owns and owes at the end of a day/, soonTr: /^İşletmenin bir günün sonunda/ },
  { path: "/accounting/journal", en: "Journal", tr: "Yevmiye defteri", soonEn: /^Showing \d+ of \d+$/, soonTr: /^\d+ kaydın \d+ tanesi gösteriliyor$/ },
  { path: "/accounting/aged-balances", en: "Aged balances", tr: "Yaşlandırılmış bakiyeler", soonEn: /^What customers owe us and what we owe suppliers, by how long/, soonTr: /^Müşterilerin bize ve bizim tedarikçilere olan borcu, her/ },
];

const focusedText = (page: Page) => page.evaluate(() => (document.activeElement?.textContent ?? "").trim());

test("Accounting in the sidebar opens Profit and loss", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("link", { name: "Accounting" }).click();
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await expect(page.getByRole("heading", { level: 1, name: "Profit and loss" })).toBeFocused();
  await expect(sections.getByRole("link", { name: "Accounting" })).toHaveAttribute("aria-current", "page");
});

test("/accounting alone lands on Profit and loss", async ({ page }) => {
  await page.goto("/accounting");
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await expect(page.getByRole("heading", { level: 1, name: "Profit and loss" })).toBeVisible();
});

test("Tab reaches each of the four links and Enter opens it, with the focus on its heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Accounting" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profit and loss" })).toBeFocused();

  const reports = page.getByRole("navigation", { name: "Accounting" });
  await expect(reports.getByRole("link")).toHaveText(PAGES.map((p) => p.en));
  // The four links in turn, and back to the first: every one is reached with Tab and opened with Enter.
  for (const next of [...PAGES.slice(1), PAGES[0]]) {
    for (let i = 0; i < 6 && (await focusedText(page)) !== next.en; i++) await page.keyboard.press("Tab");
    expect(await focusedText(page), `Tab reached ${next.en}`).toBe(next.en);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${next.path}$`));
    await expect(page.getByRole("heading", { level: 1, name: next.en })).toBeFocused();
    await expect(reports.getByRole("link", { name: next.en })).toHaveAttribute("aria-current", "page");
  }
});

for (const mode of ["light", "dark"])
  test.describe(`${mode} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((m) => localStorage.setItem("ordo.theme", m), mode);
    });

    test(`each page shows its words (${mode} mode, English)`, async ({ page }) => {
      for (const p of PAGES) {
        await page.goto(p.path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        await expect(page.getByRole("heading", { level: 1, name: p.en })).toBeVisible();
        await expect(page.getByRole("navigation", { name: "Accounting" }).getByRole("link", { name: p.en })).toHaveAttribute("aria-current", "page");
        await expect(page.getByText(p.soonEn)).toBeVisible();
      }
    });

    test.describe("in Turkish", () => {
      test.use({ locale: "tr-TR" });

      test(`each page shows its Turkish words (${mode} mode)`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        for (const p of PAGES) {
          await page.goto(p.path);
          await expect(page.locator("html")).toHaveAttribute("lang", "tr");
          await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
          await expect(page.getByRole("heading", { level: 1, name: p.tr })).toBeVisible();
          const reports = page.getByRole("navigation", { name: "Muhasebe" });
          await expect(reports.getByRole("link")).toHaveText(PAGES.map((x) => x.tr));
          await expect(reports.getByRole("link", { name: p.tr })).toHaveAttribute("aria-current", "page");
          await expect(page.getByRole("navigation", { name: "Bölümler" }).getByRole("link", { name: "Muhasebe" })).toBeVisible();
          await expect(page.getByText(p.soonTr)).toBeVisible();
          // The long Turkish names still fit: the row stays inside the panel and the page.
          const fits = await page.evaluate(() => {
            const row = document.querySelector('nav[aria-label="Muhasebe"]')!.getBoundingClientRect();
            const main = document.querySelector("main")!.getBoundingClientRect();
            return { rowRight: row.right, mainRight: main.right, tall: row.height, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
          });
          expect(fits.rowRight, `the four links end inside the page on ${p.path}`).toBeLessThanOrEqual(fits.mainRight);
          expect(fits.overflow, `sideways scroll on ${p.path}`).toBeLessThanOrEqual(0);
        }
      });
    });
  });

type Day = { day: string; cash_cents: number; receivable_cents: number; payable_cents: number; profit_cents: number };

/** What `money()` shows for an amount in cents: whole dollars, half a dollar rounding up. */
function usd(cents: number): string {
  const d = Math.floor((cents + 50) / 100);
  return `${d < 0 ? "-" : ""}$${Math.abs(d).toLocaleString("en-US")}`;
}

/** A column's figure, found by its row's name in the column's table. */
const figure = (page: Page, column: string, name: string) =>
  page.getByRole("table", { name: column }).locator("tr", { has: page.getByRole("rowheader", { name, exact: true }) }).locator("td");

const OWNS = "What the business owns";
const OWES = "What it owes, and the owner's share";

test("the Balance sheet: each stop with the keyboard, its figures the route's, both sides equal, and its links", async ({ page, request }) => {
  const answer = await request.get(`${API}/accounting/balance-sheet`, { headers: authHeaders() });
  const { days } = (await answer.json()) as { days: Day[] };
  expect(days).toHaveLength(12);
  expect(days.at(-1)!.day).toBe(TODAY);

  await page.goto("/accounting/balance-sheet");
  await expect(page.getByRole("heading", { level: 1, name: "Balance sheet" })).toBeVisible();
  const slider = page.getByRole("slider", { name: "Day" });
  await expect(slider).toHaveAttribute("aria-valuetext", /^Today, /);
  await expect(page.getByText("Both sides are equal.")).toBeVisible();
  await expect(page.locator(".recharts-surface")).toBeVisible();

  await slider.focus();
  await page.keyboard.press("Home");
  for (const [i, d] of days.entries()) {
    if (i > 0) await page.keyboard.press("ArrowRight");
    const last = i === days.length - 1;
    await expect(page).toHaveURL(last ? /\/accounting\/balance-sheet$/ : new RegExp(`at=${d.day.slice(0, 7)}$`));
    await expect(figure(page, OWNS, "Cash"), `Cash on ${d.day}`).toHaveText(usd(d.cash_cents));
    await expect(figure(page, OWNS, "Receivable"), `Receivable on ${d.day}`).toHaveText(usd(d.receivable_cents));
    await expect(figure(page, OWES, "Payable"), `Payable on ${d.day}`).toHaveText(usd(d.payable_cents));
    await expect(figure(page, OWES, "Profit to date"), `Profit to date on ${d.day}`).toHaveText(usd(d.profit_cents));
    await expect(page.getByText("Both sides are equal."), `both sides equal on ${d.day}`).toBeVisible();
  }
  // A stop below zero moves its part across: the sample data's Cash is overdrawn early in the year.
  await page.keyboard.press("Home");
  if (days[0].cash_cents < 0) await expect(page.getByText("Overdrawn cash").first()).toBeVisible();

  // Each figure opens its entries up to the day; Profit to date on Revenue and expenses.
  await page.keyboard.press("End");
  await figure(page, OWNS, "Cash").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/accounting/journal\\?account=cash&to=${TODAY}$`));
  await expect(page.getByLabel("Account", { exact: true })).toHaveValue("cash");
  await page.goBack();
  await figure(page, OWES, "Profit to date").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/accounting/journal\\?account=revenue_and_expenses&to=${TODAY}$`));
  await expect(page.getByLabel("Account", { exact: true })).toHaveValue("revenue_and_expenses");
});
