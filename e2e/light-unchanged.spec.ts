// Light mode looks exactly as it did when Quotes, Bills and Invoices were added, with one new item
// in the sidebar: Accounting, after Invoices (the screenshots were remade for it). Every screen, the
// sign-in screen, and one of each kind of dialog, menu, tooltip and message, is compared with
// screenshots taken then: the top bar with the search box and the account menu, the ten sections,
// and the sidebar foot with only Language. The PDF preview is masked: Chrome draws it. The Journal,
// the Cash ledger and the Accounting panel on a bill came with the journal change (21 Dec 2026):
// journal.png and ledger.png were added and bill.png remade then. Profit and loss (28 Dec 2026) remade
// accounting.png for its page in place of the coming-soon line, and the invoice and bill lists, a
// bill's page, the Journal and the Cash ledger for the sample data's older paid invoices and bills.
// accounting.png was remade again when the page worked out its own money ticks (29 Dec 2026).
// The dashboard's revenue chart and the Cash ledger's chart got the same ticks the same day:
// dashboard.png, tooltip-revenue.png, ledger.png, and copilot-empty.png and user-menu.png, which
// show the dashboard behind them, were remade; only the charts' axes and plots differ.
import type { Locator, Page } from "@playwright/test";
import { API, authHeaders, expect, reseed, test, TODAY } from "./fixtures";
import { SIGNED_OUT } from "./global-setup";

test.beforeAll(() => reseed());

async function wholePage(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  // More than the 7 seconds an expect gets: in Playwright's Linux image the 4,000px deals page with
  // a dialog open took longer to shoot twice the same (20 Dec 2026).
  await expect(page).toHaveScreenshot(`${name}.png`, {
    fullPage: true,
    mask: [page.getByTitle("PDF preview")],
    timeout: 20_000,
  });
}

