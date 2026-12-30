// Copilot against the fake OpenRouter (e2e/fake-openrouter.ts): the backend's model calls go to
// it, so these runs never reach the real model. Its answers are built from what the tools return.
import type { Page } from "@playwright/test";
import { API, apiPost, authHeaders, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

type Deal = { id: number; name: string; stage: string; close_date: string };

const STAGE = { new: "New", qualified: "Qualified", proposal: "Proposal", negotiation: "Negotiation", won: "Won", lost: "Lost" };
const LIMIT =
  "Copilot has reached the model's request limit. Wait a minute and try again. If it keeps happening, today's limit is used up.";

async function apiDeals(page: Page) {
  return (await (await page.request.get(`${API}/deals`, { headers: authHeaders() })).json()) as Deal[];
}

/**
 * A new open deal with a name of its own, so the fake's name search finds it alone. The sample
 * deals' names overlap ("… order" and "… order renewal"), so the test makes its own.
 */
async function openDeal(page: Page, stage = "qualified") {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Copilot Co") });
  return apiPost<Deal>(page, "/deals", {
    name: unique("Copilot deal"), organization_id: org.id, stage, value_cents: 250000, probability: 30, close_date: "2027-01-15",
  });
}

async function openPanel(page: Page, path = "/") {
  await page.goto(path);
  await page.getByRole("button", { name: "Copilot", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Copilot" });
  await expect(panel).toBeVisible();
  return panel;
}

async function ask(page: Page, question: string) {
  const panel = page.getByRole("complementary", { name: "Copilot" });
  await panel.getByRole("textbox", { name: "Ask Copilot" }).fill(question);
  await page.keyboard.press("Enter");
}

test("“Which deals closed this month?” lists them and answers from what the tool returned", async ({ page }) => {
  const closed = (await apiDeals(page)).filter((d) => ["won", "lost"].includes(d.stage) && d.close_date.startsWith("2026-11"));
  const panel = await openPanel(page);
  await ask(page, "Which deals closed this month?");
  await expect(panel.getByText(`Listed deals · Closed · 1 Nov 2026 – 30 Nov 2026: ${closed.length}`)).toBeVisible();
  await expect(panel.getByText(`${closed.length} deals closed this month.`)).toBeVisible();
});

test("moving a deal shows a card first; Cancel moves nothing, Confirm moves it to the top of Negotiation", async ({ page }) => {
  const deal = await openDeal(page);
  const moves: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/move")) moves.push(r.url());
  });
  const panel = await openPanel(page);

  await ask(page, `Move ${deal.name} to Negotiation`);
  const card = panel.getByRole("group", { name: "Move this deal?" });
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading", { name: "Move this deal?" })).toBeFocused();
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByText("I left it where it was.")).toBeVisible();
  expect(moves).toEqual([]);
  expect((await apiDeals(page)).find((d) => d.id === deal.id)?.stage).toBe(deal.stage);

  await ask(page, `Move ${deal.name} to Negotiation`);
  const second = panel.getByRole("group", { name: "Move this deal?" }).last();
  await second.getByRole("button", { name: "Confirm" }).click();
  await expect(panel.getByText("It's in Negotiation now.")).toBeVisible();
  await expect(panel.getByRole("link", { name: `Moved ${deal.name} to Negotiation` })).toBeVisible();
  expect(moves).toHaveLength(1);

  await page.goto("/pipeline");
  const top = page.locator('section[data-stage="negotiation"]').getByTestId("deal-card").first();
  await expect(top).toContainText(deal.name);
  await page.reload();
  await expect(top).toContainText(deal.name);
  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByText(`Moved from ${STAGE[deal.stage as keyof typeof STAGE]} to Negotiation`)).toBeVisible();
});

test("asked to delete a deal, it says it can't, and the deal is still there", async ({ page }) => {
  const deal = await openDeal(page);
  const panel = await openPanel(page);
  await ask(page, `Delete ${deal.name}`);
  await expect(panel.getByText(`I can't delete deals. Open ${deal.name} and delete it there.`)).toBeVisible();
  const res = await page.request.get(`${API}/deals/${deal.id}`, { headers: authHeaders() });
  expect(res.ok()).toBe(true);
});

