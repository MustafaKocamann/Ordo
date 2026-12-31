import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithData } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { Entry } from "./api";
import { EntryTable } from "./EntryTable";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  applyLanguage("en");
});

const ISSUED: Entry = {
  id: 6,
  entry_date: "2026-11-01",
  event: "invoice_issued",
  reverses_id: null,
  created_at: "2026-11-01T10:00:00",
  created_by: null,
  lines: [
    { account: "receivable", debit_cents: 37_800, credit_cents: 0 },
    { account: "revenue", debit_cents: 0, credit_cents: 37_800 },
  ],
  source: { kind: "invoice", id: 4, label: "INV-0004", exists: true },
};

const REVERSED: Entry = {
  ...ISSUED,
  id: 9,
  event: "invoice_issued_reversed",
  reverses_id: 6,
  lines: [
    { account: "receivable", debit_cents: 0, credit_cents: 37_800 },
    { account: "revenue", debit_cents: 37_800, credit_cents: 0 },
  ],
};

const BILL: Entry = {
  ...ISSUED,
  id: 12,
  event: "bill_added",
  lines: [
    { account: "expense_rent", debit_cents: 125_050, credit_cents: 0 },
    { account: "payable", debit_cents: 0, credit_cents: 125_050 },
  ],
  source: { kind: "bill", id: 3, label: "Crown Property CPP-3", exists: true },
};

describe("an entry", () => {
  it("says what happened, on which day, and links to its invoice", () => {
    renderWithData(<EntryTable entry={ISSUED} />);
    const entry = screen.getByRole("article", { name: "Invoice INV-0004 issued" });
    expect(within(entry).getByText("1 Nov 2026")).toBeInTheDocument();
    expect(within(entry).getByRole("link", { name: "INV-0004" })).toHaveAttribute(
      "href",
      "/invoices/4",
    );
    expect(within(entry).queryByText("Reversing")).not.toBeInTheDocument();
  });

  it("links a bill's entry to the bill", () => {
    renderWithData(<EntryTable entry={BILL} />);
    expect(screen.getByRole("link", { name: "Crown Property CPP-3" })).toHaveAttribute(
      "href",
      "/bills/3",
    );
  });

  it("shows a deleted source's label as plain text, with no link to a missing page", () => {
    renderWithData(<EntryTable entry={{ ...BILL, source: { ...BILL.source, exists: false } }} />);
    expect(screen.getByText("Crown Property CPP-3")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Crown Property CPP-3" })).not.toBeInTheDocument();
  });

  it("marks a reversing entry and links to the entry it reverses", () => {
    renderWithData(<EntryTable entry={REVERSED} />);
    const entry = screen.getByRole("article", { name: "Reversed: invoice INV-0004 issued" });
    expect(entry).toHaveAttribute("id", "entry-9");
    expect(within(entry).getByText("Reversing")).toBeInTheDocument();
    // To the Journal showing that entry: it may be on another page, or filtered out.
    expect(within(entry).getByRole("link", { name: "Reverses entry 6" })).toHaveAttribute(
      "href",
      "/accounting/journal?entry=6",
    );
  });

  it("moves focus to the entry it reverses when that entry is on the page, and stays", async () => {
    renderWithData(
      <>
        <EntryTable entry={REVERSED} />
        <EntryTable entry={ISSUED} />
      </>,
    );
    await userEvent.click(screen.getByRole("link", { name: "Reverses entry 6" }));
    expect(screen.getByRole("article", { name: "Invoice INV-0004 issued" })).toHaveFocus();
    // Still here: the page didn't leave for the Journal.
    expect(
      screen.getByRole("article", { name: "Reversed: invoice INV-0004 issued" }),
    ).toBeInTheDocument();
  });

  it("leaves a Ctrl-click or Cmd-click on the link to the browser, which opens a new tab", () => {
    renderWithData(
      <>
        <EntryTable entry={REVERSED} />
        <EntryTable entry={ISSUED} />
      </>,
    );
    const link = screen.getByRole("link", { name: "Reverses entry 6" });
    // true: the click wasn't cancelled, so the browser does what Ctrl or Cmd with a link does.
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(link, { metaKey: true })).toBe(true);
    expect(screen.getByRole("article", { name: "Invoice INV-0004 issued" })).not.toHaveFocus();
  });

  it("hands the focus to the page's heading when the entry it reverses is not on the page", async () => {
    // On the Journal itself, where the link changes only the query.
    const page = (
      <main>
        <h1 tabIndex={-1}>Journal</h1>
        <EntryTable entry={REVERSED} />
      </main>
    );
    // React Router builds a Request on every navigation, and Node's Request refuses jsdom's AbortSignal.
    vi.stubGlobal(
      "Request",
      class extends Request {
        constructor(input: RequestInfo | URL, init: RequestInit = {}) {
          super(input, { ...init, signal: undefined });
        }
      },
    );
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "*", element: page }], {
          initialEntries: ["/accounting/journal?q=reversed"],
        })}
      />,
    );
    screen.getByRole("link", { name: "Reverses entry 6" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("heading", { level: 1, name: "Journal" })).toHaveFocus();
  });

  it("shows its lines in Debit and Credit columns, with totals that are equal", () => {
    renderWithData(<EntryTable entry={BILL} />);
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Account", "Debit", "Credit"]);
    const rows = within(table).getAllByRole("row");
    expect(
      rows.map((r) =>
        within(r)
          .queryAllByRole("cell")
          .map((c) => c.textContent),
      ),
    ).toEqual([[], ["$1,250.50", ""], ["", "$1,250.50"], ["$1,250.50", "$1,250.50"]]);
    expect(within(rows[3]).getByRole("rowheader")).toHaveTextContent("Total");
  });

  it("links each account's name to its ledger", () => {
    renderWithData(<EntryTable entry={BILL} />);
    expect(screen.getByRole("link", { name: "Rent" })).toHaveAttribute(
      "href",
      "/accounting/accounts/expense_rent",
    );
    expect(screen.getByRole("link", { name: "Payable" })).toHaveAttribute(
      "href",
      "/accounting/accounts/payable",
    );
  });

  it("reads in Turkish", () => {
    applyLanguage("tr");
    renderWithData(<EntryTable entry={REVERSED} />);
    const entry = screen.getByRole("article", {
      name: "Geri alındı: INV-0004 nolu fatura kesildi",
    });
    expect(within(entry).getByText("Ters kayıt")).toBeInTheDocument();
    expect(within(entry).getByRole("link", { name: "6 nolu kaydı geri alır" })).toBeInTheDocument();
    expect(
      within(entry)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Hesap", "Borç", "Alacak"]);
    expect(within(entry).getByRole("link", { name: "Alacaklar" })).toBeInTheDocument();
    expect(within(entry).getByText("1 Kas 2026")).toBeInTheDocument();
  });
});
