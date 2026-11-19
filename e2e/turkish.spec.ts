// Ordo in a Turkish browser. The console fixture stays on, so any React error fails a test.
import { expect, reseed, test } from "./fixtures";

test.use({ locale: "tr-TR" });
test.beforeAll(() => reseed());

test("a Turkish browser opens Ordo in Turkish, and the choice can be changed", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  const switcher = page.getByRole("radiogroup", { name: "Dil" });
  await expect(switcher.getByRole("radio", { name: "Türkçe" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("navigation", { name: "Bölümler" }).getByRole("link", { name: "Panel" })).toBeVisible();

  await switcher.getByRole("radio", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name: "English" })).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("a card picked up with the keyboard is announced in Turkish", async ({ page }) => {
  await page.goto("/pipeline");
  const card = page.getByTestId("deal-card").first();
  await card.focus();
  await page.keyboard.press("Space");
  await expect(page.locator('[id^="DndLiveRegion"]')).toHaveText(/^Taşınıyor:/);
  await page.keyboard.press("Escape");
});
