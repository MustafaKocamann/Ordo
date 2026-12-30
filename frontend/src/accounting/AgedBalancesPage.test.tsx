import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, status, type FakeRequest } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { AgedBalances, AgedDocument, AgedRow, AgedView, BucketKey } from "./agedBalances";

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

const ZERO: Record<BucketKey, number> = {
  not_due: 0,
  days_1_30: 0,
  days_31_60: 0,
  days_61_90: 0,
  days_over_90: 0,
};

const doc = (label: string, bucket: BucketKey, cents: number, overdue: number): AgedDocument => ({
  kind: label.startsWith("INV-") ? "invoice" : "bill",
  id: Number(label.replace(/\D/g, "").slice(-2)) || 1,
  label,
  issue_date: "2026-07-01",
  due_date: "2026-08-01",
  days_overdue: overdue,
  bucket,
  amount_cents: cents,
});

function row(key: string, name: string | null, docs: AgedDocument[]): AgedRow {
  const buckets = { ...ZERO };
  for (const d of docs) buckets[d.bucket] += d.amount_cents;
  const total = docs.reduce((n, d) => n + d.amount_cents, 0);
  return {
    key,
    name,
    organization_id: name ? Number(key) : null,
    buckets,
    total_cents: total,
    documents: docs,
  };
}

function view(rows: AgedRow[]): AgedView {
  const buckets = { ...ZERO };
  for (const r of rows) for (const d of r.documents) buckets[d.bucket] += d.amount_cents;
  return { rows, totals: { buckets, total_cents: rows.reduce((n, r) => n + r.total_cents, 0) } };
}

const CUSTOMERS = view([
  row("18", "Summit Mechanical", [doc("INV-0022", "days_over_90", 1_260_000, 135)]),
  row("6", "Alder & Finch Furniture", [
    doc("INV-0026", "days_61_90", 738_000, 75),
    doc("INV-0031", "not_due", 12_345, -4),
  ]),
  row("none", null, [doc("INV-0012", "days_1_30", 50_000, 8)]),
]);
const SUPPLIERS = view([
  row("brightwork equipment hire", "Brightwork Equipment Hire", [
    doc("BEH-7310", "days_over_90", 128_000, 130),
  ]),
]);

const books = (on = "2026-11-18", receivable = CUSTOMERS, payable = SUPPLIERS): AgedBalances => ({
  on,
  receivable,
  payable,
});

/** Answers each request for the day it asks for. */
const answer = (r: FakeRequest) => books(new URLSearchParams(r.path.split("?")[1]).get("on")!);

async function open(path = "/accounting/aged-balances", reply: unknown = answer) {
  const requests = fakeServer({ "GET /accounting/aged-balances": reply });
  const router = renderApp(path);
  await screen.findByRole("table", { name: /at the end of|günü sonunda/ });
  const asked = () =>
    requests.filter((r) => r.path.startsWith("/accounting/aged-balances")).map((r) => r.path);
  return { router, asked };
}

/** A row's cells, each one's text, with a space between. */
const cells = (r: HTMLElement) =>
  Array.from(r.children)
    .map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim())
    .join(" ");

/** Each row of the table, name and figures, as text. */
function rows() {
  const table = screen.getByRole("table", { name: /at the end of|günü sonunda/ });
  return within(table)
    .getAllByRole("row")
    .filter((r) => r.closest("table") === table)
    .map(cells);
}

const dayField = () => screen.getByLabelText("Day") as HTMLInputElement;

