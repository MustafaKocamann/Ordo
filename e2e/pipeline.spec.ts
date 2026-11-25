import type { Locator, Page } from "@playwright/test";
import { API, apiPost, authHeaders, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

type Deal = { id: number; name: string; stage: string; value_cents: number; expected_cents: number; probability: number };

const column = (page: Page, stage: string) => page.locator(`section[data-stage="${stage}"]`);
const cards = (page: Page, stage: string) => column(page, stage).getByTestId("deal-card");
const card = (page: Page, name: string) => page.getByTestId("deal-card").filter({ hasText: name });

async function makeDeal(page: Page, stage: string, extra: Record<string, unknown> = {}): Promise<Deal> {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Board Co") });
  const probability = { new: 10, qualified: 30, proposal: 60, negotiation: 80, won: 100, lost: 0 }[stage];
  return apiPost<Deal>(page, "/deals", { name: unique("Card"), organization_id: org.id, stage, value_cents: 100000, probability, close_date: "2027-01-15", ...extra });
}

/** Drag with real mouse steps, so dnd-kit's pointer sensor sees a drag. */
async function drag(page: Page, from: Locator, to: Locator, offsetY = 0) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y + 40, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + offsetY, { steps: 20 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

const money = (cents: number) => `$${Math.floor((cents + 50) / 100).toLocaleString("en-US")}`;

async function apiDeals(page: Page) {
  return (await (await page.request.get(`${API}/deals`, { headers: authHeaders() })).json()) as Deal[];
}

test("dragging a card to another column changes its stage and probability, and totals update on drop", async ({ page }) => {
  const deal = await makeDeal(page, "new");
  await page.goto("/pipeline");
  const target = cards(page, "proposal").first();
  const proposalCount = await column(page, "proposal").getByTestId("column-count").textContent();
  const newCount = await column(page, "new").getByTestId("column-count").textContent();

  await drag(page, card(page, deal.name), target);

  await expect(cards(page, "proposal").first()).toContainText(deal.name);
  await expect(card(page, deal.name)).toContainText("60%");
  await expect(column(page, "proposal").getByTestId("column-count")).toHaveText(String(Number(proposalCount) + 1));
  await expect(column(page, "new").getByTestId("column-count")).toHaveText(String(Number(newCount) - 1));

  await expect.poll(async () => (await apiDeals(page)).find((d) => d.id === deal.id)?.stage).toBe("proposal");
  await page.goto(`/deals?q=${encodeURIComponent(deal.name)}`);
  await expect(page.locator("tbody tr")).toContainText("Proposal");
  await expect(page.locator("tbody tr")).toContainText("60%");
});

test("dragging higher and lower within a column keeps the place after a refresh", async ({ page }) => {
  const a = await makeDeal(page, "qualified");
  const b = await makeDeal(page, "qualified");
  const c = await makeDeal(page, "qualified");
  await page.goto("/pipeline");
  const names = async () => (await cards(page, "qualified").allTextContents()).slice(0, 3).map((t) => [a, b, c].find((d) => t.includes(d.name))?.name);
  await expect.poll(names).toEqual([c.name, b.name, a.name]);

  // Lower: the top card goes below the third
  await drag(page, card(page, c.name), card(page, a.name), 10);
  await expect.poll(names).toEqual([b.name, a.name, c.name]);
  // Higher: the third card goes to the top
  await drag(page, card(page, c.name), card(page, b.name), -10);
  await expect.poll(names).toEqual([c.name, b.name, a.name]);

  await page.waitForTimeout(300);
  await page.reload();
  await expect.poll(names).toEqual([c.name, b.name, a.name]);
});

test("a card can be moved by keyboard across and within columns", async ({ page }) => {
  const deal = await makeDeal(page, "negotiation");
  await page.goto("/pipeline");
  const el = card(page, deal.name);
  await el.focus();
  await expect(el).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expect(column(page, "won").getByTestId("deal-card").filter({ hasText: deal.name })).toBeVisible();
  await expect.poll(async () => (await apiDeals(page)).find((d) => d.id === deal.id)?.stage).toBe("won");
  await expect(page.locator("[id^=DndLiveRegion]")).toContainText(/Dropped in Won/);

  // Within the column: one place down
  const won = cards(page, "won");
  const index = async () => (await won.allTextContents()).findIndex((t) => t.includes(deal.name));
  const before = await index();
  await card(page, deal.name).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expect.poll(index).toBe(before + 1);

  // Escape puts it back
  await card(page, deal.name).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect(column(page, "won").getByTestId("deal-card").filter({ hasText: deal.name })).toBeVisible();
});

test("Enter on a card opens the deal", async ({ page }) => {
  const deal = await makeDeal(page, "new");
  await page.goto("/pipeline");
  await card(page, deal.name).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: deal.name })).toBeVisible();
});

test("a deal added from a column starts at that stage, at the top", async ({ page }) => {
  const org = await apiPost<{ name: string }>(page, "/organizations", { name: unique("Column Co") });
  const name = unique("From column");
  await page.goto("/pipeline");
  await page.getByRole("button", { name: "Add deal in Negotiation" }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog.getByLabel("Stage")).toHaveValue("negotiation");
  await expect(dialog.getByLabel("Probability")).toHaveValue("80");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Organization").fill(org.name);
  await dialog.getByRole("option", { name: org.name }).click();
  await dialog.getByLabel("Value").fill("5000");
  await dialog.getByLabel("Close date").fill("2027-02-01");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(cards(page, "negotiation").first()).toContainText(name);
});

test("late cards stand out", async ({ page }) => {
  const deal = await makeDeal(page, "proposal", { close_date: "2026-11-06" });
  await page.goto("/pipeline");
  await expect(card(page, deal.name)).toContainText("Late · 12 days");
});

test("half a cent of expected revenue shows the same rounded figure everywhere", async ({ page }) => {
  // $494.95 at 10% is 4,949.5 cents: rounded up to 4,950, shown as $50 (rounding down would show $49).
  const deal = await makeDeal(page, "qualified", { value_cents: 49495, probability: 10 });
  expect(deal.expected_cents).toBe(4950);
  await page.goto("/pipeline");
  await expect(card(page, deal.name).getByTestId("card-expected")).toHaveText("$50");

  const deals = await apiDeals(page);
  const columnCents = deals.filter((d) => d.stage === "qualified").reduce((n, d) => n + d.expected_cents, 0);
  const boardCents = deals.filter((d) => ["new", "qualified", "proposal", "negotiation"].includes(d.stage)).reduce((n, d) => n + d.expected_cents, 0);
  await expect(column(page, "qualified").getByTestId("column-expected")).toHaveText(money(columnCents));
  await expect(page.getByTestId("board-expected")).toHaveText(money(boardCents));

  await card(page, deal.name).click();
  await expect(page.getByTestId("deal-expected")).toHaveText("$50");
});