test.beforeEach(async ({ page }) => {
  // A fixed time of day too, so "x hours ago" and the greeting never change between runs.
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00`));
});

/** Waits until the page is still: heading shown, fonts loaded, charts drawn. */
async function settle(page: Page) {
  await expect(page.locator("main h1")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function shot(page: Page, name: string) {
  await settle(page);
  await wholePage(page, name);
}

async function shotOf(target: Locator, name: string) {
  await target.page().evaluate(() => document.fonts.ready);
  await expect(target).toHaveScreenshot(`${name}.png`);
}

/** Hovers a chart at a share of its width, halfway down; scrolls it into view first. */
async function hoverAt(chart: Locator, share: number) {
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await chart.hover({ position: { x: box.width * share, y: box.height / 2 } });
}

type Deal = { id: number; contact_id: number | null; organization_id: number | null };

async function firstLinkedDeal(page: Page) {
  const deals = (await (await page.request.get(`${API}/deals`, { headers: authHeaders() })).json()) as Deal[];
  return deals.find((d) => d.contact_id && d.organization_id)!;
}

const SCREENS: [string, (deal: Deal) => string][] = [
  ["dashboard", () => "/"],
  ["pipeline", () => "/pipeline"],
  ["deals", () => "/deals"],
  ["contacts", () => "/contacts"],
  ["organizations", () => "/organizations"],
  ["products", () => "/products"],
  ["product", () => "/products/1"],
  ["quotes", () => "/quotes"],
  ["quote", () => "/quotes/1"],
  ["invoices", () => "/invoices"],
  ["bills", () => "/bills"],
  ["bill", () => "/bills/1"],
  ["accounting", () => "/accounting/profit-and-loss"],
  ["journal", () => "/accounting/journal"],
  ["ledger", () => "/accounting/accounts/cash"],
  ["deal", (d) => `/deals/${d.id}`],
  ["contact", (d) => `/contacts/${d.contact_id}`],
  ["organization", (d) => `/organizations/${d.organization_id}`],
  ["not-found", () => "/nowhere"],
  ["deal-not-found", () => "/deals/99999"],
];

for (const [name, path] of SCREENS) {
  test(`the ${name} screen`, async ({ page }) => {
    await page.goto(path(await firstLinkedDeal(page)));
    if (name === "dashboard" || name === "ledger") await expect(page.locator(".recharts-surface").first()).toBeVisible();
    if (name === "journal") await expect(page.getByRole("article").first()).toBeVisible();
    if (name === "bill") await expect(page.getByRole("region", { name: "Accounting" }).getByRole("article").first()).toBeVisible();
    if (name === "pipeline") await expect(page.getByTestId("deal-card").first()).toBeVisible();
    if (["deals", "contacts", "organizations", "products", "quotes", "invoices", "bills"].includes(name)) await expect(page.locator("tbody tr").first()).toBeVisible();
    // On a fresh server the first preview can take several seconds to draw.
    if (name === "quote") await expect(page.getByTitle("PDF preview")).toBeVisible({ timeout: 20_000 });
    await shot(page, name);
  });
}

test("an empty search", async ({ page }) => {
  await page.goto("/deals");
  await page.getByRole("searchbox", { name: "Search deals" }).fill("no such thing at all");
  await expect(page.getByText("No deals match")).toBeVisible();
  await shot(page, "deals-no-match");
});

test("a form dialog, its combobox list and the discard question", async ({ page }) => {
  // Three whole-page shots of the 4,000px deals page: on a busy machine, or in Playwright's Linux
  // image, they took more than the 30 seconds a test gets (three times on 20 Dec 2026).
  test.slow();
  await page.goto("/deals");
  await settle(page);
  await page.getByRole("button", { name: "New deal", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await shot(page, "dialog-form");

  await dialog.getByLabel("Name").fill("Screenshot deal");
  await dialog.getByLabel("Organization").fill("Co");
  await expect(page.getByRole("option").first()).toBeVisible();
  await shot(page, "dialog-combobox");

  await page.keyboard.press("Escape"); // closes the list
  await page.keyboard.press("Escape"); // asks about the typed changes
  await expect(page.getByRole("alertdialog", { name: "Discard changes?" })).toBeVisible();
  await shot(page, "dialog-discard");
});

test("a row menu and the delete question", async ({ page }) => {
  await page.goto("/organizations");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await page.locator("tbody tr").first().getByRole("button", { name: /^Actions for/ }).click();
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  await shot(page, "row-menu");

  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await shot(page, "dialog-delete");
});

test("the chart tooltips", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  const revenue = page.locator('section[aria-labelledby="revenue-heading"]');
  const wonLost = page.locator('section[aria-labelledby="wonlost-heading"]');
  await expect(revenue.locator(".recharts-surface")).toBeVisible();

  await hoverAt(revenue.locator(".recharts-surface"), 0.6);
  await expect(revenue.locator(".recharts-tooltip-wrapper")).toBeVisible();
  await shotOf(revenue, "tooltip-revenue");

  await hoverAt(wonLost.locator(".recharts-surface"), 0.3);
  await expect(wonLost.locator(".recharts-tooltip-wrapper")).toBeVisible();
  await shotOf(wonLost, "tooltip-won-lost");
});

test("the sidebar's own parts: a hovered section and the language switch", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("link", { name: "Deals" }).hover();
  await shotOf(page.getByRole("navigation", { name: "Sections" }), "sidebar-nav-hover");
  await shotOf(page.getByRole("radiogroup", { name: "Language" }), "sidebar-language");
});

test("the open Copilot panel's empty state", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Copilot", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Copilot" })).toBeVisible();
  await shot(page, "copilot-empty");
});

test("the account menu", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await shot(page, "user-menu");
});

test.describe("signed out", () => {
  test.use({ storageState: SIGNED_OUT });

  test("the sign-in screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByLabel("Email")).toBeFocused();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot("sign-in.png", { fullPage: true });
  });
});

test.describe("with the server failing", () => {
  test.use({ allowApiNetworkErrors: true });

  test("the can't-reach panel", async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/deals");
    await expect(page.getByText("Ordo can't reach its server.", { exact: false })).toBeVisible();
    await wholePage(page, "unreachable");
  });

  test("an error message", async ({ page }) => {
    await page.goto("/pipeline");
    const card = page.locator('section[data-stage="new"]').getByTestId("deal-card").first();
    await page.route("**/api/deals/*/move", (route) =>
      route.fulfill({ status: 500, json: { error: { code: "server_error", message: "Something went wrong on the server.", fields: {} } } }),
    );
    await card.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(200);
    await page.keyboard.press("Space");
    const toast = page.locator("[data-sonner-toast]");
    await expect(toast).toBeVisible();
    await shotOf(toast, "toast-error");
  });
});
