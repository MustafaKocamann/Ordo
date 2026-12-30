import type { Page } from "@playwright/test";
import { expect, reseed, test } from "./fixtures";

test.beforeAll(() => reseed());

/** Answer one API path with an empty list, as if nothing had been added yet. */
async function emptyList(page: Page, path: string) {
  await page.route(`**/api${path}`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: [] }) : route.continue()));
}

test("each table's empty state, with the action that fills it", async ({ page }) => {
  for (const [path, noun, action, role] of [
    ["/organizations", "organizations", "New organization", "button"],
    ["/contacts", "contacts", "New contact", "button"],
    ["/deals", "deals", "New deal", "button"],
    ["/products", "products", "New product", "button"],
    ["/quotes", "quotes", "New quote", "link"],
    ["/invoices", "invoices", "New invoice", "link"],
    ["/bills", "bills", "New bill", "button"],
  ] as const) {
    await emptyList(page, path);
    await page.goto(path);
    await expect(page.getByText(`No ${noun} yet.`)).toBeVisible();
    await expect(page.getByRole(role, { name: action })).toHaveCount(2);
  }
});

test("Aged balances with nothing owed on the day says so in both views, keeping the day", async ({ page }) => {
  const none = { rows: [], totals: { buckets: { not_due: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, days_over_90: 0 }, total_cents: 0 } };
  await page.route("**/api/accounting/aged-balances?**", (route) => route.fulfill({ json: { on: "2026-11-18", receivable: none, payable: none } }));
  await page.goto("/accounting/aged-balances");
  await expect(page.getByText("No customer owed us anything at the end of this day.")).toBeVisible();
  await expect(page.getByLabel("Day")).toBeVisible();
  await page.getByRole("button", { name: "What we owe suppliers" }).click();
  await expect(page.getByText("We owed no supplier anything at the end of this day.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Accounting" }).getByRole("link")).toHaveCount(4);
});

