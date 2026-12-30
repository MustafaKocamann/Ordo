// Aged balances end to end, on the sample data: both views with a document in every bucket, their totals
// equal to Receivable and Payable in the books, a row opened on its invoices with the keyboard, a bar's
// tooltip, and an earlier day from the date input. The console fixture fails any test on a console error.
import type { Page } from "@playwright/test";
import { API, authHeaders, expect, reseed, test, TODAY } from "./fixtures";

test.beforeAll(() => reseed());

const BUCKETS = ["Not yet due", "1–30 days", "31–60 days", "61–90 days", "More than 90 days"];

/** What `price()` shows for an amount in cents: dollars and cents. */
const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

type Row = { name: string | null; total_cents: number; buckets: Record<string, number> };
type View = { rows: Row[]; totals: Row };

async function books(page: Page, on = TODAY) {
  const headers = authHeaders();
  const aged = await (await page.request.get(`${API}/accounting/aged-balances?on=${on}`, { headers })).json();
  const accounts = (await (await page.request.get(`${API}/accounting/accounts?on=${on}`, { headers })).json()) as {
    account: string;
    balance_cents: number;
  }[];
  const balance = (key: string) => accounts.find((a) => a.account === key)!.balance_cents;
  return { receivable: aged.receivable as View, payable: aged.payable as View, owed: balance("receivable"), owing: -balance("payable") };
}

const table = (page: Page) => page.getByRole("table", { name: /at the end of/ });
/** The table's total row: the cells after its name. */
const totals = (page: Page) => table(page).locator("tfoot td");

test("both views have a document in every bucket, and each total is the books' figure", async ({ page }) => {
  const b = await books(page);
  expect(b.receivable.totals.total_cents).toBe(b.owed);
  expect(b.payable.totals.total_cents).toBe(b.owing);

  await page.goto("/accounting/aged-balances");
  await expect(page.getByRole("heading", { level: 1, name: "Aged balances" })).toBeVisible();
  for (const [view, data, books] of [
    ["What customers owe us", b.receivable, b.owed],
    ["What we owe suppliers", b.payable, b.owing],
  ] as const) {
    await page.getByRole("button", { name: view }).click();
    await expect(table(page)).toHaveAccessibleName(new RegExp(`^${view} at the end of`));
    await expect(table(page).locator("tbody > tr:first-child")).toHaveCount(data.rows.length);
    // A bar for each row, drawn in the browser, each against the longest row so their lengths compare.
    await expect(table(page).locator(".recharts-surface")).toHaveCount(data.rows.length);
    const lengths = await table(page)
      .locator(".recharts-surface")
      .evaluateAll((svgs) =>
        svgs.map((svg) => {
          const parts = Array.from(svg.querySelectorAll(".recharts-bar-rectangle path"), (p) => (p as SVGGraphicsElement).getBBox());
          return parts.length ? Math.max(...parts.map((b) => b.x + b.width)) - Math.min(...parts.map((b) => b.x)) : 0;
        }),
      );
    const drawn = data.rows.map((r) => Object.values(r.buckets).reduce((n, c) => n + Math.max(c, 0), 0));
    const most = Math.max(...drawn);
    const widest = Math.max(...lengths);
    // A part is 6px at least, so a short bar can be a few pixels longer than its share (3px on the
    // sample data; without the shared scale, rows are 140px off).
    for (const [i, r] of data.rows.entries())
      expect(Math.abs(lengths[i] - (widest * drawn[i]) / most), `${view}: ${r.name}`).toBeLessThanOrEqual(8);
    expect(Math.min(...drawn) / most, `${view}: a short bar beside the longest`).toBeLessThan(0.5);
    const cells = await totals(page).allTextContents();
    expect(cells).toHaveLength(BUCKETS.length + 1);
    for (const [i, name] of BUCKETS.entries()) expect(cells[i], `${view}: ${name}`).not.toBe("$0.00");
    expect(cells.at(-1), `${view}: the total`).toBe(usd(books));
  }
});

test("a row opens on its invoices with the keyboard, and a number opens its invoice", async ({ page }) => {
  await page.goto("/accounting/aged-balances");
  const first = table(page).getByRole("rowheader").first().getByRole("button");
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  const docs = page.getByRole("table", { name: /^Open invoices: / });
  await expect(docs).toBeVisible();
  const link = docs.getByRole("link").first();
  const number = (await link.textContent())!;
  await link.click();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(number) })).toBeVisible();
});

test("a bar's tooltip gives its row's buckets and total", async ({ page }) => {
  const b = await books(page);
  const row = b.receivable.rows[0];
  await page.goto("/accounting/aged-balances");
  const bar = table(page).locator(".recharts-surface").first();
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  // Drawn in the page's body, so the table's sideways scroll can't cut it off.
  const tooltip = page.getByTestId("aged-balances-tooltip");
  await expect(tooltip).toContainText(row.name!);
  await expect(tooltip).toContainText(`Total: ${usd(row.total_cents)}`);
});

test("an earlier day from the date input shows the balances as they stood, in the address", async ({ page }) => {
  const day = "2026-09-30";
  const b = await books(page, day);
  await page.goto("/accounting/aged-balances");
  await page.getByLabel("Day").fill(day);
  await expect(page).toHaveURL(/\?on=2026-09-30$/);
  await expect(table(page)).toHaveAccessibleName("What customers owe us at the end of 30 Sep 2026");
  await expect(totals(page).last()).toHaveText(usd(b.owed));
  await page.getByRole("button", { name: "What we owe suppliers" }).click();
  await expect(page).toHaveURL(/\?on=2026-09-30&view=payable$/);
  await expect(totals(page).last()).toHaveText(usd(b.owing));
  await page.getByRole("button", { name: "Today" }).click();
  await expect(page).toHaveURL(/\?view=payable$/);
  await expect(page.getByLabel("Day")).toHaveValue(TODAY);
});

test("at 1024 wide the table scrolls inside its panel, and every bar part can be seen", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/accounting/aged-balances?view=payable");
  await expect(table(page).locator(".recharts-surface").first()).toBeVisible();
  const sizes = await page.evaluate(() => {
    const panel = document.querySelector("table")!.closest("section")!;
    return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, panel: panel.scrollWidth - panel.clientWidth };
  });
  expect(sizes.page, "the page doesn't scroll sideways").toBeLessThanOrEqual(0);
  expect(sizes.panel, "the panel scrolls instead").toBeGreaterThan(0);
  // A small bill beside a large one still shows its part: each part is a few pixels wide at least.
  const widths = await table(page).locator(".recharts-bar-rectangle path").evaluateAll((paths) =>
    paths.map((p) => (p as SVGGraphicsElement).getBBox().width),
  );
  expect(widths.length).toBeGreaterThan(0);
  for (const w of widths) expect(w).toBeGreaterThanOrEqual(6);
});
