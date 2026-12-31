import { focusManager } from "@tanstack/react-query";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, status, type FakeRequest } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { Ledger, LedgerLine } from "./api";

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

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  month: i === 0 ? "2025-12" : `2026-${String(i).padStart(2, "0")}`,
  balance_cents: i * 10_000,
}));

/** Line n of 9, newest first: each adds $10.00 of cash, so the balance after it is n × $10.00. */
const line = (n: number): LedgerLine => ({
  id: n,
  line_id: n,
  entry_date: "2026-11-01",
  event: n % 2 ? "invoice_paid" : "bill_paid_reversed",
  reverses_id: n % 2 ? null : n - 1,
  source:
    n % 2
      ? { kind: "invoice", id: n, label: `INV-${String(n).padStart(4, "0")}`, exists: true }
      : { kind: "bill", id: n, label: `Allied ASM-${n}`, exists: n !== 6 },
  debit_cents: 1_000,
  credit_cents: 0,
  balance_cents: n * 1_000,
});

const LINES = Array.from({ length: 9 }, (_, i) => line(9 - i));
/** The server's page is 50 lines; here 5, so a test draws few. */
const PAGE = 5;

/** The ledger as the server pages it; `fails` says which requests answer 500 instead. */
function serveLedger(
  lines: LedgerLine[] = LINES,
  fails: (call: number, offset: number) => boolean = () => false,
  current: () => LedgerLine[] = () => lines,
) {
  let calls = 0;
  return fakeServer({
    "GET /accounting/accounts/cash/ledger": (r: FakeRequest) => {
      const q = new URL(r.path, "http://ordo.test").searchParams;
      // A page starts after the line the cursor names, as the server's does (newest first).
      const all = current();
      const entry = Number(q.get("before_id"));
      const line = Number(q.get("before_line"));
      const rest =
        q.get("before_id") === null
          ? all
          : all.filter((l) => l.id < entry || (l.id === entry && l.line_id < line));
      const offset = all.length - rest.length;
      if (fails(++calls, offset)) return FAILED;
      const ledger: Ledger = {
        account: "cash",
        on: "2026-11-18",
        balance_cents: lines[0]?.balance_cents ?? 0,
        months: MONTHS,
        total: all.length,
        lines: rest.slice(0, PAGE),
      };
      return ledger;
    },
  });
}

const linesTable = () => screen.getByRole("table", { name: "Ledger" });
const bodyRows = () => within(linesTable()).getAllByRole("row").slice(1);

