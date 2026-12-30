import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, status } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { BalanceSheet, Day } from "./balanceSheet";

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

const day = (d: string, figures: Partial<Day> = {}): Day => ({
  day: d,
  cash_cents: 0,
  receivable_cents: 0,
  payable_cents: 0,
  tax_payable_cents: 0,
  owners_equity_cents: 0,
  profit_cents: 0,
  ...figures,
});

const ENDS = [
  "2025-12-31",
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
  "2026-04-30",
  "2026-05-31",
  "2026-06-30",
  "2026-07-31",
  "2026-08-31",
  "2026-09-30",
  "2026-10-31",
];

/** The 12 stops ending today, 18 November 2026; `figures` sets a day's, the rest are zero. */
function sheet(figures: Record<string, Partial<Day>> = {}): BalanceSheet {
  return {
    on: "2026-11-18",
    days: [...ENDS, "2026-11-18"].map((d) => day(d, figures[d])),
  };
}

// A day like the sample data's early ones, Cash and Profit to date below zero; today in balance.
const BOOKS = sheet({
  "2026-02-28": {
    cash_cents: -273_700,
    receivable_cents: 378_000,
    payable_cents: 822_100,
    profit_cents: -717_800,
  },
  "2026-10-31": { cash_cents: 300_000, payable_cents: 100_000, profit_cents: 200_000 },
  "2026-11-18": {
    cash_cents: 500_000,
    receivable_cents: 250_000,
    payable_cents: 150_000,
    profit_cents: 600_000,
  },
});

/** A column's rows: each row's name and amount. */
function column(name: string) {
  const table = screen.getByRole("table", { name });
  return within(table)
    .getAllByRole("row")
    .map((r) => (r.textContent ?? "").replace(/\s+/g, " ").trim());
}
const OWNS = "What the business owns";
const OWES = "What it owes, and the owner's share";

async function open(path = "/accounting/balance-sheet", books: unknown = BOOKS) {
  const requests = fakeServer({ "GET /accounting/balance-sheet": books });
  const router = renderApp(path);
  return { requests, router };
}

