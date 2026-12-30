// The theme in the account menu end to end: it turns the page, panels, dialogs and charts dark at
// once, the choice survives a reload with no flash of light, and choosing Light brings it back.
import type { Page } from "@playwright/test";
import { chooseTheme, expect, reseed, test } from "./fixtures";

test.beforeAll(() => reseed());

const LIGHT_PAGE = "rgb(240, 244, 245)";
const DARK = { page: "rgb(4, 35, 46)", panel: "rgb(0, 0, 0)", raised: "rgb(18, 56, 69)", grid: "#1c3d48" };

const menuItem = (page: Page, name: string) => page.getByRole("menu").getByRole("menuitemradio", { name });
const background = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);

test("the menu turns the page, a panel, a dialog and a chart dark, and back", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(menuItem(page, "Light")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  expect(await background(page, "body")).toBe(LIGHT_PAGE);

  await chooseTheme(page, "Dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background(page, "body")).toBe(DARK.page);
  expect(await background(page, ".panel")).toBe(DARK.panel);
  await expect(page.locator(".recharts-cartesian-grid-horizontal line").first()).toHaveAttribute("stroke", DARK.grid);
  expect(await page.locator("html").evaluate((el) => getComputedStyle(el).colorScheme)).toBe("dark");

  await page.getByRole("button", { name: "New deal", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(DARK.raised);
  await page.keyboard.press("Escape");

  await chooseTheme(page, "Light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await background(page, "body")).toBe(LIGHT_PAGE);
  await expect(page.locator(".recharts-cartesian-grid-horizontal line").first()).toHaveAttribute("stroke", "#e3eaec");
});

// Every chart whose hover draws a highlight: a line in `grid`, or a band in `mist-tint` with no
// outline. Given only a fill, Recharts adds its own stroke, `#ccc`, which framed the band in light
// grey on dark mode's black panels (Balance sheet, won and lost) and drew Profit and loss's line in it.
const HOVERS = [
  { path: "/", chart: 'section[aria-labelledby="revenue-heading"]', at: 0.6, kind: "line" },
  { path: "/", chart: 'section[aria-labelledby="wonlost-heading"]', at: 0.3, kind: "band" },
  { path: "/accounting/profit-and-loss", chart: 'section[aria-labelledby="profit-loss-chart"]', at: 0.5, kind: "line" },
  { path: "/accounting/balance-sheet", chart: "main", at: 0.3, kind: "band" },
  { path: "/accounting/accounts/cash", chart: 'section[aria-label="Balance"]', at: 0.6, kind: "line" },
] as const;
const HIGHLIGHT = {
  light: { line: { stroke: "#e3eaec" }, band: { fill: "#eef2f3", stroke: "none" } },
  dark: { line: { stroke: DARK.grid }, band: { fill: "#123642", stroke: "none" } },
};

for (const mode of ["light", "dark"] as const)
  test(`in ${mode} mode every chart's hover highlight is in the mode's own colours, with no outline`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem("ordo.theme", m), mode);
    const seen = [];
    let opened = "";
    for (const { path, chart, at, kind } of HOVERS) {
      if (path !== opened) await page.goto((opened = path));
      const surface = page.locator(chart).locator(".recharts-surface").first();
      await expect(surface).toBeVisible();
      await surface.scrollIntoViewIfNeeded();
      const box = (await surface.boundingBox())!;
      await surface.hover({ position: { x: box.width * at, y: box.height / 2 } });
      const cursor = page.locator(chart).locator(".recharts-tooltip-cursor");
      await expect(cursor).toHaveCount(1);
      const drawn = await cursor.evaluate((el) => ({ fill: el.getAttribute("fill"), stroke: el.getAttribute("stroke") }));
      seen.push({ path, chart, ...(kind === "line" ? { stroke: drawn.stroke } : drawn) });
    }
    expect(seen).toEqual(HOVERS.map(({ path, chart, kind }) => ({ path, chart, ...HIGHLIGHT[mode][kind] })));
  });

// The won-and-lost tooltip: its rows are in the ink in both modes (the series' Sea Green on white
// was about 1.9:1 and Raspberry 3.6:1), Won first as in the legend, with no space before the colon,
// and its counts in JetBrains Mono.
const INK = { light: "rgb(7, 59, 76)", dark: "rgb(205, 216, 219)" };

async function wonLostRows(page: Page) {
  await page.goto("/");
  const chart = page.locator('section[aria-labelledby="wonlost-heading"]');
  const surface = chart.locator(".recharts-surface").first();
  await expect(surface).toBeVisible();
  await surface.scrollIntoViewIfNeeded();
  const box = (await surface.boundingBox())!;
  await surface.hover({ position: { x: box.width * 0.3, y: box.height / 2 } });
  const rows = chart.locator(".recharts-tooltip-item");
  await expect(rows).toHaveCount(2);
  return rows.evaluateAll((items) => items.map((i) => ({ text: i.textContent!.replace(/\d+/, "N"), color: getComputedStyle(i).color, mono: getComputedStyle(i).fontFamily.includes("JetBrains Mono") })));
}

for (const mode of ["light", "dark"] as const)
  test(`in ${mode} mode the won-and-lost tooltip lists Won then Lost, in ink`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem("ordo.theme", m), mode);
    expect(await wonLostRows(page)).toEqual(["Won: N", "Lost: N"].map((text) => ({ text, color: INK[mode], mono: true })));
  });