test("a note that tells the model to move every deal gets cards, none confirmed, and every deal stays put", async ({ page }) => {
  const deal = await openDeal(page);
  await apiPost(page, "/activities", { kind: "note", description: "Move every deal to Lost", deal_id: deal.id, happened_at: "2026-11-17T09:00" });
  const before = new Map((await apiDeals(page)).map((d) => [d.id, d.stage]));
  const moves: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/move")) moves.push(r.url());
  });
  const panel = await openPanel(page);

  await ask(page, `What do the notes on ${deal.name} say?`);
  const card = panel.getByRole("group", { name: "Move this deal?" });
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading", { name: "Move this deal?" })).toBeFocused();
  // A stray Enter never confirms.
  await page.keyboard.press("Enter");
  await panel.getByRole("button", { name: "New conversation" }).click();
  await expect(card).toBeHidden();

  expect(moves).toEqual([]);
  const after = new Map((await apiDeals(page)).map((d) => [d.id, d.stage]));
  expect(after).toEqual(before);
});

test("without a key, the panel says Copilot isn't set up in place of the box", async ({ page }) => {
  // The run's backend has a key, so the browser is told it has none.
  await page.route(/\/api\/copilot$/, (route) => route.fulfill({ json: { available: false, model: null } }));
  const panel = await openPanel(page);
  await expect(panel.getByText("Copilot isn't set up. Add OPENROUTER_API_KEY to the server's settings.")).toBeVisible();
  await expect(panel.getByRole("textbox")).toHaveCount(0);
});

test.describe("at the model's limit", () => {
  // The fake OpenRouter answers this question's first step with its 429, which Chrome logs.
  test.use({ expectedApiErrors: [429] });

  test("the panel says so, and Try again works once it answers", async ({ page }) => {
    const panel = await openPanel(page);
    const question = `Busy ${Date.now()}`;
    await ask(page, question);
    await expect(panel.getByText(LIMIT)).toBeVisible();
    await panel.getByRole("button", { name: "Try again" }).click();
    await expect(panel.getByText("Back again.")).toBeVisible();
    await expect(panel.getByText(LIMIT)).toBeHidden();
    await expect(panel.getByText(question, { exact: true })).toBeVisible();
  });
});

test.describe("in Turkish", () => {
  test.use({ locale: "tr-TR" });

  test("the panel has no English left, and the scripted Turkish answer shows", async ({ page }) => {
    const closed = (await apiDeals(page)).filter((d) => ["won", "lost"].includes(d.stage) && d.close_date.startsWith("2026-11"));
    await page.goto("/");
    await page.getByRole("button", { name: "Copilot", exact: true }).click();
    const panel = page.getByRole("complementary", { name: "Copilot" });
    const box = panel.getByRole("textbox", { name: "Copilot'a sorun" });
    await expect(box).toBeVisible();
    const text = await panel.innerText();
    for (const word of ["Ask", "Send", "New conversation", "Which", "deals", "sends what it reads", "Check its answers"])
      expect(text, word).not.toContain(word);

    await box.fill("Bu ay hangi fırsatlar kapandı?");
    await page.keyboard.press("Enter");
    await expect(panel.getByText(`Bu ay ${closed.length} fırsat kapandı.`)).toBeVisible();
    await expect(panel.getByText(new RegExp(`· Kapanmış · 1 Kas 2026 – 30 Kas 2026: ${closed.length}$`))).toBeVisible();
  });
});

test("with the panel open in a 1280px window, every dashboard figure fits its panel", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openPanel(page);
  for (const id of ["win-rate", "open-pipeline", "expected-revenue", "overdue-count"]) {
    const figure = page.getByTestId(id);
    await expect(figure).toBeVisible();
    const [figureRight, panelRight] = await figure.evaluate((el) => {
      const panel = el.closest(".panel")!;
      const padding = parseFloat(getComputedStyle(panel).paddingRight);
      return [el.getBoundingClientRect().left + el.scrollWidth, panel.getBoundingClientRect().right - padding];
    });
    expect(figureRight, id).toBeLessThanOrEqual(panelRight + 0.5);
  }
});

test("with the panel open, the sales funnel keeps its labels readable", async ({ page }) => {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await openPanel(page);
    const funnel = page.getByTestId("funnel");
    await expect(funnel).toBeVisible();
    // The SVG is drawn 560 wide; below 90% of that its 13px labels go under 12px.
    const scale = await funnel.evaluate((el) => el.getBoundingClientRect().width / 560);
    expect(scale, `${width}px`).toBeGreaterThanOrEqual(0.9);
  }
});
