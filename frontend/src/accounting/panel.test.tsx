import { focusManager } from "@tanstack/react-query";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { BILLING_REPLIES, bill, invoiceWithLines, stubObjectUrls } from "../billing/testing";
import { fakeServer, renderApp, status, type FakeRequest, WARM_UP } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { Entry } from "./api";

vi.mock("../billing/pdf/render", () => ({ pdfBlob: vi.fn(async () => new Blob(["%PDF-1.7"])) }));

// The invoice page's first draw compiles the editor and the PDF preview: done once, here.
beforeAll(async () => {
  fakeServer({ ...BILLING_REPLIES, "GET /invoices/1": invoiceWithLines(1, "draft") });
  renderApp("/invoices/1");
  await screen.findByRole("heading", { level: 1, name: /INV-0001/ }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  user = userEvent.setup({ delay: null });
  stubObjectUrls();
});
afterEach(() => {
  vi.unstubAllGlobals();
  applyLanguage("en");
  focusManager.setFocused(undefined);
});

const made = (
  id: number,
  event: string,
  source: Entry["source"],
  lines: [string, number, number][],
  reverses_id: number | null = null,
): Entry => ({
  id,
  entry_date: "2026-11-01",
  event,
  reverses_id,
  created_at: "2026-11-01T10:00:00",
  created_by: null,
  lines: lines.map(([account, debit_cents, credit_cents]) => ({
    account,
    debit_cents,
    credit_cents,
  })),
  source,
});

const INV4 = { kind: "invoice", id: 4, label: "INV-0004", exists: true } as const;
const issued = made(6, "invoice_issued", INV4, [
  ["receivable", 37_800, 0],
  ["revenue", 0, 37_800],
]);
const paid = made(7, "invoice_paid", INV4, [
  ["cash", 37_800, 0],
  ["receivable", 0, 37_800],
]);
const unpaid = made(
  8,
  "invoice_paid_reversed",
  INV4,
  [
    ["cash", 0, 37_800],
    ["receivable", 37_800, 0],
  ],
  7,
);

/** The journal's answer for one document, from `entries`, which a test can change. */
function journalOf(entries: () => Entry[]) {
  return (r: FakeRequest) => {
    const q = new URL(r.path, "http://ordo.test").searchParams;
    const mine = entries().filter(
      (e) => e.source.kind === q.get("kind") && String(e.source.id) === q.get("id"),
    );
    // A page starts after the entry the cursor names and has `limit` entries, as the server's does.
    const date = q.get("before_date");
    const rest =
      date === null
        ? mine
        : mine.filter(
            (e) =>
              e.entry_date < date || (e.entry_date === date && e.id < Number(q.get("before_id"))),
          );
    return { total: mine.length, entries: rest.slice(0, Number(q.get("limit") ?? mine.length)) };
  };
}

/** 130 entries of invoice 4, newest first, an issue and a payment in turn: 65 under each heading. */
const MANY = Array.from({ length: 130 }, (_, i) =>
  i % 2
    ? made(300 - i, "invoice_paid", INV4, [
        ["cash", 100, 0],
        ["receivable", 0, 100],
      ])
    : made(300 - i, "invoice_issued", INV4, [
        ["receivable", 100, 0],
        ["revenue", 0, 100],
      ]),
);

const panel = () => screen.getByRole("region", { name: "Accounting" });
const section = (name: string) => within(panel()).getByRole("region", { name });
const sentences = (el: HTMLElement) =>
  within(el)
    .queryAllByRole("article")
    .map((a) => a.getAttribute("aria-label"));

describe("the Accounting panel", () => {
  it("lists a sent invoice's issue entry, with no Payment section", async () => {
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "sent"),
      "GET /accounting/journal": journalOf(() => [issued]),
    });
    renderApp("/invoices/4");
    expect(
      await within(await screen.findByRole("region", { name: "Accounting" })).findByRole("article"),
    ).toBeInTheDocument();
    expect(sentences(section("Invoice"))).toEqual(["Invoice INV-0004 issued"]);
    expect(within(panel()).queryByRole("region", { name: "Payment" })).not.toBeInTheDocument();
  });

  it("shows a paid invoice's payment under Payment, and its reversal after Mark as unpaid", async () => {
    let entries = [paid, issued];
    const requests = fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "paid"),
      "POST /invoices/4/unpay": () => {
        entries = [unpaid, paid, issued];
        return invoiceWithLines(4, "sent");
      },
      "GET /accounting/journal": journalOf(() => entries),
    });
    renderApp("/invoices/4");
    await screen.findByRole("region", { name: "Accounting" });
    expect(await within(panel()).findByRole("region", { name: "Payment" })).toBeInTheDocument();
    expect(sentences(section("Invoice"))).toEqual(["Invoice INV-0004 issued"]);
    expect(sentences(section("Payment"))).toEqual(["Invoice INV-0004 paid"]);
    await user.click(screen.getByRole("button", { name: "Mark as unpaid" }));
    expect(
      await within(panel()).findByRole("article", { name: "Reversed: invoice INV-0004 paid" }),
    ).toBeInTheDocument();
    expect(sentences(section("Payment"))).toEqual([
      "Reversed: invoice INV-0004 paid",
      "Invoice INV-0004 paid",
    ]);
    const asked = requests.filter((r) => r.path.startsWith("/accounting/journal"));
    expect(asked[0].path).toBe("/accounting/journal?kind=invoice&id=4&limit=100");
    expect(asked.length).toBeGreaterThan(1);
  });

  it("says when there are more than its first 100 entries, and Show more adds them", async () => {
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "paid"),
      "GET /accounting/journal": journalOf(() => MANY),
    });
    renderApp("/invoices/4");
    expect(
      await within(await screen.findByRole("region", { name: "Accounting" })).findByText(
        "Showing 100 of 130",
      ),
    ).toBeInTheDocument();
    expect(panel().querySelectorAll("article")).toHaveLength(100);
    await user.click(within(panel()).getByRole("button", { name: "Show more" }));
    expect(await within(panel()).findByText("Showing 130 of 130")).toBeInTheDocument();
    expect(panel().querySelectorAll("article")).toHaveLength(130);
    expect(within(panel()).queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    // Focus goes to the first entry that came, not to the 101st article of the page: the entries
    // sit under their own headings, so the page's order isn't the order they load in.
    expect(document.getElementById(`entry-${MANY[100].id}`)).toHaveFocus();
  });

  it("keeps its entries when Show more fails, and says so", async () => {
    const first = journalOf(() => MANY);
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "paid"),
      "GET /accounting/journal": (r: FakeRequest) =>
        new URL(r.path, "http://ordo.test").searchParams.has("before_id")
          ? status(500, {
              error: {
                code: "server_error",
                message: "Something went wrong. Try again.",
                fields: {},
              },
            })
          : first(r),
    });
    renderApp("/invoices/4");
    await within(await screen.findByRole("region", { name: "Accounting" })).findByText(
      "Showing 100 of 130",
    );
    await user.click(within(panel()).getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
    expect(panel().querySelectorAll("article")).toHaveLength(100);
    expect(within(panel()).getByRole("button", { name: "Show more" })).toBeInTheDocument();
  });

  it("keeps its entries when loading them again fails", async () => {
    const first = journalOf(() => [issued]);
    let calls = 0;
    const failed = status(500, {
      error: { code: "server_error", message: "Something went wrong. Try again.", fields: {} },
    });
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "sent"),
      "GET /accounting/journal": (r: FakeRequest) => (++calls === 1 ? first(r) : failed),
    });
    renderApp("/invoices/4");
    const accounting = await screen.findByRole("region", { name: "Accounting" });
    expect(await within(accounting).findByRole("article")).toBeInTheDocument();
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(calls).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(panel()).queryByText("Something went wrong on this page.")).toBeNull();
    expect(sentences(section("Invoice"))).toEqual(["Invoice INV-0004 issued"]);
  });

  it("says a draft has no entries yet", async () => {
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/1": invoiceWithLines(1, "draft"),
      "GET /accounting/journal": journalOf(() => []),
    });
    renderApp("/invoices/1");
    await screen.findByRole("region", { name: "Accounting" });
    expect(await within(panel()).findByText("No entries yet.")).toBeInTheDocument();
  });

  it("isn't on a new invoice or on a quote", async () => {
    const requests = fakeServer({
      ...BILLING_REPLIES,
      "GET /quotes/2": { ...invoiceWithLines(2, "sent"), expiry_date: "2026-12-01" },
    });
    renderApp("/invoices/new");
    await screen.findByRole("heading", { level: 1, name: "New invoice" });
    expect(screen.queryByRole("region", { name: "Accounting" })).not.toBeInTheDocument();
    cleanup();
    renderApp("/quotes/2");
    await screen.findByRole("heading", { level: 1, name: /Q-0002/ });
    expect(screen.queryByRole("region", { name: "Accounting" })).not.toBeInTheDocument();
    expect(requests.some((r) => r.path.startsWith("/accounting/"))).toBe(false);
  });

  it("sits under the invoice's details and preview", async () => {
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "sent"),
      "GET /accounting/journal": journalOf(() => [issued]),
    });
    renderApp("/invoices/4");
    const accounting = await screen.findByRole("region", { name: "Accounting" });
    const preview = screen.getByRole("complementary", { name: "PDF preview" });
    expect(preview.compareDocumentPosition(accounting) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("shows a bill's change as its reversal and the new entry, and its payment once paid", async () => {
    const CPP = { kind: "bill", id: 3, label: "Crown Property CPP-3", exists: true } as const;
    const added = made(12, "bill_added", CPP, [
      ["expense_rent", 100_000, 0],
      ["payable", 0, 100_000],
    ]);
    const undone = made(
      13,
      "bill_added_reversed",
      CPP,
      [
        ["expense_rent", 0, 100_000],
        ["payable", 100_000, 0],
      ],
      12,
    );
    const again = made(14, "bill_added", CPP, [
      ["expense_rent", 125_050, 0],
      ["payable", 0, 125_050],
    ]);
    const payment = made(15, "bill_paid", CPP, [
      ["payable", 125_050, 0],
      ["cash", 0, 125_050],
    ]);
    let entries = [again, undone, added];
    fakeServer({
      ...BILLING_REPLIES,
      "GET /bills/3": bill(3, "CPP-3", "unpaid", { supplier: "Crown Property", category: "rent" }),
      "POST /bills/3/pay": () => {
        entries = [payment, again, undone, added];
        return bill(3, "CPP-3", "paid", { supplier: "Crown Property", category: "rent" });
      },
      "GET /accounting/journal": journalOf(() => entries),
    });
    renderApp("/bills/3");
    const accounting = await screen.findByRole("region", { name: "Accounting" });
    expect(await within(accounting).findAllByRole("article")).toHaveLength(3);
    expect(sentences(section("Bill"))).toEqual([
      "Bill Crown Property CPP-3 added",
      "Reversed: bill Crown Property CPP-3 added",
      "Bill Crown Property CPP-3 added",
    ]);
    expect(within(section("Bill")).getByText("Reversing")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark as paid" }));
    expect(await within(panel()).findByRole("region", { name: "Payment" })).toBeInTheDocument();
    expect(sentences(section("Payment"))).toEqual(["Bill Crown Property CPP-3 paid"]);
  });

  it("reads in Turkish", async () => {
    applyLanguage("tr");
    fakeServer({
      ...BILLING_REPLIES,
      "GET /invoices/4": invoiceWithLines(4, "paid"),
      "GET /accounting/journal": journalOf(() => [paid, issued]),
    });
    renderApp("/invoices/4");
    const accounting = await screen.findByRole("region", { name: "Muhasebe" });
    expect(await within(accounting).findByRole("region", { name: "Ödeme" })).toBeInTheDocument();
    expect(within(accounting).getByRole("region", { name: "Fatura" })).toBeInTheDocument();
  });
});
