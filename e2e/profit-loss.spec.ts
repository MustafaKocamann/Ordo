// Profit and loss end to end, signed in to the sample company on 18 Nov 2026: the chart's 12 months,
// the table adding up, Revenue's link opening the Journal on exactly the entries behind it, the
// period control by keyboard, and the page in Turkish and in dark mode. The console fixture fails
// any test on a console error.
import type { Locator, Page } from "@playwright/test";
import { expect, reseed, test } from "./fixtures";

test.beforeAll(() => reseed());

const PATH = "/accounting/profit-and-loss";

/** "$12,500", "-$1,200" or "$1,234.56" as cents. */
function cents(text: string): number {
  const n = Number(text.replace(/[^\d.-]/g, ""));
  return Math.round(n * 100);
}

/** What `money()` shows for an amount in cents: whole dollars, half a dollar rounding up. */
const dollars = (c: number) => Math.floor((c + 50) / 100);

/** The period's table, named by its caption (the period's name). */
const table = (page: Page, name: string | RegExp) =>
  page.getByRole("table", { name });

/** A row's cells (this period, the period before, the change), found by the row's name. */
const row = (t: Locator, name: string) =>
  t
    .locator("tr", {
      has: t.page().getByRole("rowheader", { name, exact: true }),
    })
    .locator("td");

const periodName = (page: Page) => page.locator("main p[aria-live='polite']");

async function open(page: Page, query = "") {
  await page.goto(`${PATH}${query}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Profit and loss" }),
  ).toBeVisible();
}

test("the chart shows the last 12 months, each with revenue and expenses", async ({
  page,
}) => {
  await open(page);
  const chart = page.locator('section[aria-labelledby="profit-loss-chart"]');
  await expect(
    chart.getByRole("heading", { level: 2, name: "Last 12 months" }),
  ).toBeVisible();
  await expect(chart.locator(".recharts-surface")).toBeVisible();
  await expect(
    chart.locator(".recharts-xAxis .recharts-cartesian-axis-tick"),
  ).toHaveCount(12);
  // The money axis has round ticks, as the dashboard's and a ledger's do, with $0 among them for
  // the line at zero: not the data's own top and bottom ($21.3k, -$8.6k).
  const ticks = await chart
    .locator(".recharts-yAxis-tick-labels text")
    .allTextContents();
  expect(ticks.length, "the money axis has ticks").toBeGreaterThan(2);
  expect(ticks).toContain("$0");
  for (const tick of ticks) expect(tick, "a round tick").toMatch(/^-?\$\d+k?$/);
  // The chart's text alternative holds the same 12 months, December 2025 to November 2026.
  await expect(
    chart.getByText(
      "Revenue, expenses and profit by month from December 2025 to November 2026.",
    ),
  ).toBeAttached();
  const months = chart.locator(".sr-only tbody tr");
  await expect(months).toHaveCount(12);
  await expect(months.first().locator("th, td").first()).toHaveText(
    "December 2025",
  );
  await expect(months.last().locator("th, td").first()).toHaveText(
    "November 2026",
  );
  // A year with shape: every month earned and spent something, and its profit is the difference.
  for (const m of await months.all()) {
    const [month, revenue, expenses, profit] = await m
      .locator("th, td")
      .allTextContents();
    expect(cents(revenue), `${month}'s revenue`).toBeGreaterThan(0);
    expect(cents(expenses), `${month}'s expenses`).toBeGreaterThan(0);
    expect(
      Math.abs(cents(profit) - (cents(revenue) - cents(expenses))),
      `${month}'s profit`,
    ).toBeLessThanOrEqual(100);
  }
});

