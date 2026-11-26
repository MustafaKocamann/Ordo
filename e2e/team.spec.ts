// Two people on one Ordo: a tab shows a teammate's change when you come back to it, and coming back
// never touches what you were typing.
import type { Browser, Page } from "@playwright/test";
import { apiPost, expect, reseed, signIn, test, unique } from "./fixtures";
import { SIGNED_OUT } from "./global-setup";

test.beforeAll(() => reseed());

type Deal = { id: number; name: string };

async function dealOfAyse(page: Page): Promise<Deal> {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Team Co") });
  return apiPost<Deal>(page, "/deals", {
    name: unique("Team deal"), organization_id: org.id, stage: "new", value_cents: 100000, probability: 10, close_date: "2026-12-20",
  });
}

/**
 * A minute later, the tab comes back into view: what it loaded is out of date, so it asks the server
 * for the deal again. Resolves once that answer is in.
 */
async function comeBackLater(page: Page, deal: Deal) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(new Date(now + 60_000));
  const reloaded = page.waitForResponse((res) => new URL(res.url()).pathname === `/api/deals/${deal.id}`);
  // As the browser does it: at the document, bubbling up to the window, where TanStack Query listens.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
  await reloaded;
}

/** Sam, in a browser of their own, renames the deal through its edit form. */
async function samRenames(browser: Browser, baseURL: string, deal: Deal, name: string) {
  const sam = await browser.newContext({ baseURL, storageState: SIGNED_OUT });
  try {
    const page = await sam.newPage();
    await page.goto(`/deals/${deal.id}`);
    await signIn(page, "sam@ordo.local");
    await page.getByRole("button", { name: "Edit", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Edit deal" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  } finally {
    await sam.close();
  }
}

test("Ayşe sees the new name Sam gave a deal on coming back to the tab", async ({ page, browser, baseURL }) => {
  const deal = await dealOfAyse(page);
  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByRole("heading", { level: 1, name: deal.name })).toBeVisible();

  const renamed = unique("Renamed by Sam");
  await samRenames(browser, baseURL!, deal, renamed);

  await comeBackLater(page, deal);
  await expect(page.getByRole("heading", { level: 1, name: renamed })).toBeVisible();
});

test("what Ayşe is typing in an open form stays when the tab loads again", async ({ page }) => {
  const deal = await dealOfAyse(page);
  await page.goto(`/deals/${deal.id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Edit deal" });
  await dialog.getByLabel("Name").fill("Half-typed new name");

  await comeBackLater(page, deal);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Name")).toHaveValue("Half-typed new name");
});

test("what Ayşe is typing stays when the tab loads Sam's change to the same deal", async ({ page, browser, baseURL }) => {
  const deal = await dealOfAyse(page);
  await page.goto(`/deals/${deal.id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Edit deal" });
  await dialog.getByLabel("Name").fill("My draft");

  const renamed = unique("Teammate's save");
  await samRenames(browser, baseURL!, deal, renamed);
  await comeBackLater(page, deal);
  // The open dialog hides the page from the accessibility tree, so the heading is found by tag.
  await expect(page.locator("main h1")).toHaveText(renamed);
  await expect(dialog.getByLabel("Name")).toHaveValue("My draft");
});

test.describe("when the deal can't be loaded again on coming back", () => {
  test.use({ allowApiNetworkErrors: true });

  test("the page and what Ayşe is typing stay", async ({ page }) => {
    const deal = await dealOfAyse(page);
    await page.goto(`/deals/${deal.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Edit deal" });
    await dialog.getByLabel("Name").fill("Half-typed while offline");

    await page.route(`**/api/deals/${deal.id}`, (route) => route.abort());
    const now = await page.evaluate(() => Date.now());
    await page.clock.setFixedTime(new Date(now + 60_000));
    const failed = page.waitForEvent("requestfailed", (req) => new URL(req.url()).pathname === `/api/deals/${deal.id}`);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
    await failed;

    await expect(page.locator("main h1")).toHaveText(deal.name);
    await expect(dialog.getByLabel("Name")).toHaveValue("Half-typed while offline");
  });
});

test("a move that fails after Sam signs in on the same browser leaves Sam's board as the server has it", async ({ page }) => {
  const deal = await dealOfAyse(page);
  await page.goto("/pipeline");
  let answer: ((status: number) => Promise<void>) | undefined;
  await page.route("**/api/deals/*/move", (route) => {
    answer = (status) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { code: "conflict", message: "x" } }) });
  });
  const card = page.getByTestId("deal-card").filter({ hasText: deal.name });
  await card.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expect.poll(() => answer !== undefined).toBe(true);

  // While Ayşe's move is still on its way, a deal is added, then Sam signs in on this browser.
  const meanwhile = await dealOfAyse(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await signIn(page, "sam@ordo.local");
  const samsCard = page.getByTestId("deal-card").filter({ hasText: meanwhile.name });
  await expect(samsCard).toBeVisible();

  await answer!(409);
  await page.waitForTimeout(300);
  await expect(samsCard).toBeVisible();
  await expect(page.getByText("Couldn't move the deal. It's back where it was.")).toHaveCount(0);
});
