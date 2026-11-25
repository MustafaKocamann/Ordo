// Signs Ayşe in through the sign-in screen once, and saves the session for every spec to start with.
import { expect, reseed, signIn, test } from "./fixtures";
import { AUTH_FILE } from "./global-setup";

test("sign in as Ayşe", async ({ page }) => {
  reseed();
  await page.goto("/");
  await signIn(page, "ayse@ordo.local");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  // Only the session: a saved language or theme would follow every spec, Turkish ones included.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key !== "ordo.session") localStorage.removeItem(key);
  });
  await page.context().storageState({ path: AUTH_FILE });
});