test("hovering a month shows its categories, and clicking it shows that month", async ({
  page,
}) => {
  await open(page);
  await expect(periodName(page)).toHaveText("November 2026 so far");
  const surface = page.locator(
    'section[aria-labelledby="profit-loss-chart"] .recharts-surface',
  );
  const box = (await surface.boundingBox())!;
  // The first of 12 bands starts after the 64px axis, so 4% of the rest is in December's.
  const december = { x: 64 + (box.width - 64) * 0.04, y: box.height / 2 };
  // The chart learns which month is under the pointer as it moves there, as a person's mouse
  // does: the click comes once the tooltip shows December, not before the chart knows it.
  await surface.hover({ position: december });
  const tooltip = page.locator(".recharts-tooltip-wrapper");
  await expect(tooltip.getByText("December 2025")).toBeVisible();
  // Each category with an amount that month, under Revenue, and none without one.
  await expect(tooltip.getByText("Rent: $4,500")).toBeVisible();
  await expect(tooltip.getByText("Raw materials: $3,200")).toBeVisible();
  await expect(tooltip.getByText(/^Shipping:/)).toHaveCount(0);
  await surface.click({ position: december });
  await expect(page).toHaveURL(/\?period=month&at=2025-12$/);
  await expect(periodName(page)).toHaveText("December 2025");
  await expect(table(page, "December 2025")).toBeVisible();
});

test("the table adds up: Total expenses is the sum of the categories, and Profit is Revenue less it", async ({
  page,
}) => {
  for (const [query, name] of [
    ["", "November 2026 so far"],
    ["?period=quarter&at=2026-Q3", "Q3 2026"],
    ["?period=year&at=2026", "2026 so far"],
  ] as const) {
    await open(page, query);
    const t = table(page, name);
    await expect(t).toBeVisible();
    // Revenue, the totals and Profit stand out; a category and the margin are in the regular weight.
    const weight = (name: string) =>
      t
        .getByRole("rowheader", { name, exact: true })
        .evaluate((th) => Number(getComputedStyle(th).fontWeight));
    for (const strong of ["Revenue", "Total expenses", "Profit"])
      expect(await weight(strong), `${strong} is bold`).toBeGreaterThanOrEqual(
        600,
      );
    // Revenue's amount is a link, and as bold as its row (a link's own weight is 500).
    const revenueLink = row(t, "Revenue").first().getByRole("link");
    expect(
      await revenueLink.evaluate((a) => Number(getComputedStyle(a).fontWeight)),
      "Revenue's link is bold",
    ).toBeGreaterThanOrEqual(600);
    for (const plain of ["Rent", "Profit margin"])
      expect(await weight(plain), `${plain} is regular`).toBe(400);
    // Both amount columns: the period and the period before.
    for (const col of [0, 1]) {
      const revenue = cents(await row(t, "Revenue").nth(col).innerText());
      const total = cents(await row(t, "Total expenses").nth(col).innerText());
      const profit = cents(await row(t, "Profit").nth(col).innerText());
      // The categories are the Expenses group's rows between its heading and Total expenses.
      const lines = t.locator("tbody").nth(1).locator("tr");
      const count = await lines.count();
      expect(count, `${name}: at least one category`).toBeGreaterThan(2);
      let categories = 0;
      for (let i = 1; i < count - 1; i++)
        categories += cents(
          await lines.nth(i).locator("td").nth(col).innerText(),
        );
      // Each figure is rounded to the dollar on its own, so the sums may be a dollar out for each row.
      expect(
        Math.abs(categories - total),
        `${name}, column ${col}: the categories add up to Total expenses`,
      ).toBeLessThanOrEqual((count - 2) * 100);
      expect(
        Math.abs(revenue - total - profit),
        `${name}, column ${col}: Profit is Revenue less Total expenses`,
      ).toBeLessThanOrEqual(200);
    }
  }
});

