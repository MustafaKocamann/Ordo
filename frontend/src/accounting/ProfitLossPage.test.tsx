import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, status, type FakeRequest } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { MonthFigures } from "./profitLoss";

afterEach(() => {
  cleanup();
  stopAuth();
  vi.unstubAllGlobals();
  applyLanguage("en");
  localStorage.clear();
  focusManager.setFocused(undefined);
});

const FAILED = status(500, {
  error: { code: "server_error", message: "Something went wrong. Try again.", fields: {} },
});

/** The books by month, in cents; a month not here has nothing. Today is 18 November 2026. */
const BOOKS: Record<string, { revenue: number; expenses: Record<string, number> }> = {
  "2026-11": { revenue: 1_250_000, expenses: { rent: 300_000, software: 50_000 } },
  "2026-10": { revenue: 1_000_000, expenses: { rent: 300_000, shipping: 100_000 } },
  "2026-08": { revenue: 0, expenses: { rent: 300_000 } },
  "2026-07": { revenue: 400_000, expenses: { rent: 300_000 } },
  "2025-11": { revenue: 800_000, expenses: { rent: 250_000 } },
};
const CATEGORIES = [
  "inventory",
  "raw_materials",
  "shipping",
  "utilities",
  "rent",
  "software",
  "equipment",
  "professional_services",
  "office_supplies",
  "other",
];

const params = (r: FakeRequest) => new URL(r.path, "http://ordo.test").searchParams;

/** Every month from `from` to `to`, as the endpoint answers: all ten categories, zeros included. */
function answer(books: typeof BOOKS, r: FakeRequest): MonthFigures[] {
  const from = params(r).get("from")!;
  const to = params(r).get("to")!;
  const months: MonthFigures[] = [];
  for (let y = +from.slice(0, 4), m = +from.slice(5); `${y}-${String(m).padStart(2, "0")}` <= to;) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    const book = books[month];
    months.push({
      month,
      revenue_cents: book?.revenue ?? 0,
      expenses: Object.fromEntries(CATEGORIES.map((c) => [c, book?.expenses[c] ?? 0])),
    });
    [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  }
  return months;
}

const books =
  (b = BOOKS) =>
  (r: FakeRequest) =>
    answer(b, r);

const plRequests = (requests: FakeRequest[]) =>
  requests
    .filter((r) => r.path.startsWith("/accounting/profit-and-loss"))
    .map((r) => [params(r).get("from"), params(r).get("to")]);

/** The table for the period named in its caption. */
const table = (name: string) => screen.findByRole("table", { name });

/** A line of the table: its name, then each cell's text. */
function line(t: HTMLElement, name: string) {
  const header = within(t).getByRole("rowheader", { name });
  return [...header.closest("tr")!.querySelectorAll("th, td")].map((c) => c.textContent);
}

const location = (router: ReturnType<typeof renderApp>) => router.state.location.search;

