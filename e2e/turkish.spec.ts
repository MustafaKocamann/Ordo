// Ordo in a Turkish browser. The console fixture stays on, so any React error fails a test.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { apiPost, authHeaders, chooseTheme, expect, reseed, signInAsLale, test, unique } from "./fixtures";
import type { Page } from "@playwright/test";
import { ROOT } from "./global-setup";

test.use({ locale: "tr-TR" });
test.beforeAll(() => reseed());

test("a Turkish browser opens Ordo in Turkish, and the choice can be changed", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  const switcher = page.getByRole("radiogroup", { name: "Dil" });
  await expect(switcher.getByRole("radio", { name: "Türkçe" })).toHaveAttribute("aria-checked", "true");
  // Each option is read in its own language by a screen reader.
  await expect(switcher.getByRole("radio", { name: "Türkçe" })).toHaveAttribute("lang", "tr");
  await expect(switcher.getByRole("radio", { name: "English" })).toHaveAttribute("lang", "en");
  await expect(page.getByRole("navigation", { name: "Bölümler" }).getByRole("link", { name: "Panel" })).toBeVisible();

  await switcher.getByRole("radio", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name: "English" })).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("the account menu reads Hesap menüsü / Tema / Açık / Koyu / Sistem, and Koyu turns the page dark without leaving Turkish", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Hesap menüsü" }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toContainText("Tema");
  await expect(menu.getByRole("menuitemradio")).toHaveText(["Açık", "Koyu", "Sistem"]);
  await expect(menu.getByRole("menuitemradio", { name: "Açık" })).toHaveAttribute("aria-checked", "true");
  await expect(menu.getByRole("menuitem", { name: "Çıkış yap" })).toBeVisible();
  await page.keyboard.press("Escape");

  await chooseTheme(page, "Koyu", "Hesap menüsü");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expect(page.getByRole("heading", { level: 1, name: "Panel" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Hesap menüsü" }).click();
  await expect(page.getByRole("menu").getByRole("menuitemradio", { name: "Koyu" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
});

test("a card picked up with the keyboard is announced in Turkish", async ({ page }) => {
  await page.goto("/pipeline");
  const card = page.getByTestId("deal-card").first();
  await card.focus();
  await page.keyboard.press("Space");
  await expect(page.locator('[id^="DndLiveRegion"]')).toHaveText(/^Taşınıyor:/);
  await page.keyboard.press("Escape");
});

/**
 * English catalog keys of two words or more, without placeholders: none should show on a Turkish
 * screen. A key whose Turkish is the same text, like the "Ctrl K" hint, is left out.
 */
const CATALOG = JSON.parse(readFileSync(join(ROOT, "frontend", "src", "locales", "tr.json"), "utf8")) as Record<string, string>;
const ENGLISH = Object.keys(CATALOG).filter((k) => !k.includes("{{") && k.trim().split(/\s+/).length >= 2 && CATALOG[k] !== k);

// One test per screen, so each stays well inside the 30-second test limit. ":deal" is the first deal's page,
// headed with the deal's name.
const SCREENS = [
  ["/", "Panel"],
  ["/pipeline", "Satış hattı"],
  ["/deals", "Fırsatlar"],
  ["/contacts", "Kişiler"],
  ["/organizations", "Kuruluşlar"],
  ["/products?show=all", "Ürünler"],
  ["/products/14", null],
  ["/quotes", "Teklifler"],
  ["/quotes/1", null],
  ["/quotes/new", "Yeni teklif"],
  ["/invoices", "Faturalar"],
  ["/invoices/3", null],
  ["/bills", "Gider faturaları"],
  ["/bills/5", null],
  ["/accounting/profit-and-loss", "Kâr ve zarar"],
  ["/accounting/balance-sheet", "Bilanço"],
  ["/accounting/journal", "Yevmiye defteri"],
  ["/accounting/aged-balances", "Yaşlandırılmış bakiyeler"],
  ["/accounting/accounts/cash", "Kasa"],
  ["/deals/:deal", ":deal"],
  ["/organizations/1", null],
  ["/contacts/1", null],
  ["/invoices/new", "Yeni fatura"],
  ["/settings/company", "Şirket ayarları"],
  ["/import", "Kayıtları içe aktar"],
] as const;

/** Every text on the page, its labels, placeholders and titles included. */
const textsOn = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      if (text) out.push(text);
    }
    for (const el of document.querySelectorAll("[aria-label], [placeholder], [title]"))
      for (const a of ["aria-label", "placeholder", "title"]) if (el.getAttribute(a)) out.push(el.getAttribute(a)!);
    return out;
  });

for (const [screen, screenHeading] of SCREENS)
  test(`${screen} opens in Turkish`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const deal = (await (await page.request.get("http://127.0.0.1:8001/api/deals", { headers: authHeaders() })).json())[0];
    const path = screen.replace(":deal", String(deal.id));
    const heading = screenHeading === ":deal" ? deal.name : screenHeading;
    await page.goto(path);
    if (heading) await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    else await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByText(/Yükleniyor/)).toHaveCount(0);
    const texts = await textsOn(page);
    expect(texts.filter((x) => ENGLISH.includes(x)), `English left on ${path}`).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll on ${path}`).toBeLessThanOrEqual(0);
  });

test("the setup screen opens in Turkish, in light and in dark mode", async ({ page }) => {
  await signInAsLale(page, { email: "E-posta", password: "Parola", button: "Giriş yap" });
  for (const theme of ["Açık", "Koyu"]) {
    await expect(page.getByRole("heading", { level: 1, name: "Şirketinizi kurun" })).toBeVisible();
    expect((await textsOn(page)).filter((x) => ENGLISH.includes(x)), `English left on the setup screen (${theme})`).toEqual([]);
    await page.getByRole("button", { name: "Şirket oluştur" }).click();
    await expect(page.getByText("Bir ad girin")).toBeVisible();
    if (theme === "Açık") {
      // The setup screen has no account menu: the theme comes from what this browser saved.
      await page.evaluate(() => localStorage.setItem("ordo.theme", "dark"));
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    }
  }
});

test("the follow-up from Recent activity can be ticked and unticked", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("region", { name: "Son etkinlikler" }).getByTestId("recent-item").filter({ hasText: "60-day" }).getByRole("link").first().click();
  const timeline = page.getByRole("region", { name: "Zaman çizelgesi" });
  const box = timeline.getByRole("checkbox", { name: /60-day.*tamamlandı olarak işaretle/ });
  await box.click();
  await expect(box).toBeChecked();
  await expect(timeline.getByText(/^Tamamlandı · /)).toBeVisible();
  await box.click();
  await expect(box).not.toBeChecked();
  await expect(page.getByText("Bu sayfada bir sorun oluştu.")).toHaveCount(0);
});

test("a duplicate organization name is refused in Turkish", async ({ page }) => {
  await page.goto("/organizations");
  await page.getByRole("button", { name: "Yeni kuruluş" }).click();
  const dialog = page.getByRole("dialog", { name: "Yeni kuruluş" });
  await dialog.getByLabel(/^Ad/).fill("Corbel Packaging");
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog.getByText("Bu adda bir kuruluş zaten var")).toBeVisible();
});

test("a new deal in Turkish shows Turkish money and dates", async ({ page }) => {
  const name = unique("Türk fırsatı");
  await page.goto("/deals");
  await page.getByRole("button", { name: "Yeni fırsat" }).click();
  const dialog = page.getByRole("dialog", { name: "Yeni fırsat" });
  await dialog.getByLabel(/^Ad/).fill(name);
  await dialog.getByLabel(/^Kuruluş/).fill("Corbel");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await dialog.getByLabel(/^Kapanış tarihi/).fill("2026-12-15");
  await dialog.getByLabel(/^Tutar/).fill("12500");
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("searchbox", { name: "Fırsatlarda ara" }).fill(name);
  const row = page.locator("tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("$12.500");
  await expect(row).toContainText("15 Ara 2026");
});

test("the Copilot panel reads in Turkish and answers a Turkish question", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Copilot", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Copilot" });
  await expect(panel.getByRole("button", { name: "Yeni sohbet" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Copilot'u kapat" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Gönder" })).toBeVisible();
  await panel.getByRole("textbox", { name: "Copilot'a sorun" }).fill("Bu ay hangi fırsatlar kapandı?");
  await page.keyboard.press("Enter");
  await expect(panel.getByText(/^Bu ay \d+ fırsat kapandı\.$/)).toBeVisible();
  await expect(panel.getByText(/^Fırsatlar listelendi · Kapanmış · /)).toBeVisible();
});

test("search finds İstanbul with a plain i", async ({ page }) => {
  const org = await apiPost<{ name: string }>(page, "/organizations", { name: unique("İstanbul Lojistik") });
  await page.goto("/organizations");
  await page.getByRole("searchbox", { name: "Kuruluşlarda ara" }).fill("istanbul lojistik");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("link", { name: org.name })).toBeVisible();
});
