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
    // A bar for each row, drawn in the browser.
    await expect(table(page).locator(".recharts-surface")).toHaveCount(data.rows.length);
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
  // Each bar has its own tooltip: the first row's.
  const tooltip = table(page).locator(".recharts-tooltip-wrapper").first();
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