describe("Balance sheet", () => {
  it("shows today's two columns, their totals, and that both sides are equal", async () => {
    await open();
    expect(await screen.findByText("Today, 18 Nov 2026")).toBeInTheDocument();
    expect(column(OWNS)).toEqual(["Cash$5,000", "Receivable$2,500", "Total$7,500"]);
    expect(column(OWES)).toEqual([
      "Payable$1,500",
      "Tax payable$0",
      "Owner's equity$0",
      "Profit to date$6,000",
      "Total$7,500",
    ]);
    expect(screen.getByText("Both sides are equal.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Balance sheet" })).toBeInTheDocument();
  });

  it("moves with the keyboard, writes the day in the address and asks for nothing more", async () => {
    const { requests, router } = await open();
    const slider = await screen.findByRole("slider", { name: "Day" });
    expect(slider).toHaveAttribute("aria-valuetext", "Today, 18 Nov 2026");
    slider.focus();
    await userEvent.keyboard("{Home}");
    expect(router.state.location.search).toBe("?at=2025-12");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(router.state.location.search).toBe("?at=2026-02");
    expect(await screen.findByText("End of February 2026")).toBeInTheDocument();
    expect(column(OWNS)).toEqual(["Cash-$2,737", "Receivable$3,780", "Total$1,043"]);
    // Past today, End stays on it, and today's address has no day.
    await userEvent.keyboard("{End}{ArrowRight}");
    expect(router.state.location.search).toBe("");
    expect(await screen.findByText("Today, 18 Nov 2026")).toBeInTheDocument();
    await userEvent.keyboard("{PageDown}");
    expect(router.state.location.search).toBe("?at=2026-08");
    expect(requests.filter((r) => r.path.startsWith("/accounting/balance-sheet"))).toHaveLength(1);
  });

  it("counts every press made before the page redraws, from the address", async () => {
    const { router } = await open();
    const slider = await screen.findByRole("slider", { name: "Day" });
    const press = (key: string) => fireEvent.keyDown(slider, { key });
    // One act: no render between the presses, as on a busy machine.
    act(() => {
      press("Home");
      press("ArrowRight");
      press("ArrowRight");
    });
    expect(router.state.location.search).toBe("?at=2026-02");
    act(() => {
      press("End");
      press("PageDown");
      press("ArrowLeft");
    });
    expect(router.state.location.search).toBe("?at=2026-07");
  });

  it("keeps the figures it shows when loading them again fails", async () => {
    let calls = 0;
    fakeServer({ "GET /accounting/balance-sheet": () => (++calls === 1 ? BOOKS : FAILED) });
    renderApp("/accounting/balance-sheet");
    await screen.findByText("Today, 18 Nov 2026");
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(calls).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(column(OWNS)).toEqual(["Cash$5,000", "Receivable$2,500", "Total$7,500"]);
  });

  it("moves to the stop a pointer picks", async () => {
    const { router } = await open();
    fireEvent.change(await screen.findByRole("slider", { name: "Day" }), {
      target: { value: "10" },
    });
    expect(router.state.location.search).toBe("?at=2026-10");
    expect(await screen.findByText("End of October 2026")).toBeInTheDocument();
  });

  it("opens on the day in the address, and on today for a day it doesn't offer", async () => {
    await open("/accounting/balance-sheet?at=2026-10");
    expect(await screen.findByText("End of October 2026")).toBeInTheDocument();
    expect(column(OWNS)).toEqual(["Cash$3,000", "Receivable$0", "Total$3,000"]);
    cleanup();
    await open("/accounting/balance-sheet?at=2024-01");
    expect(await screen.findByText("Today, 18 Nov 2026")).toBeInTheDocument();
  });

  it("links each figure to its entries up to the day, Profit to date to Revenue and expenses", async () => {
    await open("/accounting/balance-sheet?at=2026-02");
    await screen.findByText("End of February 2026");
    const owns = screen.getByRole("table", { name: OWNS });
    expect(within(owns).getByRole("link", { name: "-$2,737" })).toHaveAttribute(
      "href",
      "/accounting/journal?account=cash&to=2026-02-28",
    );
    const owes = screen.getByRole("table", { name: OWES });
    const links = within(owes).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/accounting/journal?account=payable&to=2026-02-28",
      "/accounting/journal?account=tax_payable&to=2026-02-28",
      "/accounting/journal?account=owners_equity&to=2026-02-28",
      "/accounting/journal?account=revenue_and_expenses&to=2026-02-28",
    ]);
    // The totals come from several accounts and aren't links.
    expect(within(owes).queryByRole("link", { name: "$1,043" })).toBeNull();
  });

  it("names the parts moved across in the chart's text alternative", async () => {
    await open("/accounting/balance-sheet?at=2026-02");
    await screen.findByText("End of February 2026");
    expect(
      screen.getByText("What the business owns and owes: End of February 2026."),
    ).toBeInTheDocument();
    const rows = screen
      .getAllByRole("row")
      .map((r) => (r.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(rows).toContain(`Loss to date${OWNS}$7,178`);
    expect(rows).toContain(`Overdrawn cash${OWES}$2,737`);
    expect(rows).toContain(`Receivable${OWNS}$3,780`);
    expect(rows).toContain(`Payable${OWES}$8,221`);
  });

  it("says so on a day with nothing in the books (its axis: states.spec.ts)", async () => {
    await open("/accounting/balance-sheet?at=2026-01");
    expect(await screen.findByText("End of January 2026")).toBeInTheDocument();
    expect(screen.getByText("Nothing in the books at the end of this day")).toBeInTheDocument();
    expect(
      screen.getByText("Nothing in the books at the end of this day: End of January 2026."),
    ).toBeInTheDocument();
    expect(column(OWNS)).toEqual(["Cash$0", "Receivable$0", "Total$0"]);
    expect(screen.getByText("Both sides are equal.")).toBeInTheDocument();
  });

  it("says by how much the sides differ when the books don't balance", async () => {
    await open(
      "/accounting/balance-sheet",
      sheet({ "2026-11-18": { cash_cents: 100_000, payable_cents: 88_000 } }),
    );
    expect((await screen.findByText("$120.00")).parentElement).toHaveTextContent(
      "The two sides differ by $120.00. The books don't balance.",
    );
    expect(screen.queryByText("Both sides are equal.")).toBeNull();
  });

  it("gives a difference under a dollar with its cents, in the figures' face", async () => {
    await open(
      "/accounting/balance-sheet",
      sheet({ "2026-11-18": { cash_cents: 100_040, payable_cents: 100_000 } }),
    );
    const amount = await screen.findByText("$0.40");
    expect(amount).toHaveClass("num");
    expect(amount.parentElement).toHaveTextContent(
      "The two sides differ by $0.40. The books don't balance.",
    );
    cleanup();
    applyLanguage("tr");
    await open(
      "/accounting/balance-sheet",
      sheet({ "2026-11-18": { cash_cents: 100_040, payable_cents: 100_000 } }),
    );
    expect((await screen.findByText("$0,40")).parentElement).toHaveTextContent(
      "İki taraf arasında $0,40 fark var. Defterler denk değil.",
    );
  });

  it("shows an empty panel, with no slider, when the books have nothing", async () => {
    await open("/accounting/balance-sheet", sheet());
    expect(
      await screen.findByText(
        "What the business owns and owes will appear here once you send an invoice or add a bill.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByText(/^Coming soon/)).toBeNull();
  });

  it("says something went wrong when the figures never load", async () => {
    await open("/accounting/balance-sheet", FAILED);
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Balance sheet" })).toBeInTheDocument();
  });

  it("speaks Turkish", async () => {
    applyLanguage("tr");
    await open("/accounting/balance-sheet?at=2026-02");
    expect(await screen.findByText("Şubat 2026 sonu")).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Gün" })).toHaveAttribute(
      "aria-valuetext",
      "Şubat 2026 sonu",
    );
    expect(screen.getByRole("table", { name: "Varlıklar" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Borçlar ve özkaynak" })).toBeInTheDocument();
    expect(screen.getByText("Dönem kârı")).toBeInTheDocument();
    expect(screen.getByText("İki taraf eşit.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "İşletmenin bir günün sonunda sahip olduğu ve borçlu olduğu her şey, defterlere göre.",
      ),
    ).toBeInTheDocument();
  });
});
