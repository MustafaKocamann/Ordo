// The Journal, a ledger and the Accounting panel end to end, on the sample data's 141 entries. The tests
// run in order on one reseed: those that add entries come last. The console fixture fails any test
// on a console error.
import { apiPost, expect, reseed, test } from "./fixtures";

test.beforeAll(() => reseed());

const entries = (page: import("@playwright/test").Page) => page.getByRole("article");

test("Accounting, Journal lists the sample data's entries, newest first", async ({ page }) => {
  await page.goto("/accounting");
  await page.getByRole("navigation", { name: "Accounting" }).getByRole("link", { name: "Journal" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeFocused();
  await expect(page.getByText("Showing 50 of 141")).toBeVisible();
  await expect(entries(page)).toHaveCount(50);
  await expect(entries(page).nth(0)).toHaveAccessibleName("Bill Brightwork Equipment Hire BEH-7781 added");
  await expect(entries(page).nth(4)).toHaveAccessibleName("Invoice INV-0007 issued");
  await expect(page.getByRole("button", { name: "Show more" })).toBeVisible();
});

test("choosing Cash keeps the entries with a line on it", async ({ page }) => {
  await page.goto("/accounting/journal");
  await expect(page.getByText("Showing 50 of 141")).toBeVisible();
  await page.getByLabel("Account", { exact: true }).selectOption({ label: "Cash" });
  await expect(page.getByText("Showing 50 of 62")).toBeVisible();
  await expect(page).toHaveURL(/\?account=cash$/);
  for (const entry of await entries(page).all()) await expect(entry.getByRole("link", { name: "Cash" })).toBeVisible();
});

test("From and To keep the entries dated between them, both days included", async ({ page }) => {
  await page.goto("/accounting/journal");
  await expect(page.getByText("Showing 50 of 141")).toBeVisible();
  await page.getByLabel("From").fill("2026-11-06");
  await page.getByLabel("To").fill("2026-11-14");
  await expect(page.getByText("Showing 5 of 5")).toBeVisible();
  await expect(entries(page).first()).toHaveAccessibleName("Bill Allied Steel Mills ASM-21044 added");
  await expect(entries(page).last()).toHaveAccessibleName("Invoice INV-0006 paid");
});

test("a date typed into From and To by the keyboard stays as typed, part by part", async ({ page }) => {
  await page.goto("/accounting/journal");
  await expect(page.getByText("Showing 50 of 141")).toBeVisible();
  // Chrome reports each part as it is typed; a field put back to what the address last drew starts
  // over (typing 12 in the month gave 02, a whole date ended in the year 0002). A date field takes
  // its parts in the system's order (month first in the US, day first in Turkey), so the days are
  // ones whose day and month are alike: the same keys give the same date in either order.
  const from = page.getByLabel("From", { exact: true });
  await from.focus(); // the first part, where a click in the middle would land on another
  await page.keyboard.type("10102026", { delay: 60 });
  await expect(from).toHaveValue("2026-10-10");
  const to = page.getByLabel("To", { exact: true });
  await to.focus();
  await page.keyboard.type("12122026", { delay: 60 });
  await expect(to).toHaveValue("2026-12-12");
  await expect(page).toHaveURL(/\?from=2026-10-10&to=2026-12-12$/);
  await expect(from).toHaveValue("2026-10-10");
});

test("a search for a supplier finds its bills' entries, and a link opens the bill", async ({ page }) => {
  await page.goto("/accounting/journal");
  await expect(page.getByText("Showing 50 of 141")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search the journal" }).fill("riverbank");
  await expect(page.getByText("Showing 13 of 13")).toBeVisible();
  await expect(page).toHaveURL(/\?q=riverbank$/);
  await page.getByRole("link", { name: "Riverbank Logistics RL-5604" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /RL-5604/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Accounting" }).getByRole("article")).toHaveAccessibleName(
    "Bill Riverbank Logistics RL-5604 added",
  );
});

test("an account's name opens its ledger, whose newest running balance is the balance today", async ({ page }) => {
  await page.goto("/accounting/journal?account=cash");
  await expect(page.getByText("Showing 50 of 62")).toBeVisible();
  await entries(page).first().getByRole("link", { name: "Cash" }).click();
  await expect(page).toHaveURL(/\/accounting\/accounts\/cash$/);
  await expect(page.getByRole("heading", { level: 1, name: "Cash" })).toBeFocused();
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  const today = await page.getByText("Balance today").locator("xpath=following-sibling::p").textContent();
  const ledger = page.getByRole("table", { name: "Ledger" });
  await expect(ledger.locator("tbody tr")).toHaveCount(50);
  await expect(ledger.locator("tbody tr").first().locator("td").last()).toHaveText(today!);
  await page.getByRole("link", { name: "Back to the journal" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
});

/** A ledger chart's money axis, as drawn. */
async function balanceTicks(page: import("@playwright/test").Page) {
  const axis = page.locator(".recharts-yAxis-tick-labels text");
  await expect(axis.first()).toBeVisible();
  return axis.allTextContents();
}

test("a ledger's chart has round money ticks, with $0 among them", async ({ page }) => {
  await page.goto("/accounting/accounts/cash");
  const ticks = await balanceTicks(page);
  expect(ticks.length, "the money axis has ticks").toBeGreaterThan(2);
  expect(ticks).toContain("$0");
  for (const tick of ticks) expect(tick, "a round tick").toMatch(/^-?\$\d+[kM]?$/);
});

test("a ledger's axis stays round when a balance would give it halves", async ({ page }) => {
  // With one month at $12,350 and nothing else, recharts' own steps were $3.5k, to $14k.
  await page.route("**/api/accounting/accounts/cash/ledger*", async (route) => {
    const d = await (await route.fetch()).json();
    for (const m of d.months) m.balance_cents = 0;
    d.months[0].balance_cents = 1_235_000;
    await route.fulfill({ json: d });
  });
  await page.goto("/accounting/accounts/cash");
  expect(await balanceTicks(page)).toEqual(["$0", "$5k", "$10k", "$15k"]);
});

// The axis's lowest money label hangs half its height below the plot, where the first month's label
// begins: the two boxes need a gap, in both languages and both themes.
for (const [locale, theme] of [["en-US", "light"], ["tr-TR", "dark"]] as const)
  test.describe(`${locale} ${theme}`, () => {
    test.use({ locale, viewport: { width: 1280, height: 900 } });
    test("a ledger's lowest money label clears its first month's label", async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("ordo.theme", t), theme);
      await page.goto("/accounting/accounts/cash");
      const money = page.locator(".recharts-yAxis-tick-labels text");
      const months = page.locator(".recharts-xAxis-tick-labels text");
      await expect(money.first()).toBeVisible();
      await expect(months.first()).toBeVisible();
      const gap = await page.evaluate(() => {
        const bottoms = [...document.querySelectorAll(".recharts-yAxis-tick-labels text")].map((e) => e.getBoundingClientRect().bottom);
        const first = document.querySelector(".recharts-xAxis-tick-labels text")!.getBoundingClientRect();
        return first.top - Math.max(...bottoms);
      });
      expect(gap, "pixels between the lowest money label and the first month").toBeGreaterThanOrEqual(8);
    });
  });

test("an invoice's page shows its entries, and Mark as unpaid adds the reversal", async ({ page }) => {
  await page.goto("/invoices/6");
  const accounting = page.getByRole("region", { name: "Accounting" });
  await expect(accounting.getByRole("region", { name: "Invoice" }).getByRole("article")).toHaveAccessibleName("Invoice INV-0006 issued");
  const payment = accounting.getByRole("region", { name: "Payment" });
  await expect(payment.getByRole("article")).toHaveAccessibleName("Invoice INV-0006 paid");
  await page.getByRole("button", { name: "Mark as unpaid" }).click();
  await expect(page.getByText("Invoice marked as unpaid")).toBeVisible();
  await expect(payment.getByRole("article")).toHaveCount(2);
  const reversal = payment.getByRole("article", { name: "Reversed: invoice INV-0006 paid" });
  await expect(reversal.getByText("Reversing")).toBeVisible();
  await expect(reversal.getByRole("link", { name: /^Reverses entry \d+$/ })).toBeVisible();
});

test("Reverses entry goes to the entry it reverses: there on the page, in the Journal when it isn't", async ({ page }) => {
  // On the page: a click puts focus on the reversed payment and stays on the Journal.
  await page.goto("/accounting/journal");
  const reversal = page.getByRole("article", { name: "Reversed: invoice INV-0006 paid" });
  await reversal.getByRole("link", { name: /^Reverses entry \d+$/ }).click();
  await expect(page.getByRole("article", { name: "Invoice INV-0006 paid", exact: true })).toBeFocused();
  await expect(page).toHaveURL(/\/accounting\/journal$/);
  // Off the page: a search for reversals leaves the payment out, so the link opens it in the Journal.
  await page.goto("/accounting/journal?q=reversed");
  await expect(reversal).toBeVisible();
  await expect(page.getByRole("article", { name: "Invoice INV-0006 paid", exact: true })).toHaveCount(0);
  await reversal.getByRole("link", { name: /^Reverses entry \d+$/ }).click();
  await expect(page).toHaveURL(/\/accounting\/journal\?entry=\d+$/);
  await expect(page.getByText(/^Showing only entry \d+/)).toBeVisible();
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page).first()).toHaveAccessibleName("Invoice INV-0006 paid");
  await page.getByRole("link", { name: "Show every entry" }).click();
  await expect(page).toHaveURL(/\/accounting\/journal$/);
  await expect(page.getByText("Showing 50 of 142")).toBeVisible();
});

test.describe("in Turkish and dark mode", () => {
  test.use({ locale: "tr-TR" });

  test("the Journal, a ledger and the panel show their Turkish words", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ordo.theme", "dark"));
    await page.goto("/accounting/journal");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("heading", { level: 1, name: "Yevmiye defteri" })).toBeVisible();
    await expect(page.getByText(/^\d+ kaydın \d+ tanesi gösteriliyor$/)).toBeVisible();
    await expect(page.getByRole("article", { name: "INV-0007 nolu fatura kesildi" })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Yevmiye defterinde ara" })).toBeVisible();
    await page.goto("/accounting/accounts/receivable");
    await expect(page.getByRole("heading", { level: 1, name: "Alacaklar" })).toBeVisible();
    await expect(page.getByText("Bugünkü bakiye")).toBeVisible();
    await expect(page.getByRole("table", { name: "Defter-i kebir" }).getByRole("columnheader", { name: "Yürüyen bakiye" })).toBeVisible();
    await page.goto("/bills/1");
    const panel = page.getByRole("region", { name: "Muhasebe" });
    await expect(panel.getByRole("region", { name: "Ödeme" })).toBeVisible();
    await expect(panel.getByRole("columnheader", { name: "Borç" }).first()).toBeVisible();
  });
});

test("Show more is reached with Tab and adds the next entries", async ({ page }) => {
  // 25 more bills make 167 entries (the reversal above is the 142nd): four pages.
  for (let n = 1; n <= 25; n++)
    await apiPost(page, "/bills", {
      number: `JS-${n}`,
      supplier: "Journal Spec Supplies",
      category: "other",
      amount_cents: 1_000 * n,
      bill_date: "2026-06-01",
      due_date: "2026-07-01",
      notes: null,
    });
  await page.goto("/accounting/journal");
  await expect(page.getByText("Showing 50 of 167")).toBeVisible();
  await entries(page).nth(49).getByRole("link").last().focus();
  await page.keyboard.press("Tab");
  const more = page.getByRole("button", { name: "Show more" });
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Showing 100 of 167")).toBeVisible();
  await expect(entries(page)).toHaveCount(100);
  await expect(entries(page).nth(50)).toBeFocused();
  await expect(more).toBeVisible();
});