test("Revenue's link opens the Journal on the revenue account and the period's dates, and its entries add up to the figure", async ({
  page,
}) => {
  await open(page, "?period=quarter&at=2026-Q3");
  const figure = row(table(page, "Q3 2026"), "Revenue").first();
  const shown = await figure.innerText();
  await figure.getByRole("link").click();
  await expect(page).toHaveURL(
    /\/accounting\/journal\?account=revenue&from=2026-07-01&to=2026-09-30$/,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Journal" }),
  ).toBeVisible();
  await expect(page.getByLabel("Account", { exact: true })).toHaveValue(
    "revenue",
  );
  await expect(page.getByLabel("From")).toHaveValue("2026-07-01");
  await expect(page.getByLabel("To")).toHaveValue("2026-09-30");
  await expect(page.getByText(/^Showing \d+ of \d+$/)).toBeVisible();
  const more = page.getByRole("button", { name: "Show more" });
  while (await more.isVisible()) await more.click();
  const status = (
    await page.getByText(/^Showing \d+ of \d+$/).innerText()
  ).match(/(\d+) of (\d+)/)!;
  expect(status[1], "every entry is shown").toBe(status[2]);

  // Each entry's Revenue line: a credit adds to revenue and a debit (a reversal) takes it away.
  let total = 0;
  for (const entry of await page.getByRole("article").all()) {
    const line = entry.locator("tr", {
      has: page.getByRole("rowheader", { name: "Revenue", exact: true }),
    });
    await expect(
      line,
      `${await entry.getAttribute("aria-label")} has a Revenue line`,
    ).toHaveCount(1);
    const [debit, credit] = await line.locator("td").allInnerTexts();
    total += (credit ? cents(credit) : 0) - (debit ? cents(debit) : 0);
  }
  expect(total).toBeGreaterThan(0);
  expect(dollars(total), `the Journal's entries add up to ${shown}`).toBe(
    dollars(cents(shown)),
  );
});

test("Month, Quarter, Year, Earlier and Later work by keyboard, and Later at the current period keeps its focus", async ({
  page,
}) => {
  await open(page);
  const group = page.getByRole("group", { name: "Period" });
  const kind = (name: string) =>
    group.getByRole("button", { name, exact: true });
  const earlier = page.getByRole("button", { name: "Earlier" });
  const later = page.getByRole("button", { name: "Later" });
  await expect(kind("Month")).toHaveAttribute("aria-pressed", "true");
  await expect(later).toHaveAttribute("aria-disabled", "true");

  await kind("Month").focus();
  await page.keyboard.press("Tab");
  await expect(kind("Quarter")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?period=quarter&at=2026-Q4$/);
  await expect(kind("Quarter")).toHaveAttribute("aria-pressed", "true");
  await expect(periodName(page)).toHaveText("Q4 2026 so far");
  await expect(kind("Quarter")).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(kind("Year")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/\?period=year&at=2026$/);
  await expect(periodName(page)).toHaveText("2026 so far");
  await expect(table(page, "2026 so far")).toBeVisible();

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(kind("Month")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?period=month&at=2026-11$/);
  await expect(periodName(page)).toHaveText("November 2026 so far");

  // Earlier twice, by Enter and by Space, then back with Later.
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(earlier).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?period=month&at=2026-10$/);
  await expect(periodName(page)).toHaveText("October 2026");
  await expect(later).not.toHaveAttribute("aria-disabled");
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/\?period=month&at=2026-09$/);
  await expect(table(page, "September 2026")).toBeVisible();
  await expect(earlier).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(later).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?period=month&at=2026-10$/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?period=month&at=2026-11$/);
  await expect(periodName(page)).toHaveText("November 2026 so far");
  await expect(later).toHaveAttribute("aria-disabled", "true");
  // Only its arrow is dimmed: the button, and so its focus ring, stays at full strength.
  await expect(later).toHaveCSS("opacity", "1");
  await expect(later.locator("svg")).toHaveCSS("opacity", "0.4");
  await expect(later).toBeFocused();

  // At the current period a press does nothing, and the focus stays on Later.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/\?period=month&at=2026-11$/);
  await expect(periodName(page)).toHaveText("November 2026 so far");
  await expect(later).toBeFocused();
});