describe("an account's ledger", () => {
  it("keeps the lines it shows when loading them again fails", async () => {
    const requests = serveLedger(LINES, (call) => call > 1);
    renderApp("/accounting/accounts/cash");
    await screen.findByRole("heading", { level: 1, name: "Cash" });
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    const ledgerRequests = () => requests.filter((r) => r.path.includes("/ledger"));
    await waitFor(() => expect(ledgerRequests().length).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(bodyRows()).toHaveLength(PAGE);
  });

  it("keeps the lines it shows when Show more fails, and says so", async () => {
    serveLedger(LINES, (_, offset) => offset > 0);
    renderApp("/accounting/accounts/cash");
    await screen.findByRole("heading", { level: 1, name: "Cash" });
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(bodyRows()).toHaveLength(PAGE);
  });

  it("is headed by the account's name, with its balance today and a way back", async () => {
    serveLedger();
    renderApp("/accounting/accounts/cash");
    expect(await screen.findByRole("heading", { level: 1, name: "Cash" })).toBeInTheDocument();
    expect(screen.getByText("Balance today").nextElementSibling).toHaveTextContent("$90.00");
    expect(screen.getByRole("link", { name: "Back to the journal" })).toHaveAttribute(
      "href",
      "/accounting/journal",
    );
  });

  it("pairs its chart with a summary and a table of the 12 months", async () => {
    serveLedger();
    renderApp("/accounting/accounts/cash");
    await screen.findByRole("heading", { level: 1, name: "Cash" });
    const months = screen.getByRole("table", { name: "Last 12 months" });
    const rows = within(months).getAllByRole("row");
    expect(rows).toHaveLength(13);
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("December 2025");
    expect(within(rows[12]).getByRole("cell")).toHaveTextContent("$1,100.00");
    expect(
      screen.getByText("Cash at the end of each month from December 2025 to November 2026."),
    ).toBeInTheDocument();
  });

  it("lists the lines newest first with a running balance that ends at the balance", async () => {
    serveLedger();
    renderApp("/accounting/accounts/cash");
    await screen.findByRole("heading", { level: 1, name: "Cash" });
    expect(
      within(linesTable())
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Date", "Entry", "Debit", "Credit", "Running balance"]);
    const first = within(bodyRows()[0]).getAllByRole("cell");
    expect(first.map((c) => c.textContent)).toEqual([
      "Invoice INV-0009 paid",
      "$10.00",
      "",
      "$90.00",
    ]);
    expect(within(bodyRows()[0]).getByRole("rowheader")).toHaveTextContent("1 Nov 2026");
  });

  it("links a line to its source, and shows a deleted one's sentence without a link", async () => {
    serveLedger();
    renderApp("/accounting/accounts/cash");
    await screen.findByRole("heading", { level: 1, name: "Cash" });
    expect(screen.getByRole("link", { name: "Invoice INV-0009 paid" })).toHaveAttribute(
      "href",
      "/invoices/9",
    );
    expect(screen.getByRole("link", { name: "Reversed: bill Allied ASM-8 paid" })).toHaveAttribute(
      "href",
      "/bills/8",
    );
    expect(screen.getByText("Reversed: bill Allied ASM-6 paid")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Reversed: bill Allied ASM-6 paid" }),
    ).not.toBeInTheDocument();
  });

  it("adds the next lines with Show more, their balances carrying on", async () => {
    const requests = serveLedger();
    renderApp("/accounting/accounts/cash");
    expect(await screen.findByText("Showing 5 of 9")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Showing 9 of 9")).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(9);
    expect(within(bodyRows()[8]).getAllByRole("cell").at(-1)).toHaveTextContent("$10.00");
    expect(bodyRows()[5]).toHaveFocus();
    // The second page starts after the fifth line shown, with no offset.
    const asked = requests
      .filter((r) => r.path.includes("/ledger"))
      .map((r) => new URL(r.path, "http://ordo.test").searchParams)
      .map((q) => [q.get("before_id"), q.get("before_line"), q.get("offset")]);
    expect(asked).toEqual([
      [null, null, null],
      ["5", "5", null],
    ]);
  });

  it("shows each line once when one is added between two pages", async () => {
    let lines = LINES;
    serveLedger(
      LINES,
      () => false,
      () => lines,
    );
    renderApp("/accounting/accounts/cash");
    expect(await screen.findByText("Showing 5 of 9")).toBeInTheDocument();
    // A newer line lands in what is loaded: an offset of 5 would repeat line 5.
    lines = [line(10), ...LINES];
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Showing 9 of 10")).toBeInTheDocument();
    const text = bodyRows().map((row) => row.textContent);
    expect(new Set(text).size).toBe(text.length);
  });

  it("says when the account has no lines yet", async () => {
    serveLedger([]);
    renderApp("/accounting/accounts/cash");
    expect(await screen.findByText("No entries yet.")).toBeInTheDocument();
    expect(screen.getByText("Balance today").nextElementSibling).toHaveTextContent("$0.00");
  });

  it("shows Page not found for an account that isn't in the chart, without asking", async () => {
    const requests = serveLedger();
    renderApp("/accounting/accounts/petty_cash");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.path.includes("/ledger"))).toBe(false);
  });

  it("names an expense account by its category", async () => {
    fakeServer({
      "GET /accounting/accounts/expense_rent/ledger": {
        account: "expense_rent",
        on: "2026-11-18",
        balance_cents: 0,
        months: MONTHS,
        total: 0,
        lines: [],
      },
    });
    renderApp("/accounting/accounts/expense_rent");
    expect(await screen.findByRole("heading", { level: 1, name: "Rent" })).toBeInTheDocument();
  });

  it("reads in Turkish", async () => {
    applyLanguage("tr");
    serveLedger();
    renderApp("/accounting/accounts/cash");
    expect(await screen.findByRole("heading", { level: 1, name: "Kasa" })).toBeInTheDocument();
    expect(screen.getByText("Bugünkü bakiye")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Son 12 ay" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("table", { name: "Defter-i kebir" }))
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Tarih", "Kayıt", "Borç", "Alacak", "Yürüyen bakiye"]);
    expect(screen.getByRole("link", { name: "Yevmiye defterine dön" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "INV-0009 nolu fatura ödendi" })).toBeInTheDocument();
  });
});
