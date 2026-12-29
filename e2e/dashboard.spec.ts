import type { Page } from "@playwright/test";
import { API, apiPost, authHeaders, expect, reseed, test, TODAY, unique } from "./fixtures";

test.beforeAll(() => reseed());

type Deal = { id: number; name: string; stage: string; value_cents: number; expected_cents: number; close_date: string };
const OPEN = ["new", "qualified", "proposal", "negotiation"];
const money = (cents: number) => `$${Math.floor((cents + 50) / 100).toLocaleString("en-US")}`;

async function deals(page: Page) {
  return (await (await page.request.get(`${API}/deals`, { headers: authHeaders() })).json()) as Deal[];
}

/** Figures worked out from the deal list, independently of the dashboard endpoint. */
async function expectedFigures(page: Page) {
  const all = await deals(page);
  const start = "2025-12-01";
  const won = all.filter((d) => d.stage === "won" && d.close_date >= start && d.close_date <= TODAY);
  const lost = all.filter((d) => d.stage === "lost" && d.close_date >= start && d.close_date <= TODAY);
  const open = all.filter((d) => OPEN.includes(d.stage));
  return {
    revenue: money(won.reduce((n, d) => n + d.value_cents, 0)),
    winRate: `${Math.floor((200 * won.length + won.length + lost.length) / (2 * (won.length + lost.length)))}%`,
    openValue: money(open.reduce((n, d) => n + d.value_cents, 0)),
    expected: money(open.reduce((n, d) => n + d.expected_cents, 0)),
  };
}

test("the figures match the data", async ({ page }) => {
  await page.goto("/");
  const f = await expectedFigures(page);
  await expect(page.getByTestId("revenue-won")).toHaveText(f.revenue);
  await expect(page.getByTestId("win-rate")).toHaveText(f.winRate);
  await expect(page.getByTestId("open-pipeline")).toHaveText(f.openValue);
  await expect(page.getByTestId("expected-revenue")).toHaveText(f.expected);
  await expect(page.getByTestId("overdue-count")).toHaveText("5");
});

test("the line chart, bar chart and funnel render", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".recharts-area-curve").first()).toBeVisible();
  await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
  await expect(page.getByTestId("funnel").locator("polygon")).toHaveCount(5);
  await expect(page.getByTestId("funnel")).toContainText("moved on");
});

/** The revenue chart's money axis, top to bottom as drawn. */
async function revenueTicks(page: Page) {
  const axis = page.locator('section[aria-labelledby="revenue-heading"] .recharts-yAxis-tick-labels text');
  await expect(axis.first()).toBeVisible();
  return axis.allTextContents();
}

function expectRound(ticks: string[]) {
  expect(ticks.length, "the money axis has ticks").toBeGreaterThan(2);
  expect(ticks).toContain("$0");
  for (const tick of ticks) expect(tick, "a round tick").toMatch(/^\$\d+[kM]?$/);
}

test("the revenue chart's money axis has round ticks, with $0 among them", async ({ page }) => {
  await page.goto("/");
  expectRound(await revenueTicks(page));
});

test("the revenue chart's axis stays round when a month's revenue would end it at a half", async ({ page }) => {
  // Recharts ended the axis at the data's top: $314.4k on the sample data (U1). With one month at
  // $12,350 and nothing else, it ended at $12.4k.
  await page.route("**/api/dashboard*", async (route) => {
    const d = await (await route.fetch()).json();
    for (const m of d.months) Object.assign(m, { revenue_cents: 0, expected_cents: 0 });
    d.months[0].revenue_cents = 1_235_000;
    await route.fulfill({ json: d });
  });
  await page.goto("/");
  expect(await revenueTicks(page)).toEqual(["$0", "$5k", "$10k", "$15k"]);
});

test("the period switch changes the monthly charts and is kept in the address", async ({ page }) => {
  await page.goto("/");
  const revenueTable = page.getByRole("region", { name: "Revenue won" }).locator("table tbody tr");
  await expect(revenueTable).toHaveCount(12);
  await page.getByRole("radio", { name: "Last 6 months" }).click();
  await expect(page).toHaveURL(/period=last_6_months/);
  await expect(revenueTable).toHaveCount(6);
  await expect(page.getByText(/won, Jun 2026 to Nov 2026/)).toBeVisible();
  await page.getByRole("radio", { name: "This year" }).click();
  await expect(revenueTable).toHaveCount(12);
  await expect(revenueTable.first()).toContainText("January 2026");
  await expect(revenueTable.last()).toContainText("Still to come");
  await page.reload();
  await expect(page.getByRole("radio", { name: "This year" })).toHaveAttribute("aria-checked", "true");
});

test("winning a deal changes the figures and shows in recent activity", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Winner Co") });
  const deal = await apiPost<Deal>(page, "/deals", {
    name: unique("Big win"), organization_id: org.id, stage: "negotiation", value_cents: 1_234_500, probability: 80, close_date: "2026-12-20",
  });
  await page.goto("/");
  const before = await expectedFigures(page);
  await expect(page.getByTestId("revenue-won")).toHaveText(before.revenue);

  await page.goto(`/deals/${deal.id}`);
  await page.getByLabel("Move to stage").selectOption("won");
  await expect(page.getByText("Moved to Won")).toBeVisible();

  await page.getByRole("link", { name: "Dashboard" }).click();
  const after = await expectedFigures(page);
  expect(after.revenue).not.toBe(before.revenue);
  await expect(page.getByTestId("revenue-won")).toHaveText(after.revenue);
  await expect(page.getByTestId("open-pipeline")).toHaveText(after.openValue);
  const recent = page.getByRole("region", { name: "Recent activity" });
  await expect(recent.getByTestId("recent-item").first()).toContainText("Moved from Negotiation to Won");
  await expect(recent.getByTestId("recent-item").first()).toContainText(deal.name);
});

test("a new follow-up appears on the dashboard and clears when done", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Follow Co") });
  const deal = await apiPost<Deal>(page, "/deals", {
    name: unique("Follow deal"), organization_id: org.id, stage: "proposal", value_cents: 100000, probability: 60, close_date: "2026-12-20",
  });
  const text = unique("Call back about the quote");
  await apiPost(page, "/activities", { kind: "call", description: text, happened_at: "2026-11-17T10:00", deal_id: deal.id, follow_up_date: "2026-11-16" });

  await page.goto("/");
  await expect(page.getByTestId("overdue-count")).toHaveText("6");
  const item = page.getByTestId("follow-up").filter({ hasText: text });
  await expect(item).toContainText("2 days");
  await item.getByRole("checkbox").check();
  await expect(page.getByTestId("overdue-count")).toHaveText("5");
  await expect(page.getByTestId("follow-up").filter({ hasText: text })).toHaveCount(0);
});

test("the dashboard's expected revenue adds up the same rounded cents as the board", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Cent Co") });
  await apiPost(page, "/deals", { name: unique("Half cent"), organization_id: org.id, stage: "qualified", value_cents: 49495, probability: 10, close_date: "2026-12-20" });
  await page.goto("/pipeline");
  const board = await page.getByTestId("board-expected").textContent();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByTestId("expected-revenue")).toHaveText(board!);
});