describe("Aged balances", () => {
  it("shows what customers owe today, oldest debt first, to the cent, with the total row", async () => {
    const { asked } = await open();
    expect(screen.getByRole("heading", { level: 1, name: "Aged balances" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "What customers owe us and what we owe suppliers, by how long each invoice or bill has been past due.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "What customers owe us at the end of 18 Nov 2026" }));
    expect(rows()).toEqual([
      "Organization Not yet due 1–30 days 31–60 days 61–90 days More than 90 days Total",
      "Summit Mechanical $0.00 $0.00 $0.00 $0.00 $12,600.00 $12,600.00",
      "Alder & Finch Furniture $123.45 $0.00 $0.00 $7,380.00 $0.00 $7,503.45",
      "No organization $0.00 $500.00 $0.00 $0.00 $0.00 $500.00",
      "Total $123.45 $500.00 $0.00 $7,380.00 $12,600.00 $20,603.45",
    ]);
    expect(screen.getByRole("button", { name: "What customers owe us" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(dayField().value).toBe("2026-11-18");
    expect(dayField().max).toBe("2026-11-18");
    expect(screen.getByRole("button", { name: "Today" })).toHaveAttribute("aria-disabled", "true");
    expect(asked()).toEqual(["/accounting/aged-balances?on=2026-11-18"]);
  });

  it("shows what we owe suppliers from the address, and switching asks for nothing", async () => {
    const { router, asked } = await open();
    await userEvent.click(screen.getByRole("button", { name: "What we owe suppliers" }));
    expect(router.state.location.search).toBe("?view=payable");
    expect(screen.getByRole("table", { name: "What we owe suppliers at the end of 18 Nov 2026" }));
    expect(rows()[0]).toMatch(/^Supplier Not yet due/);
    expect(rows()[1]).toBe("Brightwork Equipment Hire $0.00 $0.00 $0.00 $0.00 $1,280.00 $1,280.00");
    await userEvent.click(screen.getByRole("button", { name: "What customers owe us" }));
    expect(router.state.location.search).toBe("");
    expect(asked()).toHaveLength(1);
  });

  it("shows an earlier day from the date input, and Today brings it back", async () => {
    const { router, asked } = await open();
    fireEvent.change(dayField(), { target: { value: "2026-10-03" } });
    expect(router.state.location.search).toBe("?on=2026-10-03");
    expect(
      await screen.findByRole("table", { name: "What customers owe us at the end of 3 Oct 2026" }),
    ).toBeInTheDocument();
    expect(asked()).toContain("/accounting/aged-balances?on=2026-10-03");
    const today = screen.getByRole("button", { name: "Today" });
    expect(today).not.toHaveAttribute("aria-disabled");
    await userEvent.click(today);
    expect(router.state.location.search).toBe("");
    expect(dayField().value).toBe("2026-11-18");
    expect(today).toHaveAttribute("aria-disabled", "true");
    expect(today).toHaveFocus();
  });

  it("keeps both of two changes made before the page redraws, from the address", async () => {
    const { router } = await open();
    // One act: no render between them, as on a busy machine.
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "What we owe suppliers" }));
      fireEvent.change(dayField(), { target: { value: "2026-10-03" } });
    });
    expect(router.state.location.search).toBe("?view=payable&on=2026-10-03");
    act(() => {
      fireEvent.change(dayField(), { target: { value: "2026-09-30" } });
      fireEvent.click(screen.getByRole("button", { name: "What customers owe us" }));
    });
    expect(router.state.location.search).toBe("?on=2026-09-30");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "What we owe suppliers" }));
      fireEvent.click(screen.getByRole("button", { name: "Today" }));
    });
    expect(router.state.location.search).toBe("?view=payable");
  });

  it("opens on the day and view in the address, and on today for a day it doesn't show", async () => {
    const { asked } = await open("/accounting/aged-balances?view=payable&on=2026-09-30");
    expect(screen.getByRole("table", { name: "What we owe suppliers at the end of 30 Sep 2026" }));
    expect(dayField().value).toBe("2026-09-30");
    cleanup();
    for (const on of ["2026-12-01", "2026-02-30", "0999-12-31", "soon"]) {
      const again = await open(`/accounting/aged-balances?on=${on}`);
      expect(again.asked()).toEqual(["/accounting/aged-balances?on=2026-11-18"]);
      expect(dayField().value).toBe("2026-11-18");
      cleanup();
    }
    expect(asked()).toEqual(["/accounting/aged-balances?on=2026-09-30"]);
  });

  it("says a day after today can't be chosen, and asks for nothing", async () => {
    const { router, asked } = await open();
    fireEvent.change(dayField(), { target: { value: "2026-12-01" } });
    expect(dayField().value).toBe("2026-12-01");
    expect(dayField()).toHaveAttribute("aria-invalid", "true");
    expect(dayField()).toHaveAccessibleDescription("Choose a day up to today");
    expect(router.state.location.search).toBe("");
    expect(asked()).toHaveLength(1);
    // A day before the year 1000, as a year typed digit by digit reads, stays typed and asks nothing.
    fireEvent.change(dayField(), { target: { value: "0002-11-18" } });
    expect(dayField().value).toBe("0002-11-18");
    expect(router.state.location.search).toBe("");
  });

  it("opens a row on its invoices, each linked to its page, and closes it", async () => {
    await open();
    const name = screen.getByRole("button", { name: "Alder & Finch Furniture" });
    expect(name).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(name);
    expect(name).toHaveAttribute("aria-expanded", "true");
    const docs = screen.getByRole("table", { name: "Open invoices: Alder & Finch Furniture" });
    expect(name).toHaveAttribute("aria-controls", docs.closest("tr")!.id);
    const lines = within(docs).getAllByRole("row").map(cells);
    expect(lines).toEqual([
      "Invoice Date Due date Days overdue Amount",
      "INV-0026 1 Jul 2026 1 Aug 2026 75 $7,380.00",
      "INV-0031 1 Jul 2026 1 Aug 2026 Not yet due $123.45",
    ]);
    expect(within(docs).getByRole("link", { name: "INV-0026" })).toHaveAttribute(
      "href",
      "/invoices/26",
    );
    // Another row opens beside it.
    await userEvent.click(screen.getByRole("button", { name: "Summit Mechanical" }));
    expect(screen.getAllByRole("table", { name: /^Open invoices/ })).toHaveLength(2);
    await userEvent.click(name);
    expect(name).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("table", { name: "Open invoices: Alder & Finch Furniture" }),
    ).toBeNull();
  });

  it("opens a supplier on its bills", async () => {
    await open("/accounting/aged-balances?view=payable");
    await userEvent.click(screen.getByRole("button", { name: "Brightwork Equipment Hire" }));
    const docs = screen.getByRole("table", { name: "Open bills: Brightwork Equipment Hire" });
    expect(within(docs).getByRole("columnheader", { name: "Bill" })).toBeInTheDocument();
    expect(within(docs).getByRole("link", { name: "BEH-7310" })).toHaveAttribute(
      "href",
      "/bills/10",
    );
  });

  it("says when nobody owes anything on the day, keeping the view and the day", async () => {
    const empty = view([]);
    fakeServer({ "GET /accounting/aged-balances": books("2026-11-18", empty, empty) });
    renderApp("/accounting/aged-balances");
    expect(
      await screen.findByText("No customer owed us anything at the end of this day."),
    ).toBeInTheDocument();
    expect(dayField()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "What we owe suppliers" }));
    expect(
      await screen.findByText("We owed no supplier anything at the end of this day."),
    ).toBeInTheDocument();
  });

  it("says something went wrong when the figures never load", async () => {
    fakeServer({ "GET /accounting/aged-balances": FAILED });
    renderApp("/accounting/aged-balances");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Aged balances" })).toBeInTheDocument();
  });

  it("keeps the figures it shows when loading them again fails", async () => {
    let calls = 0;
    fakeServer({ "GET /accounting/aged-balances": () => (++calls === 1 ? books() : FAILED) });
    renderApp("/accounting/aged-balances");
    await screen.findByRole("table", { name: /at the end of/ });
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(calls).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(rows()[1]).toMatch(/^Summit Mechanical/);
  });

  it("speaks Turkish", async () => {
    applyLanguage("tr");
    await open();
    expect(
      screen.getByRole("table", { name: "18 Kas 2026 günü sonunda müşterilerin borcu" }),
    ).toBeInTheDocument();
    expect(rows()[0]).toBe(
      "Kuruluş Vadesi gelmemiş 1–30 gün 31–60 gün 61–90 gün 90 günden fazla Toplam",
    );
    expect(rows()[3]).toBe("Kuruluş yok $0,00 $500,00 $0,00 $0,00 $0,00 $500,00");
    expect(screen.getByRole("group", { name: "Görünüm" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tedarikçilere borcumuz" })).toBeInTheDocument();
    expect(screen.getByLabelText("Gün")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bugün" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Summit Mechanical" }));
    expect(
      screen.getByRole("table", { name: "Açık faturalar: Summit Mechanical" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Gecikme (gün)" })).toBeInTheDocument();
  });
});