for (const mode of ["light", "dark"] as const)
  test(`the chart's colours come from the brand in ${mode} mode`, async ({
    page,
  }) => {
    await page.addInitScript(
      (m) => localStorage.setItem("ordo.theme", m),
      mode,
    );
    await open(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    const chart = page.locator('section[aria-labelledby="profit-loss-chart"]');
    await expect(chart.locator(".recharts-surface")).toBeVisible();
    // Revenue in Sea Green and Expenses in Raspberry in both modes; Profit's line in the ink.
    const fills = await chart
      .locator(".recharts-bar")
      .evaluateAll((bars) =>
        bars.map((b) => b.querySelector("path")?.getAttribute("fill")),
      );
    expect(fills).toEqual(["#06d6a0", "#ef476f"]);
    const ink = mode === "light" ? "#073b4c" : "#cdd8db";
    await expect(
      chart.locator(".recharts-line path.recharts-curve"),
    ).toHaveAttribute("stroke", ink);
    // The panel follows the mode, and the tooltip's words are in its own ink, not the series' colours.
    const surface = chart.locator(".recharts-surface");
    const box = (await surface.boundingBox())!;
    await surface.hover({
      position: { x: 64 + (box.width - 64) * 0.5, y: box.height / 2 },
    });
    const tooltip = chart.locator(".recharts-tooltip-wrapper");
    await expect(tooltip.getByText(/^Profit: /)).toBeVisible();
    const colours = await tooltip
      .locator("p")
      .evaluateAll((ps) => [
        ...new Set(ps.map((p) => getComputedStyle(p).color)),
      ]);
    expect(colours, "one ink for every line of the tooltip").toHaveLength(1);
  });

test.describe("in Turkish, in dark mode", () => {
  test.use({ locale: "tr-TR" });

  test("the page's words, the period control and the table are Turkish, and nothing scrolls sideways", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("ordo.theme", "dark"));
    await page.goto(PATH);
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(
      page.getByRole("heading", { level: 1, name: "Kâr ve zarar" }),
    ).toBeVisible();
    await expect(page.getByText(/^Gelir fatura gönderildiğinde/)).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Son 12 ay" }),
    ).toBeVisible();

    const group = page.getByRole("group", { name: "Dönem" });
    await expect(group.getByRole("button")).toHaveText(["Ay", "Çeyrek", "Yıl"]);
    await expect(
      page.getByRole("button", { name: "Önceki dönem" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sonraki dönem" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(periodName(page)).toHaveText("Kasım 2026 (şimdiye kadar)");

    const t = table(page, "Kasım 2026 (şimdiye kadar)");
    await expect(t).toBeVisible();
    for (const name of ["Gelir", "Toplam gider", "Kâr", "Kâr marjı"])
      await expect(
        t.getByRole("rowheader", { name, exact: true }),
      ).toBeVisible();
    await expect(
      t.getByRole("rowheader", { name: "Giderler", exact: true }),
    ).toBeVisible();
    await expect(
      t.getByRole("columnheader", { name: "Şimdiye kadarki değişim" }),
    ).toBeVisible();
    await expect(
      t.getByRole("columnheader", { name: "Ekim 2026" }),
    ).toBeVisible();

    await group.getByRole("button", { name: "Çeyrek" }).click();
    await expect(periodName(page)).toHaveText("2026 4. çeyrek (şimdiye kadar)");
    await page.getByRole("button", { name: "Önceki dönem" }).click();
    await expect(periodName(page)).toHaveText("2026 3. çeyrek");
    await expect(
      table(page, "2026 3. çeyrek").getByRole("columnheader", {
        name: "Değişim",
        exact: true,
      }),
    ).toBeVisible();

    // The panel is dark, and the page fits its width.
    const panel = page.locator('section[aria-labelledby="profit-loss-chart"]');
    const background = await panel.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    const [r, g, b] = background.match(/\d+/g)!.map(Number);
    expect(
      r + g + b,
      `the panel's background ${background} is dark`,
    ).toBeLessThan(200);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
