import { describe, expect, it } from "vitest";
import { applyLanguage } from "../../i18n";
import {
  documentToApi,
  documentToForm,
  emptyDocument,
  lineAmount,
  linesTotal,
  numberLabel,
  pdfData,
  type DocumentForm,
} from "./api";
import { inFilter, readFilter } from "./DocumentsPage";
import { INVOICES } from "../invoices/kind";
import { QUOTES } from "../quotes/kind";

const line = (quantity: string, unit_price: string) => ({
  product_id: null,
  description: " Bolts ",
  quantity,
  unit_price,
});

const form = (more: Partial<DocumentForm> = {}): DocumentForm => ({
  ...emptyDocument("2026-11-18"),
  organization_id: 1,
  lines: [line("3", "1,250.50"), line("2", "x")],
  notes: "  ",
  ...more,
});

describe("document numbers", () => {
  it("are padded to four digits after their prefix", () => {
    expect(numberLabel("Q", 4)).toBe("Q-0004");
    expect(numberLabel("INV", 12345)).toBe("INV-12345");
  });
});

describe("line amounts", () => {
  it("are quantity × unit price in cents, or nothing while either isn't valid", () => {
    expect(lineAmount(line("3", "1,250.50"))).toBe(375150);
    expect(lineAmount(line("1.5", "10"))).toBeNull();
    expect(lineAmount(line("2", "x"))).toBeNull();
    expect(linesTotal(form().lines)).toBe(375150);
  });
});

describe("a new document", () => {
  it("is dated today and closes in 30 days, across a month's end", () => {
    expect(emptyDocument("2026-12-15")).toMatchObject({
      issue_date: "2026-12-15",
      closing_date: "2027-01-14",
    });
  });
});

describe("the form and the API", () => {
  it("go back and forth with the kind's own closing field", () => {
    const body = documentToApi(form({ lines: [line("3", "1,250.50")] }), "due_date");
    expect(body).toEqual({
      organization_id: 1,
      contact_id: null,
      issue_date: "2026-11-18",
      due_date: "2026-12-18",
      notes: "  ",
      lines: [{ product_id: null, description: " Bolts ", quantity: 3, unit_price_cents: 125050 }],
    });
    const back = documentToForm({
      id: 1,
      number: 1,
      organization_id: 1,
      organization_name: "Alpha",
      contact_id: null,
      contact_name: null,
      issue_date: "2026-11-18",
      closing_date: "2026-12-18",
      status: "draft",
      total_cents: 375150,
      notes: null,
      created_at: "",
      updated_at: "",
      created_by_name: null,
      lines: [
        {
          product_id: 2,
          description: "Bolts",
          quantity: 3,
          unit_price_cents: 125050,
          amount_cents: 375150,
        },
      ],
    });
    expect(back.notes).toBe("");
    expect(back.lines).toEqual([
      { product_id: 2, description: "Bolts", quantity: "3", unit_price: "1250.50" },
    ]);
  });
});

describe("the PDF's content", () => {
  const words = QUOTES.words();

  it("shows what's typed, formatted, and leaves out what isn't valid yet", () => {
    const data = pdfData(form(), words, { number: "Q-0001", organization: "Alpha", contact: null });
    expect(data.title).toBe("Quote");
    expect(data.dates).toEqual([
      { label: "Date", value: "18 Nov 2026" },
      { label: "Valid until", value: "18 Dec 2026" },
    ]);
    expect(data.lines).toEqual([
      { description: "Bolts", quantity: "3", unitPrice: "$1,250.50", amount: "$3,751.50" },
      { description: "Bolts", quantity: "2", unitPrice: "", amount: "" },
    ]);
    expect(data.total).toBe("$3,751.50");
    const padded = pdfData(form({ lines: [line("007", "1")] }), words, {
      number: null,
      organization: null,
      contact: null,
    });
    expect(padded.lines[0].quantity).toBe("7");
    expect(data.notes).toBeNull();
    expect(
      pdfData(form({ issue_date: "" }), words, { number: null, organization: null, contact: null })
        .dates[0].value,
    ).toBe("–");
  });

  it("is in Turkish when the interface is", () => {
    applyLanguage("tr");
    try {
      const data = pdfData(form({ notes: "Teslimat dahil" }), INVOICES.words(), {
        number: "INV-0002",
        organization: "Alpha",
        contact: "Ayşe",
      });
      expect(data.title).toBe("Fatura");
      expect(data.recipientLabel).toBe("Fatura edilen");
      expect(data.total).toBe("$3.751,50");
      expect(data.footer).toBe("Tüm fiyatlar ABD doları cinsindendir.");
      expect(data.notes).toBe("Teslimat dahil");
    } finally {
      applyLanguage("en");
    }
  });
});

describe("the list's filters", () => {
  it("fall back to All, and Unpaid holds overdue invoices", () => {
    const filters = INVOICES.filters();
    expect(readFilter(filters, "nonsense").value).toBe("all");
    const unpaid = readFilter(filters, "unpaid");
    expect(["sent", "overdue", "paid"].map((s) => inFilter(unpaid, s))).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("the status actions", () => {
  it("are the ones the spec gives each status", () => {
    const keys = (status: string) => QUOTES.actions(status).map((a) => a.key);
    expect(keys("draft")).toEqual(["decline", "send"]);
    expect(keys("expired")).toEqual(["decline", "accept"]);
    expect(keys("accepted")).toEqual(["invoice"]);
    expect(keys("declined")).toEqual([]);
    const invoice = (status: string) => INVOICES.actions(status).map((a) => a.key);
    expect(invoice("overdue")).toEqual(["pay"]);
    expect(invoice("paid")).toEqual(["unpay"]);
    expect(invoice("unknown")).toEqual([]);
  });
});