async function comeBackToTheTab() {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

describe("Profit and loss", () => {
  it("opens on this month so far, against last month, with the change rules", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss");
    const t = await table("November 2026 so far");
    expect(
      within(t)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["November 2026 so far", "October 2026", "Change so far"]);
    expect(line(t, "Revenue")).toEqual(["Revenue", "$12,500", "$10,000", "+25%"]);
    expect(line(t, "Shipping")).toEqual(["Shipping", "$0", "$1,000", "-100%"]);
    expect(line(t, "Rent")).toEqual(["Rent", "$3,000", "$3,000", "0%"]);
    expect(line(t, "Software")).toEqual(["Software", "$500", "$0", "New"]);
    expect(line(t, "Total expenses")).toEqual(["Total expenses", "$3,500", "$4,000", "-13%"]);
    expect(line(t, "Profit")).toEqual(["Profit", "$9,000", "$6,000", "+$3,000"]);
    expect(line(t, "Profit margin")).toEqual(["Profit margin", "72%", "60%", "+12 pts"]);
  });

  it("writes a change of one point in the singular", async () => {
    fakeServer({
      "GET /accounting/profit-and-loss": books({
        "2026-11": { revenue: 1_000_000, expenses: { rent: 300_000 } },
        "2026-10": { revenue: 1_000_000, expenses: { rent: 310_000 } },
      }),
    });
    renderApp("/accounting/profit-and-loss");
    const t = await table("November 2026 so far");
    expect(line(t, "Profit margin")).toEqual(["Profit margin", "70%", "69%", "+1 pt"]);
  });

  it("lists only the categories with an amount in either period, in the chart of accounts' order", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss");
    const t = await table("November 2026 so far");
    const names = within(t)
      .getAllByRole("rowheader")
      .map((h) => h.textContent);
    expect(names).toEqual([
      "Revenue",
      "Expenses",
      "Shipping",
      "Rent",
      "Software",
      "Total expenses",
      "Profit",
      "Profit margin",
    ]);
  });

  it("links revenue and each category to the Journal on the period's dates, and nothing else", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss?period=month&at=2026-02");
    const t = await table("February 2026");
    expect(within(t).getAllByRole("link")).toHaveLength(1);
    cleanup();
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss");
    const now = await table("November 2026 so far");
    const hrefs = within(now)
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]);
    expect(hrefs).toEqual([
      ["$12,500", "/accounting/journal?account=revenue&from=2026-11-01&to=2026-11-30"],
      ["$0", "/accounting/journal?account=expense_shipping&from=2026-11-01&to=2026-11-30"],
      ["$3,000", "/accounting/journal?account=expense_rent&from=2026-11-01&to=2026-11-30"],
      ["$500", "/accounting/journal?account=expense_software&from=2026-11-01&to=2026-11-30"],
    ]);
  });

  it("links a leap February to its 29th", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books({ "2024-02": BOOKS["2026-11"] }) });
    renderApp("/accounting/profit-and-loss?period=month&at=2024-02");
    const t = await table("February 2024");
    expect(within(t).getAllByRole("link")[0]).toHaveAttribute(
      "href",
      "/accounting/journal?account=revenue&from=2024-02-01&to=2024-02-29",
    );
  });

  it("goes by quarter and year, earlier and later, in the address and the figures", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    const router = renderApp("/accounting/profit-and-loss");
    await table("November 2026 so far");
    const group = screen.getByRole("group", { name: "Period" });

    await userEvent.click(within(group).getByRole("button", { name: "Quarter" }));
    expect(location(router)).toBe("?period=quarter&at=2026-Q4");
    expect(within(group).getByRole("button", { name: "Quarter" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    let t = await table("Q4 2026 so far");
    expect(line(t, "Revenue")).toEqual(["Revenue", "$22,500", "$4,000", "+463%"]);

    await userEvent.click(screen.getByRole("button", { name: "Earlier" }));
    expect(location(router)).toBe("?period=quarter&at=2026-Q3");
    t = await table("Q3 2026");
    expect(within(t).getAllByRole("columnheader")[2]).toHaveTextContent(/^Change$/);
    expect(line(t, "Revenue")).toEqual(["Revenue", "$4,000", "$0", "New"]);

    await userEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(location(router)).toBe("?period=quarter&at=2026-Q4");

    await userEvent.click(within(group).getByRole("button", { name: "Year" }));
    expect(location(router)).toBe("?period=year&at=2026");
    t = await table("2026 so far");
    expect(line(t, "Revenue")).toEqual(["Revenue", "$26,500", "$8,000", "+231%"]);

    await userEvent.click(within(group).getByRole("button", { name: "Month" }));
    expect(location(router)).toBe("?period=month&at=2026-11");
    await table("November 2026 so far");
  });

  it("counts every press made before the page redraws, from the address, and stops at today's", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    const router = renderApp("/accounting/profit-and-loss");
    await table("November 2026 so far");
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    // One act: no render between the presses, as on a busy machine (the end-to-end walk lost one).
    act(() => {
      press("Earlier");
      press("Earlier");
    });
    expect(location(router)).toBe("?period=month&at=2026-09");
    act(() => {
      press("Later");
      press("Later");
      press("Later");
    });
    expect(location(router)).toBe("?period=month&at=2026-11");
    // September's quarter, not this month's.
    act(() => {
      press("Earlier");
      press("Earlier");
      press("Quarter");
    });
    expect(location(router)).toBe("?period=quarter&at=2026-Q3");
    await table("Q3 2026");
  });

  it("counts a Later pressed at the current period after an Earlier the page hasn't drawn", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    const router = renderApp("/accounting/profit-and-loss");
    await table("November 2026 so far");
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    // The page still draws November, where Later does nothing; the address is at October.
    act(() => {
      press("Earlier");
      press("Later");
    });
    expect(location(router)).toBe("?period=month&at=2026-11");
  });

  it("keeps Later enabled and focused at the current period, where a press does nothing", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    const router = renderApp("/accounting/profit-and-loss?period=month&at=2026-10");
    await table("October 2026");
    const later = screen.getByRole("button", { name: "Later" });
    expect(later).not.toHaveAttribute("aria-disabled");

    later.focus();
    await userEvent.keyboard("{Enter}");
    await table("November 2026 so far");
    expect(later).toHaveAttribute("aria-disabled", "true");
    expect(later).toBeEnabled();
    expect(later).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await userEvent.click(later);
    expect(location(router)).toBe("?period=month&at=2026-11");
    expect(later).toHaveFocus();
    expect(screen.getByText("November 2026 so far", { selector: "p" })).toBeInTheDocument();
  });

  it("stops Earlier at the earliest period, January 1000's, and asks for nothing before it", async () => {
    const requests = fakeServer({ "GET /accounting/profit-and-loss": books() });
    const router = renderApp("/accounting/profit-and-loss?period=year&at=1000");
    const t = await table("1000");
    expect(line(t, "Revenue")).toEqual(["Revenue", "$0", "$0", "–"]);
    expect(plRequests(requests)).toContainEqual(["1000-01", "1000-12"]);
    const earlier = screen.getByRole("button", { name: "Earlier" });
    expect(earlier).toHaveAttribute("aria-disabled", "true");
    expect(earlier).toBeEnabled();

    earlier.focus();
    await userEvent.keyboard("{Enter}");
    expect(location(router)).toBe("?period=year&at=1000");
    expect(earlier).toHaveFocus();
    expect(screen.queryByText("Something went wrong. Try again.")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(location(router)).toBe("?period=year&at=1001");
    expect(screen.getByRole("button", { name: "Earlier" })).not.toHaveAttribute("aria-disabled");
  });

  it.each([
    ["en", "January 1000", "December 999"],
    ["tr", "Ocak 1000", "Aralık 999"],
  ] as const)(
    "names the month before January 1000 in %s, which counts as nothing",
    async (language, name, before) => {
      applyLanguage(language);
      fakeServer({ "GET /accounting/profit-and-loss": books() });
      renderApp("/accounting/profit-and-loss?period=month&at=1000-01");
      const t = await table(name);
      expect(within(t).getAllByRole("columnheader")[1]).toHaveTextContent(before);
    },
  );

  it("shows a loss with its minus sign, and no margin without revenue", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss?period=month&at=2026-08");
    const t = await table("August 2026");
    expect(line(t, "Revenue")).toEqual(["Revenue", "$0", "$4,000", "-100%"]);
    expect(line(t, "Profit")).toEqual(["Profit", "-$3,000", "$1,000", "-$4,000"]);
    expect(line(t, "Profit margin")).toEqual(["Profit margin", "–", "25%", "–"]);
  });

  it("shows a dash for a figure with nothing in either period", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss?period=month&at=2026-05");
    const t = await table("May 2026");
    expect(line(t, "Revenue")).toEqual(["Revenue", "$0", "$0", "–"]);
    expect(line(t, "Total expenses")).toEqual(["Total expenses", "$0", "$0", "–"]);
    expect(line(t, "Profit")).toEqual(["Profit", "$0", "$0", "$0"]);
    expect(line(t, "Profit margin")).toEqual(["Profit margin", "–", "–", "–"]);
  });

  it("falls back to this month for a bad or later address", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss?period=month&at=2027-01");
    await table("November 2026 so far");
  });

  it("asks for the chart's 12 months and at most 24 for the table, however far back", async () => {
    const requests = fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss?period=year&at=2019");
    await table("2019");
    expect(plRequests(requests)).toEqual([
      ["2025-12", "2026-11"],
      ["2018-01", "2019-12"],
    ]);
  });

  it("draws the last 12 months, with the same figures for screen readers", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss");
    await table("November 2026 so far");
    expect(screen.getByRole("heading", { level: 2, name: "Last 12 months" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Revenue, expenses and profit by month from December 2025 to November 2026.",
      ),
    ).toBeInTheDocument();
    const alt = screen.getAllByRole("table").find((t) => t.closest(".sr-only"))!;
    const rows = within(alt).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(12);
    expect([...rows[11].children].map((c) => c.textContent)).toEqual([
      "November 2026",
      "$12,500",
      "$3,500",
      "$9,000",
    ]);
    expect([...rows[8].children].map((c) => c.textContent)).toEqual([
      "August 2026",
      "$0",
      "$3,000",
      "-$3,000",
    ]);
  });

  it("says what will appear when the books have nothing, without a chart of zeros", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books({}) });
    renderApp("/accounting/profit-and-loss");
    expect(
      await screen.findByText(
        "Each month's revenue, expenses and profit will appear here once you send an invoice or add a bill.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Last 12 months")).toBeNull();
    expect(screen.getByRole("group", { name: "Period" })).toBeInTheDocument();
  });

  it("shows the table without a chart for a period before an empty year", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books({ "2023-05": BOOKS["2026-11"] }) });
    renderApp("/accounting/profit-and-loss?period=month&at=2023-05");
    const t = await table("May 2023");
    expect(line(t, "Revenue")).toEqual(["Revenue", "$12,500", "$0", "New"]);
    expect(screen.queryByText("Last 12 months")).toBeNull();
  });

  it("says something went wrong when the figures never load", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": FAILED });
    renderApp("/accounting/profit-and-loss");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Profit and loss" })).toBeInTheDocument();
  });

  it("keeps the figures it shows when loading them again fails", async () => {
    let calls = 0;
    fakeServer({
      "GET /accounting/profit-and-loss": (r: FakeRequest) =>
        ++calls <= 2 ? answer(BOOKS, r) : FAILED,
    });
    renderApp("/accounting/profit-and-loss");
    await table("November 2026 so far");
    await comeBackToTheTab();
    await waitFor(() => expect(calls).toBeGreaterThan(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(line(await table("November 2026 so far"), "Revenue")[1]).toBe("$12,500");
    expect(screen.getByText("Last 12 months")).toBeInTheDocument();
  });

  it("says under the heading that profit isn't the cash in the bank", async () => {
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss");
    expect(
      await screen.findByText(
        "Revenue counts when an invoice is sent, and an expense on its bill's date, so profit isn't the cash in the bank.",
      ),
    ).toBeInTheDocument();
  });

  it("is in Turkish", async () => {
    applyLanguage("tr");
    fakeServer({ "GET /accounting/profit-and-loss": books() });
    renderApp("/accounting/profit-and-loss?period=quarter&at=2026-Q4");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Kâr ve zarar" }),
    ).toBeInTheDocument();
    const t = await table("2026 4. çeyrek (şimdiye kadar)");
    expect(
      within(t)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["2026 4. çeyrek (şimdiye kadar)", "2026 3. çeyrek", "Şimdiye kadarki değişim"]);
    expect(line(t, "Gelir")).toEqual(["Gelir", "$22.500", "$4.000", "+%463"]);
    expect(line(t, "Toplam gider")[0]).toBe("Toplam gider");
    expect(line(t, "Kâr")[0]).toBe("Kâr");
    expect(line(t, "Kâr marjı")[3]).toMatch(/puan$/);
    const group = screen.getByRole("group", { name: "Dönem" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Ay", "Çeyrek", "Yıl"]);
    expect(screen.getByRole("button", { name: "Önceki dönem" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sonraki dönem" })).toBeInTheDocument();
  });
});
