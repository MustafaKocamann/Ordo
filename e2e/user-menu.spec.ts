// The user menu: who is signed in, and the theme with Light, Dark and System. Signing out from it
// is in sign-in.spec.ts.
import type { Page } from "@playwright/test";
import { chooseTheme, expect, reseed, test } from "./fixtures";

test.beforeAll(() => reseed());

const html = (page: Page) => page.locator("html");

test("shows the person, and Dark applies at once and is still there after a reload", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Account menu" });
  await expect(button).toHaveText("AD");
  await button.click();
  await expect(page.getByRole("menu")).toContainText("Ayşe Demir");
  await expect(page.getByRole("menu")).toContainText("ayse@ordo.local");
  await page.keyboard.press("Escape");

  await chooseTheme(page, "Dark");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await chooseTheme(page, "Light");
});

test("System follows the device, without a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/deals");
  await expect(page.getByRole("heading", { level: 1, name: "Deals" })).toBeVisible();
  await expect(html(page)).toHaveAttribute("data-theme", "light");

  await chooseTheme(page, "System");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);

  // Before the first paint too: index.html works System out from the device.
  await page.route("**/src/main.tsx", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});
