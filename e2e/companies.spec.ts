// Companies: someone in none sets one up, each company's data is its own, and a member moves from
// one company to another (docs/specs/companies.md).
import type { Browser, Page } from "@playwright/test";
import { API, apiPost, expect, reseed, signIn, test } from "./fixtures";
import { SIGNED_OUT } from "./global-setup";

// One story in order: Lale's company, made in the first test, is the one Sam joins in the last.
test.describe.configure({ mode: "serial" });
test.beforeAll(() => reseed());
// The sample company and its members as every other spec expects them.
test.afterAll(() => reseed());

const KUZEY = "Kuzey Tekstil";

/** A browser of the person's own, signed in at `path`. */
async function signedInAs(browser: Browser, baseURL: string, email: string, path = "/") {
  const context = await browser.newContext({ baseURL, storageState: SIGNED_OUT });
  const page = await context.newPage();
  await page.goto(path);
  await signIn(page, email);
  return { page, close: () => context.close() };
}

const companyName = (page: Page) => page.getByTestId("company-name");

test("Lale sets up her company and sees nothing of the sample company's", async ({ page: ayse, browser, baseURL, request }) => {
  const ayses = (await (await request.get(`${API}/deals`)).json()) as { id: number }[];
  await apiPost(ayse, "/organizations", { name: "Acme" });
  const lale = await signedInAs(browser, baseURL!, "lale@ordo.local", "/deals");
  try {
    const { page } = lale;
    await expect(page.getByRole("heading", { level: 1, name: "Set up your company" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await expect(page.getByLabel("Company name")).toBeFocused();
    await page.getByLabel("Company name").fill(KUZEY);
    await page.getByRole("button", { name: "Create company" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeFocused();
    await expect(companyName(page)).toHaveText(KUZEY);

    await page.getByRole("link", { name: "Organizations" }).click();
    await expect(page.getByText("No organizations yet.")).toBeVisible();

    // Each company has an Acme, and each sees only its own.
    await page.locator("header").getByRole("button", { name: "New organization" }).click();
    const dialog = page.getByRole("dialog", { name: "New organization" });
    await dialog.getByLabel("Name").fill("Acme");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Organization saved")).toBeVisible();
    await expect(page.getByRole("link", { name: "Acme", exact: true })).toHaveCount(1);
    const ayseSees = (await (await request.get(`${API}/organizations`)).json()) as { id: number; name: string }[];
    expect(ayseSees.filter((o) => o.name === "Acme")).toHaveLength(1);

    // An address of the sample company's shows the not-found state, as for one never there.
    await page.goto(`/deals/${ayses[0].id}`);
    await expect(page.getByText("This deal doesn't exist.")).toBeVisible();

    await page.keyboard.press("Control+K");
    await page.keyboard.type("Northgate");
    await expect(page.getByText('No matches for "Northgate".')).toBeVisible();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Acme");
    await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(1);
  } finally {
    await lale.close();
  }
});

test("Ayşe renames her company, and the top bar shows the new name", async ({ page }) => {
  await page.goto("/");
  await expect(companyName(page)).toHaveText("Ordo Sample Wholesale");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Company settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Company settings" })).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit company" });
  await dialog.getByLabel("Name").fill("Ordo Toptan");
  await dialog.getByLabel("Tax number").fill("123 456 7890");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Company settings saved")).toBeVisible();
  await expect(companyName(page)).toHaveText("Ordo Toptan");
  await expect(page.getByText("1234567890")).toBeVisible();
});

test("a long email and website stay in their own columns at 1280 with the Copilot panel open", async ({ page }) => {
  const email = "info@ordosamplewholesaletradingcompany.example";
  const website = "ordosamplewholesaletradingcompany.example";
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/settings/company");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit company" });
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Website").fill(website);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Copilot", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Copilot" })).toBeVisible();

  const box = async (name: string) => (await page.getByRole("link", { name, exact: true }).boundingBox())!;
  const mail = await box(email);
  const site = await box(website);
  expect(mail.x + mail.width, "the email ends before the website begins").toBeLessThanOrEqual(site.x);
});

test("Ayşe removes Sam, who then sees the setup screen, and Lale adds him to hers", async ({ page, browser, baseURL }) => {
  const sam = await signedInAs(browser, baseURL!, "sam@ordo.local", "/deals");
  try {
    await expect(companyName(sam.page)).toHaveText("Ordo Toptan");

    await page.goto("/settings/company");
    const members = page.getByRole("region", { name: "Members" });
    await expect(members.getByText("You", { exact: true })).toBeVisible();
    await members.getByRole("button", { name: "Remove sam@ordo.local" }).click();
    const ask = page.getByRole("alertdialog", { name: "Remove sam@ordo.local?" });
    await ask.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Member removed")).toBeVisible();
    await expect(members.getByText("sam@ordo.local")).toHaveCount(0);

    // Sam's next request is turned away, and nothing of the company stays on his screen.
    await sam.page.getByRole("link", { name: "Organizations" }).click();
    await expect(sam.page.getByRole("heading", { level: 1, name: "Set up your company" })).toBeVisible();
    await expect(sam.page.getByText("Northgate Supply")).toHaveCount(0);

    const lale = await signedInAs(browser, baseURL!, "lale@ordo.local", "/settings/company");
    try {
      await lale.page.getByRole("button", { name: "Add member" }).click();
      const dialog = lale.page.getByRole("dialog", { name: "Add member" });
      await dialog.getByLabel("Email").fill("sam@ordo.local");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(lale.page.getByText("Member added")).toBeVisible();
    } finally {
      await lale.close();
    }

    await sam.page.reload();
    await expect(companyName(sam.page)).toHaveText(KUZEY);
    await sam.page.goto("/organizations");
    await expect(sam.page.getByRole("link", { name: "Acme", exact: true })).toHaveCount(1);
    await expect(sam.page.getByText("Northgate Supply")).toHaveCount(0);
  } finally {
    await sam.close();
  }
});