test.describe("Aged balances answered with a server error", () => {
  // Chrome prints its own line for the 500 the route sends.
  test.use({ allowApiNetworkErrors: true });

  test("says so when its figures never load, keeping its heading and links", async ({ page }) => {
    await page.route("**/api/accounting/aged-balances?**", (route) =>
      route.fulfill({ status: 500, json: { error: { code: "server_error", message: "Something went wrong. Try again.", fields: {} } } }),
    );
    await page.goto("/accounting/aged-balances");
    await expect(page.getByText("Something went wrong on this page.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Aged balances" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Accounting" }).getByRole("link")).toHaveCount(4);
  });
});


test("the Balance sheet with nothing in the books says what will appear, with no slider", async ({ page }) => {
  const zero = { cash_cents: 0, receivable_cents: 0, payable_cents: 0, tax_payable_cents: 0, owners_equity_cents: 0, profit_cents: 0 };
  await page.route("**/api/accounting/balance-sheet", (route) =>
    route.fulfill({ json: { on: "2026-11-18", days: Array.from({ length: 12 }, (_, i) => ({ day: `2026-${String(i + 1).padStart(2, "0")}-01`, ...zero })) } }),
  );
  await page.goto("/accounting/balance-sheet");
  await expect(page.getByText("What the business owns and owes will appear here once you send an invoice or add a bill.")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Accounting" }).getByRole("link")).toHaveCount(4);
});

test("the Balance sheet on a day with nothing in the books keeps its axis, with a short line", async ({ page }) => {
  await page.route("**/api/accounting/balance-sheet", async (route) => {
    const d = await (await route.fetch()).json();
    for (const k of Object.keys(d.days[0])) if (k.endsWith("_cents")) d.days[0][k] = 0;
    await route.fulfill({ json: d });
  });
  await page.goto("/accounting/balance-sheet");
  const slider = page.getByRole("slider", { name: "Day" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(page.getByText("Nothing in the books at the end of this day", { exact: true })).toBeVisible();
  // The money axis still runs from $0 to $100k, in round steps, as the dashboard's does.
  await expect(page.locator(".recharts-yAxis-tick-labels text")).toHaveText(["$0", "$20k", "$40k", "$60k", "$80k", "$100k"]);
  await expect(page.locator(".recharts-xAxis-tick-labels text")).toHaveText(["What the business owns", "What it owes, and the owner's share"]);
});

test("the Journal says when no entry matches its filters", async ({ page }) => {
  await page.goto("/accounting/journal?q=zzzz-nobody");
  await expect(page.getByText("No entries match these filters.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Accounting" }).getByRole("link")).toHaveCount(4);
});

test("search and filter with no matches offer to clear them", async ({ page }) => {
  await page.goto("/contacts?q=zzzz-nobody");
  await expect(page.getByText('No contacts match "zzzz-nobody".')).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("searchbox", { name: "Search contacts" })).toHaveValue("");
  await expect(page.locator("tbody tr").first()).toBeVisible();
});

test("an empty pipeline column says so and offers to add a deal", async ({ page }) => {
  await emptyList(page, "/deals");
  await page.goto("/pipeline");
  await expect(page.getByText("No deals in Proposal.")).toBeVisible();
  await page.locator('section[data-stage="proposal"]').getByRole("button", { name: "Add deal", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "New deal" }).getByLabel("Stage")).toHaveValue("proposal");
});

test("the dashboard with no deals shows its axes with a short line, and nothing due", async ({ page }) => {
  await page.route("**/api/dashboard*", async (route) => {
    const res = await route.fetch();
    const d = await res.json();
    for (const m of d.months) Object.assign(m, { revenue_cents: 0, won: 0, lost: 0, expected_cents: 0 });
    Object.assign(d, { revenue_won_cents: 0, deals_won: 0, deals_lost: 0, win_rate_percent: null, overdue_count: 0, recent: [] });
    d.open = { count: 0, value_cents: 0, expected_cents: 0, late_count: 0, by_stage: d.open.by_stage.map((s: object) => ({ ...s, count: 0, value_cents: 0, expected_cents: 0 })) };
    d.funnel = d.funnel.map((f: object) => ({ ...f, count: 0, value_cents: 0, moved_on_percent: null }));
    d.follow_ups = { overdue: [], today: [], upcoming: [] };
    await route.fulfill({ json: d });
  });
  await page.goto("/");
  await expect(page.getByText("No deals closed in this period", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("win-rate")).toHaveText("–");
  await expect(page.getByText("No follow-ups due. You're up to date.")).toBeVisible();
  await expect(page.locator("svg text").filter({ hasText: /^Jan$/ }).first()).toBeVisible();
  // The money axis still runs from $0 to $100k, in round steps.
  await expect(page.locator('section[aria-labelledby="revenue-heading"] .recharts-yAxis-tick-labels text')).toHaveText([
    "$0",
    "$20k",
    "$40k",
    "$60k",
    "$80k",
    "$100k",
  ]);
  await expect(page.getByRole("button", { name: "New deal" })).toHaveCount(2);
});

test.describe("with the backend unreachable", () => {
  test.use({ allowApiNetworkErrors: true });

  test("the can't-reach panel shows, and the app recovers on Try again", async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/deals");
    await expect(page.getByText("Ordo can't reach its server. Check that it's running, then try again.")).toBeVisible();
    await page.unroute("**/api/**");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Deals" })).toBeVisible();
    await expect(page.locator("tbody tr").first()).toBeVisible();
  });

  test("a failed move rolls back with a toast", async ({ page }) => {
    await page.goto("/pipeline");
    const card = page.locator('section[data-stage="new"]').getByTestId("deal-card").first();
    const id = await card.getAttribute("data-deal-id");
    await page.route("**/api/deals/*/move", (route) => route.fulfill({ status: 500, json: { error: { code: "server_error", message: "Something went wrong on the server.", fields: {} } } }));
    await card.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(200);
    await page.keyboard.press("Space");
    await expect(page.getByText("Couldn't move the deal. It's back where it was.")).toBeVisible();
    await expect(page.locator('section[data-stage="new"]').getByTestId("deal-card").first()).toHaveAttribute("data-deal-id", id!);
  });

  test("a failed save keeps the form open with the message", async ({ page }) => {
    await page.goto("/organizations");
    await page.route("**/api/organizations", (route) =>
      route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: { code: "server_error", message: "Something went wrong on the server.", fields: {} } } }) : route.continue(),
    );
    await page.getByRole("button", { name: "New organization" }).click();
    const dialog = page.getByRole("dialog", { name: "New organization" });
    await dialog.getByLabel("Name").fill("Will not save");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText("Something went wrong on the server.")).toBeVisible();
    await expect(dialog.getByLabel("Name")).toHaveValue("Will not save");
  });
});

test("a missing record and an unknown address show their pages", async ({ page }) => {
  await page.goto("/contacts/99999");
  await expect(page.getByRole("heading", { name: "This contact doesn't exist." })).toBeVisible();
  await page.goto("/somewhere/else");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