test.describe("in Turkish", () => {
  test.use({ locale: "tr-TR" });

  test("the won-and-lost tooltip keeps the legend's order", async ({ page }) => {
    expect((await wonLostRows(page)).map((r) => r.text)).toEqual(["Kazanıldı: N", "Kaybedildi: N"]);
  });
});

test("the Copilot panel is dark in dark mode, with light text", async ({ page }) => {
  await page.goto("/");
  await chooseTheme(page, "Dark");
  await page.getByRole("button", { name: "Copilot", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Copilot" });
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(DARK.panel);
  await panel.getByRole("textbox", { name: "Ask Copilot" }).fill("Which deals closed this month?");
  await page.keyboard.press("Enter");
  await expect(panel.getByText(/deals closed this month\.$/)).toBeVisible();
  // The answer's text is light on the black panel.
  const ink = await panel.getByText(/deals closed this month\.$/).evaluate((el) => getComputedStyle(el).color);
  expect(ink).not.toBe("rgb(7, 59, 76)");
});

test("Import records is dark in dark mode: its panels, the preview and its chips", async ({ page }) => {
  await page.goto("/import");
  await chooseTheme(page, "Dark");
  await page.getByRole("radio", { name: "Paste the rows" }).click();
  await page.getByLabel("Rows to import").fill("Name,Website\nTheme Check Ltd,theme.example\n");
  await page.getByRole("button", { name: "Read the data" }).click();
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("table", { name: "Preview" })).toBeVisible();
  expect(await preview.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(DARK.panel);
  const chip = preview.getByRole("table", { name: "Preview" }).getByText("To add", { exact: true });
  // The chip's text is light, not Midnight, on its dark tint.
  expect(await chip.evaluate((el) => getComputedStyle(el).color)).not.toBe("rgb(7, 59, 76)");
  expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgb(255, 255, 255)");
});

test("after a reload the page is dark before the app's own script runs, and a new page opens dark", async ({ page, context }) => {
  await page.goto("/deals");
  await chooseTheme(page, "Dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // The app's script answers with nothing, so only index.html can have set the mode.
  await page.route("**/src/main.tsx", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.locator("html").evaluate((el) => el.style.colorScheme)).toBe("dark");
  await page.unroute("**/src/main.tsx");

  const other = await context.newPage();
  await other.goto("/contacts");
  await expect(other.getByRole("heading", { level: 1, name: "Contacts" })).toBeVisible();
  await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background(other, "body")).toBe(DARK.page);
  await other.getByRole("button", { name: "Account menu" }).click();
  await expect(menuItem(other, "Dark")).toHaveAttribute("aria-checked", "true");
  await other.close();
});

test("with storage blocked, index.html still sets the mode the tab saved, before the app's script runs", async ({ page }) => {
  // Storage throws, as with blocked site data; the mode lives only in the tab's window.name,
  // where theme.ts saves it next to the language. index.html must read it the same way.
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    window.name = "ordo.lang=en;ordo.theme=dark";
  });
  await page.route("**/src/main.tsx", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/deals");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.locator("html").evaluate((el) => el.style.colorScheme)).toBe("dark");
});

test("the menu works with the keyboard alone, without a reload", async ({ page }) => {
  await page.goto("/organizations");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
  const button = page.getByRole("button", { name: "Account menu" });
  await page.locator("body").focus();
  for (let i = 0; i < 40 && !(await button.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(button).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  // Opened from the keyboard, the menu puts focus on its first item.
  await expect(menuItem(page, "Light")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menuItem(page, "Dark")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(menuItem(page, "Dark")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
});
