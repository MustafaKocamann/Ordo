// The Accounting pages end to end: the sidebar item, the four links with the keyboard, and their words
// in English and Turkish, in light and dark mode. The console fixture fails any test on a console error.
import type { Page } from "@playwright/test";
import { expect, reseed, test } from "./fixtures";

test.beforeAll(() => reseed());

// What each page says: its coming-soon line, or for the built ones their own line (Profit and loss, see
// profit-loss.spec.ts) or count (the Journal, see journal.spec.ts).
const PAGES = [
  { path: "/accounting/profit-and-loss", en: "Profit and loss", tr: "Kâr ve zarar", soonEn: /^Revenue counts when an invoice is sent/, soonTr: /^Gelir fatura gönderildiğinde/ },
  { path: "/accounting/balance-sheet", en: "Balance sheet", tr: "Bilanço", soonEn: /^Coming soon: what the business owns/, soonTr: /^Yakında: işletmenin seçtiğiniz/ },
  { path: "/accounting/journal", en: "Journal", tr: "Yevmiye defteri", soonEn: /^Showing \d+ of \d+$/, soonTr: /^\d+ kaydın \d+ tanesi gösteriliyor$/ },
  { path: "/accounting/aged-balances", en: "Aged balances", tr: "Yaşlandırılmış bakiyeler", soonEn: /^Coming soon: what customers owe/, soonTr: /^Yakında: müşterilerin/ },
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
