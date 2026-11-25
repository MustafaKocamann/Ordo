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
