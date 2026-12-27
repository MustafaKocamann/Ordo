// Signs Ayşe in through the sign-in screen once, and saves the session for every spec to start with.
import { expect, reseed, signIn, test } from "./fixtures";
import { AUTH_FILE } from "./global-setup";

// Every screen the specs open. The dev server compiles a route's modules on its first request
// (a cold /deals took 25 s once), so the setup visits each one before any spec runs, and no test
// pays for the compile out of its own 30 seconds. The ids are the sample data's, just reseeded.
const SCREENS = [
  "/pipeline",
  "/deals",
  "/deals/1",
  "/contacts",
  "/contacts/1",
  "/organizations",
  "/organizations/1",
  "/products",
  "/products/1",
  "/quotes",
  "/quotes/new",
  "/quotes/8",
  "/bills",
  "/bills/1",
  "/invoices",
  "/invoices/new",
  "/invoices/1",
  "/accounting",
  "/accounting/profit-and-loss",
  "/accounting/balance-sheet",
  "/accounting/journal",
  "/accounting/aged-balances",
  "/accounting/accounts/cash",
  "/settings/company",
  "/import",
];

// The warm-up has its own limit: the compiles it pays for took 25 s here, and on a slower machine
// they'd pass the 30 seconds every other test gets.
test.setTimeout(120_000);

test("sign in as Ayşe", async ({ page }) => {
  reseed();
  await page.goto("/");
  await signIn(page, "ayse@ordo.local");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  for (const path of SCREENS) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
  }
  // Only the session: a saved language or theme would follow every spec, Turkish ones included.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key !== "ordo.session") localStorage.removeItem(key);
  });
  await page.context().storageState({ path: AUTH_FILE });
});
